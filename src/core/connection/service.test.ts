import { describe, expect, it, vi } from 'vitest';
import type { JmapClient, JmapSession } from '../jmap/client';
import { REQUEST_TIMEOUT_MS } from '../jmap/client';
import { JmapError } from '../jmap/errors';
import { createLock, type Lock } from '../lock';
import { PNG_PREFIX } from '../icons/types';
import { createMemoryStore } from '../testing/memoryStore';
import { ticks, yieldingStore } from '../testing/yieldingStore';
import type { MaskedEmail } from '../types';
import { createConnectionService } from './service';
import { INITIAL_CONNECTION, KEYS, SCHEMA_VERSION, isSyncing, type ConnectionState } from './state';

const NOW = 1_000_000;
const TOKEN = 'fmu1-secret-token';
const SESSION: JmapSession = {
  apiUrl: 'https://ams.api.fastmail.com/jmap/api/',
  accountId: 'u1',
  username: 'me@example.com',
};
const FRESH_SESSION: JmapSession = { ...SESSION, accountId: 'u2' };

function alias(id: string): MaskedEmail {
  return {
    id,
    email: `${id}@fastmail.com`,
    state: 'enabled',
    forDomain: '',
    description: '',
    lastMessageAt: null,
    createdAt: '2025-01-01T00:00:00Z',
    createdBy: 'test',
    url: null,
  };
}
const OLD_ALIASES = [alias('old')];
const NEW_ALIASES = [alias('new1'), alias('new2')];

function fakeClient() {
  return {
    getSession: vi.fn<JmapClient['getSession']>(() => Promise.resolve(SESSION)),
    getMaskedEmails: vi.fn<JmapClient['getMaskedEmails']>(() => Promise.resolve(NEW_ALIASES)),
    createMaskedEmail: vi.fn<JmapClient['createMaskedEmail']>(() =>
      Promise.reject(new Error('createMaskedEmail is not used by the connection service')),
    ),
    updateMaskedEmail: vi.fn<JmapClient['updateMaskedEmail']>(() =>
      Promise.reject(new Error('updateMaskedEmail is not used by the connection service')),
    ),
  };
}

function setup(initial: Record<string, unknown> = {}, now: () => number = () => NOW) {
  const store = createMemoryStore(initial);
  const client = fakeClient();
  const service = createConnectionService({ store, client, now, lock: createLock() });
  return { store, client, service };
}

const connected = (overrides: Partial<ConnectionState> = {}): ConnectionState => ({
  status: 'connected',
  account: SESSION.username,
  lastSyncedAt: 500,
  syncingSince: null,
  errorDetail: null,
  ...overrides,
});

describe('isSyncing', () => {
  it('is false when syncingSince is null', () => {
    expect(isSyncing(INITIAL_CONNECTION, NOW)).toBe(false);
  });
  it('is true when the sync started 1 ms ago', () => {
    expect(isSyncing({ ...INITIAL_CONNECTION, syncingSince: NOW - 1 }, NOW)).toBe(true);
  });
  it('is false when the sync started 2 × REQUEST_TIMEOUT_MS ago', () => {
    expect(
      isSyncing({ ...INITIAL_CONNECTION, syncingSince: NOW - 2 * REQUEST_TIMEOUT_MS }, NOW),
    ).toBe(false);
  });
});

describe('saveToken', () => {
  it('stores token, session, aliases and a connected connection', async () => {
    const { store, client, service } = setup();
    await service.saveToken(TOKEN);
    expect(client.getSession).toHaveBeenCalledWith(TOKEN);
    expect(client.getMaskedEmails).toHaveBeenCalledWith(SESSION, TOKEN);
    expect(store.dump()).toEqual({
      [KEYS.token]: TOKEN,
      [KEYS.session]: SESSION,
      [KEYS.aliases]: NEW_ALIASES,
      [KEYS.connection]: {
        status: 'connected',
        account: SESSION.username,
        lastSyncedAt: NOW,
        syncingSince: null,
        errorDetail: null,
      },
    });
  });

  it('trims the token before using and storing it', async () => {
    const { store, client, service } = setup();
    await service.saveToken(`  ${TOKEN}\n`);
    expect(client.getSession).toHaveBeenCalledWith(TOKEN);
    expect(await store.get(KEYS.token)).toBe(TOKEN);
  });

  it('ignores an all-whitespace token', async () => {
    const { store, client, service } = setup();
    await service.saveToken('  \t ');
    expect(client.getSession).not.toHaveBeenCalled();
    expect(client.getMaskedEmails).not.toHaveBeenCalled();
    expect(store.dump()).toEqual({});
  });

  it('writes a checking connection first', async () => {
    const { store, service } = setup();
    const writes: unknown[] = [];
    store.subscribe((changes) => {
      if (KEYS.connection in changes) writes.push(changes[KEYS.connection]);
    });
    await service.saveToken(TOKEN);
    expect(writes).toHaveLength(2);
    expect(writes[0]).toMatchObject({ status: 'checking', errorDetail: null });
    expect(writes[1]).toMatchObject({ status: 'connected' });
  });

  it.each([
    [
      'unauthorized',
      new JmapError('unauthorized', 401),
      'invalid-token',
      'Fastmail returned HTTP 401',
    ],
    [
      'no-permission',
      new JmapError('no-permission'),
      'no-permission',
      'This token can’t manage Masked Email',
    ],
  ])(
    'on %s rejects the token and keeps the cached aliases',
    async (_name, error, status, errorDetail) => {
      const { store, client, service } = setup({
        [KEYS.aliases]: OLD_ALIASES,
        [KEYS.connection]: connected({ lastSyncedAt: 123 }),
      });
      client.getSession.mockRejectedValue(error);
      await service.saveToken(TOKEN);
      expect(await store.get(KEYS.token)).toBeUndefined();
      expect(await store.get(KEYS.session)).toBeUndefined();
      expect(await store.get(KEYS.aliases)).toEqual(OLD_ALIASES);
      expect(await store.get(KEYS.connection)).toEqual({
        ...INITIAL_CONNECTION,
        status,
        errorDetail,
        lastSyncedAt: 123,
      });
    },
  );

  it('removes a previously stored token when the new one is rejected', async () => {
    const { store, client, service } = setup({
      [KEYS.token]: 'old-token',
      [KEYS.session]: SESSION,
    });
    client.getMaskedEmails.mockRejectedValue(new JmapError('unauthorized', 401));
    await service.saveToken(TOKEN);
    expect(await store.get(KEYS.token)).toBeUndefined();
    expect(await store.get(KEYS.session)).toBeUndefined();
  });

  it('on a network error stores the token anyway and records a sync-error', async () => {
    const { store, client, service } = setup({
      [KEYS.connection]: connected({ lastSyncedAt: 123 }),
    });
    client.getSession.mockRejectedValue(new JmapError('network'));
    await service.saveToken(TOKEN);
    expect(await store.get(KEYS.token)).toBe(TOKEN);
    expect(await store.get(KEYS.connection)).toEqual({
      status: 'sync-error',
      account: null,
      lastSyncedAt: 123,
      syncingSince: null,
      errorDetail: 'Couldn’t reach Fastmail',
    });
  });
});

describe('saveToken and the change records (R103)', () => {
  it('drops the previous account’s change records on success', async () => {
    const { store, service } = setup({
      [KEYS.token]: 'fmu1-old',
      [KEYS.aliases]: OLD_ALIASES,
      [KEYS.changes]: {
        old: { kind: 'note', patch: { description: 'x' }, status: 'failed', at: 1 },
      },
      [KEYS.connection]: connected(),
    });
    await service.saveToken(TOKEN);
    expect(await store.get(KEYS.changes)).toBeUndefined();
    expect(await store.get(KEYS.token)).toBe(TOKEN);
  });
});

describe('saveToken with a rejected token and the change records (R103)', () => {
  it.each(['unauthorized', 'no-permission'] as const)(
    'drops the change records, keeps the cached aliases (%s)',
    async (kind) => {
      const { store, client, service } = setup({
        [KEYS.token]: 'fmu1-old',
        [KEYS.aliases]: OLD_ALIASES,
        [KEYS.changes]: {
          old: { kind: 'disable', patch: { state: 'disabled' }, status: 'pending', at: 1 },
        },
        [KEYS.connection]: connected(),
      });
      client.getSession.mockRejectedValue(new JmapError(kind));
      await service.saveToken(TOKEN);
      expect(await store.get(KEYS.token)).toBeUndefined();
      expect(await store.get(KEYS.changes)).toBeUndefined();
      expect(await store.get(KEYS.aliases)).toEqual(OLD_ALIASES);
    },
  );
});

describe('saveToken replacing a token', () => {
  it('drops the old token’s session when the new token cannot be verified', async () => {
    const { store, client, service } = setup({
      [KEYS.token]: 'old-token',
      [KEYS.session]: SESSION,
    });
    client.getSession.mockRejectedValue(new JmapError('network'));
    await service.saveToken(TOKEN);
    expect(await store.get(KEYS.token)).toBe(TOKEN);
    expect(await store.get(KEYS.session)).toBeUndefined();
  });
});

describe('clearToken', () => {
  it('removes token, session and aliases, keeps addressDomain and resets the connection', async () => {
    const { store, service } = setup({
      [KEYS.token]: TOKEN,
      [KEYS.session]: SESSION,
      [KEYS.aliases]: OLD_ALIASES,
      [KEYS.addressDomain]: 'example.org',
      [KEYS.connection]: connected(),
    });
    await service.clearToken();
    expect(store.dump()).toEqual({
      [KEYS.addressDomain]: 'example.org',
      [KEYS.connection]: INITIAL_CONNECTION,
    });
  });
});

describe('clearToken and the change records (R103)', () => {
  it('removes the change records with the aliases', async () => {
    const { store, service } = setup({
      [KEYS.token]: TOKEN,
      [KEYS.session]: SESSION,
      [KEYS.aliases]: OLD_ALIASES,
      [KEYS.changes]: {
        old: { kind: 'note', patch: { description: 'x' }, status: 'failed', at: 1 },
      },
      [KEYS.connection]: connected(),
    });
    await service.clearToken();
    expect(await store.get(KEYS.changes)).toBeUndefined();
    expect(store.dump()).toEqual({ [KEYS.connection]: INITIAL_CONNECTION });
  });
});

describe('clearToken and the unseen-create marker', () => {
  it('removes the unseen-create marker with the aliases (handoff §18)', async () => {
    const { store, service } = setup({
      [KEYS.token]: TOKEN,
      [KEYS.session]: SESSION,
      [KEYS.aliases]: OLD_ALIASES,
      [KEYS.unseenCreateId]: 'a1',
      [KEYS.connection]: connected(),
    });
    await service.clearToken();
    expect(store.dump()).toEqual({ [KEYS.connection]: INITIAL_CONNECTION });
  });
});

describe('sync', () => {
  it.each(['connected', 'checking', 'sync-error'] as const)(
    'without a token makes no client calls and resets a %s connection to the initial one',
    async (status) => {
      const { store, client, service } = setup({ [KEYS.connection]: connected({ status }) });
      await service.sync();
      expect(client.getSession).not.toHaveBeenCalled();
      expect(client.getMaskedEmails).not.toHaveBeenCalled();
      expect(await store.get(KEYS.connection)).toEqual(INITIAL_CONNECTION);
    },
  );

  it.each(['invalid-token', 'no-permission', 'not-set-up'] as const)(
    'without a token leaves a %s connection untouched',
    async (status) => {
      const rejected: ConnectionState = {
        ...INITIAL_CONNECTION,
        status,
        lastSyncedAt: 500,
        errorDetail: status === 'not-set-up' ? null : 'Fastmail rejected this token',
      };
      const { store, client, service } = setup({ [KEYS.connection]: rejected });
      await service.sync();
      expect(client.getSession).not.toHaveBeenCalled();
      expect(client.getMaskedEmails).not.toHaveBeenCalled();
      expect(await store.get(KEYS.connection)).toEqual(rejected);
    },
  );

  it('does nothing while a token check is in progress', async () => {
    const checking = connected({ status: 'checking', account: null });
    const { store, client, service } = setup({
      [KEYS.token]: TOKEN,
      [KEYS.session]: SESSION,
      [KEYS.connection]: checking,
    });
    await service.sync();
    expect(client.getSession).not.toHaveBeenCalled();
    expect(client.getMaskedEmails).not.toHaveBeenCalled();
    expect(await store.get(KEYS.connection)).toEqual(checking);
  });

  it('does nothing while another sync is running', async () => {
    const running = connected({ syncingSince: NOW - 1 });
    const { store, client, service } = setup({
      [KEYS.token]: TOKEN,
      [KEYS.session]: SESSION,
      [KEYS.connection]: running,
    });
    await service.sync();
    expect(client.getSession).not.toHaveBeenCalled();
    expect(client.getMaskedEmails).not.toHaveBeenCalled();
    expect(await store.get(KEYS.connection)).toEqual(running);
  });

  it('with a stored session fetches only the aliases', async () => {
    let time = NOW;
    const { store, client, service } = setup(
      {
        [KEYS.token]: TOKEN,
        [KEYS.session]: SESSION,
        [KEYS.aliases]: OLD_ALIASES,
        [KEYS.connection]: connected(),
      },
      () => time++,
    );
    await service.sync();
    expect(client.getSession).not.toHaveBeenCalled();
    expect(client.getMaskedEmails).toHaveBeenCalledWith(SESSION, TOKEN);
    expect(await store.get(KEYS.aliases)).toEqual(NEW_ALIASES);
    const connection = await store.get<ConnectionState>(KEYS.connection);
    expect(connection).toMatchObject({
      status: 'connected',
      syncingSince: null,
      errorDetail: null,
    });
    expect(connection?.lastSyncedAt).toBeGreaterThanOrEqual(NOW);
  });

  it('marks the sync as running while it is in flight', async () => {
    const { store, client, service } = setup({ [KEYS.token]: TOKEN, [KEYS.session]: SESSION });
    let during: ConnectionState | undefined;
    client.getMaskedEmails.mockImplementation(async () => {
      during = await store.get<ConnectionState>(KEYS.connection);
      return NEW_ALIASES;
    });
    await service.sync();
    expect(during?.syncingSince).toBe(NOW);
  });

  it('fetches and stores a session when none is stored', async () => {
    const { store, client, service } = setup({ [KEYS.token]: TOKEN });
    await service.sync();
    expect(client.getSession).toHaveBeenCalledOnce();
    expect(await store.get(KEYS.session)).toEqual(SESSION);
    expect(await store.get(KEYS.aliases)).toEqual(NEW_ALIASES);
  });

  it('records a failure to fetch a missing session', async () => {
    const { store, client, service } = setup({ [KEYS.token]: TOKEN });
    client.getSession.mockRejectedValue(new JmapError('timeout'));
    await service.sync();
    expect(await store.get(KEYS.connection)).toMatchObject({
      status: 'sync-error',
      errorDetail: 'Fastmail didn’t respond in time',
      syncingSince: null,
    });
  });

  it('refetches the session once when the stored one gets unauthorized, then succeeds', async () => {
    const { store, client, service } = setup({ [KEYS.token]: TOKEN, [KEYS.session]: SESSION });
    client.getMaskedEmails.mockRejectedValueOnce(new JmapError('unauthorized', 401));
    client.getSession.mockResolvedValue(FRESH_SESSION);
    await service.sync();
    expect(client.getSession).toHaveBeenCalledOnce();
    expect(client.getMaskedEmails).toHaveBeenCalledTimes(2);
    expect(client.getMaskedEmails).toHaveBeenLastCalledWith(FRESH_SESSION, TOKEN);
    expect(await store.get(KEYS.session)).toEqual(FRESH_SESSION);
    expect(await store.get(KEYS.connection)).toMatchObject({ status: 'connected' });
  });

  it('reports invalid-token when the retry is unauthorized too, keeping the token', async () => {
    const { store, client, service } = setup({ [KEYS.token]: TOKEN, [KEYS.session]: SESSION });
    client.getMaskedEmails.mockRejectedValue(new JmapError('unauthorized', 401));
    client.getSession.mockResolvedValue(FRESH_SESSION);
    await service.sync();
    expect(client.getMaskedEmails).toHaveBeenCalledTimes(2);
    expect(await store.get(KEYS.token)).toBe(TOKEN);
    expect(await store.get(KEYS.connection)).toMatchObject({
      status: 'invalid-token',
      errorDetail: 'Fastmail returned HTTP 401',
      syncingSince: null,
    });
  });

  it('does not retry an unauthorized response for a session fetched in the same sync', async () => {
    const { client, service, store } = setup({ [KEYS.token]: TOKEN });
    client.getMaskedEmails.mockRejectedValue(new JmapError('unauthorized', 401));
    await service.sync();
    expect(client.getSession).toHaveBeenCalledOnce();
    expect(client.getMaskedEmails).toHaveBeenCalledOnce();
    expect(await store.get(KEYS.connection)).toMatchObject({ status: 'invalid-token' });
  });

  it('on a network failure keeps aliases and lastSyncedAt', async () => {
    const { store, client, service } = setup({
      [KEYS.token]: TOKEN,
      [KEYS.session]: SESSION,
      [KEYS.aliases]: OLD_ALIASES,
      [KEYS.connection]: connected({ lastSyncedAt: 500 }),
    });
    client.getMaskedEmails.mockRejectedValue(new JmapError('network'));
    await service.sync();
    expect(await store.get(KEYS.aliases)).toEqual(OLD_ALIASES);
    expect(await store.get(KEYS.token)).toBe(TOKEN);
    expect(await store.get(KEYS.session)).toEqual(SESSION);
    expect(await store.get(KEYS.connection)).toEqual({
      status: 'sync-error',
      account: SESSION.username,
      lastSyncedAt: 500,
      syncingSince: null,
      errorDetail: 'Couldn’t reach Fastmail',
    });
  });
});

describe('sync racing with clearToken or saveToken', () => {
  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }
  const seed = { [KEYS.token]: TOKEN, [KEYS.session]: SESSION, [KEYS.connection]: connected() };

  it('discards a successful result when the token was cleared mid-sync', async () => {
    const { store, client, service } = setup(seed);
    const pending = deferred<MaskedEmail[]>();
    client.getMaskedEmails.mockReturnValue(pending.promise);
    const running = service.sync();
    await vi.waitFor(() => expect(client.getMaskedEmails).toHaveBeenCalled());
    await service.clearToken();
    pending.resolve(NEW_ALIASES);
    await running;
    expect(await store.get(KEYS.aliases)).toBeUndefined();
    expect(await store.get(KEYS.connection)).toEqual(INITIAL_CONNECTION);
  });

  it('discards a failure when the token was cleared mid-sync', async () => {
    const { store, client, service } = setup(seed);
    const pending = deferred<MaskedEmail[]>();
    client.getMaskedEmails.mockReturnValue(pending.promise);
    const running = service.sync();
    await vi.waitFor(() => expect(client.getMaskedEmails).toHaveBeenCalled());
    await service.clearToken();
    pending.reject(new JmapError('network'));
    await running;
    expect(await store.get(KEYS.connection)).toEqual(INITIAL_CONNECTION);
  });

  it('discards a result when the token was replaced mid-sync', async () => {
    const { store, client, service } = setup({ ...seed, [KEYS.aliases]: OLD_ALIASES });
    const pending = deferred<MaskedEmail[]>();
    client.getMaskedEmails.mockReturnValueOnce(pending.promise);
    const running = service.sync();
    await vi.waitFor(() => expect(client.getMaskedEmails).toHaveBeenCalled());
    await store.set({ [KEYS.token]: 'other-token' });
    pending.resolve(NEW_ALIASES);
    await running;
    expect(await store.get(KEYS.aliases)).toEqual(OLD_ALIASES);
  });

  it('does not store a refetched session after the token was cleared', async () => {
    const { store, client, service } = setup(seed);
    const pending = deferred<JmapSession>();
    client.getMaskedEmails.mockRejectedValueOnce(new JmapError('unauthorized', 401));
    client.getSession.mockReturnValue(pending.promise);
    const running = service.sync();
    await vi.waitFor(() => expect(client.getSession).toHaveBeenCalled());
    await service.clearToken();
    await store.remove([KEYS.session]);
    pending.resolve(FRESH_SESSION);
    await running;
    expect(await store.get(KEYS.session)).toBeUndefined();
    expect(await store.get(KEYS.connection)).toEqual(INITIAL_CONNECTION);
  });
});

describe('sync merging aliases added during the sync (R79)', () => {
  function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((res) => {
      resolve = res;
    });
    return { promise, resolve };
  }
  const seed = {
    [KEYS.token]: TOKEN,
    [KEYS.session]: SESSION,
    [KEYS.connection]: connected(),
    [KEYS.aliases]: OLD_ALIASES,
  };

  it('keeps an alias another writer added while the fetch was pending', async () => {
    const { store, client, service } = setup(seed);
    const pending = deferred<MaskedEmail[]>();
    client.getMaskedEmails.mockReturnValue(pending.promise);
    const running = service.sync();
    await vi.waitFor(() => expect(client.getMaskedEmails).toHaveBeenCalled());
    await store.set({ [KEYS.aliases]: [...OLD_ALIASES, alias('created')] });
    pending.resolve(NEW_ALIASES);
    await running;
    expect(await store.get(KEYS.aliases)).toEqual([...NEW_ALIASES, alias('created')]);
  });

  it('drops a cached alias the server no longer has', async () => {
    const { store, service } = setup(seed);
    await service.sync();
    expect(await store.get(KEYS.aliases)).toEqual(NEW_ALIASES);
  });
});

describe('startup', () => {
  it('migrates an old schema, keeping token and addressDomain, and asks for a sync', async () => {
    const { store, service } = setup({
      [KEYS.schemaVersion]: 0,
      [KEYS.token]: TOKEN,
      [KEYS.session]: SESSION,
      [KEYS.aliases]: OLD_ALIASES,
      [KEYS.addressDomain]: 'example.org',
      [KEYS.connection]: connected(),
    });
    await expect(service.startup()).resolves.toEqual({ needsSync: true });
    const dump = store.dump();
    expect(dump[KEYS.schemaVersion]).toBe(SCHEMA_VERSION);
    expect(dump[KEYS.token]).toBe(TOKEN);
    expect(dump[KEYS.addressDomain]).toBe('example.org');
    expect(dump[KEYS.session]).toBeUndefined();
    expect(dump[KEYS.aliases]).toBeUndefined();
    expect(dump[KEYS.connection]).toMatchObject({
      status: 'sync-error',
      errorDetail: 'Couldn’t reach Fastmail',
    });
  });

  it('migrating a fresh install needs no sync and writes the initial connection', async () => {
    const { store, service } = setup();
    await expect(service.startup()).resolves.toEqual({ needsSync: false });
    expect(store.dump()).toEqual({
      [KEYS.schemaVersion]: SCHEMA_VERSION,
      [KEYS.connection]: INITIAL_CONNECTION,
    });
  });

  it('leaves a healthy current-schema state alone', async () => {
    const initial = {
      [KEYS.schemaVersion]: SCHEMA_VERSION,
      [KEYS.token]: TOKEN,
      [KEYS.connection]: connected(),
    };
    const { store, service } = setup(initial);
    await expect(service.startup()).resolves.toEqual({ needsSync: false });
    expect(store.dump()).toEqual(initial);
  });

  it('repairs a stuck checking state with no token to not-set-up', async () => {
    const { store, service } = setup({
      [KEYS.schemaVersion]: SCHEMA_VERSION,
      [KEYS.connection]: { ...INITIAL_CONNECTION, status: 'checking' },
    });
    await expect(service.startup()).resolves.toEqual({ needsSync: false });
    expect(await store.get(KEYS.connection)).toEqual(INITIAL_CONNECTION);
  });

  it('repairs a stuck checking state with a token to sync-error and asks for a sync', async () => {
    const { store, service } = setup({
      [KEYS.schemaVersion]: SCHEMA_VERSION,
      [KEYS.token]: TOKEN,
      [KEYS.connection]: { ...INITIAL_CONNECTION, status: 'checking' },
    });
    await expect(service.startup()).resolves.toEqual({ needsSync: true });
    expect(await store.get(KEYS.connection)).toMatchObject({
      status: 'sync-error',
      errorDetail: 'Couldn’t reach Fastmail',
    });
  });

  it('clears a stale syncingSince', async () => {
    const { store, service } = setup({
      [KEYS.schemaVersion]: SCHEMA_VERSION,
      [KEYS.token]: TOKEN,
      [KEYS.connection]: connected({ syncingSince: NOW - 2 * REQUEST_TIMEOUT_MS }),
    });
    await service.startup();
    expect(await store.get(KEYS.connection)).toEqual(connected());
  });

  it('clears a recent syncingSince, which can only belong to a dead page, and asks for a sync', async () => {
    const { store, service } = setup({
      [KEYS.schemaVersion]: SCHEMA_VERSION,
      [KEYS.token]: TOKEN,
      [KEYS.connection]: connected({ syncingSince: NOW - 1 }),
    });
    await expect(service.startup()).resolves.toEqual({ needsSync: true });
    expect(await store.get(KEYS.connection)).toEqual(connected());
  });

  it('clears a syncingSince without a token and asks for no sync', async () => {
    const { store, service } = setup({
      [KEYS.schemaVersion]: SCHEMA_VERSION,
      [KEYS.connection]: { ...INITIAL_CONNECTION, syncingSince: NOW - 1 },
    });
    await expect(service.startup()).resolves.toEqual({ needsSync: false });
    expect(await store.get(KEYS.connection)).toEqual(INITIAL_CONNECTION);
  });

  it('writes a sync-error connection when a token exists but no connection is stored', async () => {
    const { store, service } = setup({ [KEYS.schemaVersion]: SCHEMA_VERSION, [KEYS.token]: TOKEN });
    await service.startup();
    expect(await store.get(KEYS.connection)).toEqual({
      ...INITIAL_CONNECTION,
      status: 'sync-error',
      errorDetail: 'Couldn’t reach Fastmail',
    });
  });
});

describe('failures never escape', () => {
  it('records a plain Error from the client as a generic sync-error', async () => {
    const { store, client, service } = setup({ [KEYS.token]: TOKEN, [KEYS.session]: SESSION });
    client.getSession.mockRejectedValue(new Error(`boom ${TOKEN}`));
    client.getMaskedEmails.mockRejectedValue(new Error(`boom ${TOKEN}`));

    await expect(service.sync()).resolves.toBeUndefined();
    expect(await store.get(KEYS.connection)).toMatchObject({
      status: 'sync-error',
      errorDetail: 'Something went wrong while syncing',
    });

    await expect(service.saveToken(TOKEN)).resolves.toBeUndefined();
    const connection = await store.get<ConnectionState>(KEYS.connection);
    expect(connection).toMatchObject({
      status: 'sync-error',
      errorDetail: 'Something went wrong while syncing',
    });
    expect(JSON.stringify(connection)).not.toContain(TOKEN);
    await expect(service.startup()).resolves.toBeDefined();
    await expect(service.clearToken()).resolves.toBeUndefined();
  });

  it('does not throw when the store itself fails', async () => {
    const { store, service } = setup({ [KEYS.token]: TOKEN });
    vi.spyOn(store, 'get').mockRejectedValue(new Error('storage gone'));
    await expect(service.sync()).resolves.toBeUndefined();
    await expect(service.saveToken(TOKEN)).resolves.toBeUndefined();
    await expect(service.clearToken()).resolves.toBeUndefined();
    await expect(service.startup()).resolves.toEqual({ needsSync: false });
  });
});

/** A lock that guards nothing, to show the interleaving tests can lose an update. */
const NO_LOCK: Lock = { run: (fn) => fn() };

describe('sync interleaved with a settle-like write (R115)', () => {
  const server = ['a', 'b', 'srv'].map(alias);

  /**
   * A sync and a change job that settles one alias, with the settle starting after
   * `settleAfter` event-loop turns and the requests taking `latency` turns. The fetch
   * reads the server when the request is made, as a real one does.
   */
  async function run(lock: Lock, settleAfter: number, latency: number) {
    const rows = structuredClone(server);
    const memory = createMemoryStore({
      [KEYS.token]: TOKEN,
      [KEYS.session]: SESSION,
      [KEYS.aliases]: [alias('a'), alias('b')],
      [KEYS.connection]: connected(),
      changes: { a: { kind: 'disable', patch: { state: 'disabled' }, status: 'pending', at: 1 } },
    });
    const store = yieldingStore(memory);
    const client = fakeClient();
    client.getMaskedEmails.mockImplementation(async () => {
      const snapshot = structuredClone(rows);
      await ticks(latency);
      return snapshot;
    });
    const service = createConnectionService({ store, client, now: () => NOW, lock });

    const sync = service.sync();
    await ticks(settleAfter);
    for (const row of rows) if (row.id === 'a') row.state = 'disabled';
    await ticks(latency);
    await lock.run(async () => {
      const cached = (await store.get<MaskedEmail[]>(KEYS.aliases)) ?? [];
      for (const row of cached) if (row.id === 'a') row.state = 'disabled';
      await store.set({ [KEYS.aliases]: cached, changes: {} });
    });
    await sync;

    const aliases = (await memory.get<MaskedEmail[]>(KEYS.aliases)) ?? [];
    return {
      lost:
        !aliases.some((row) => row.id === 'a' && row.state === 'disabled') ||
        !aliases.some((row) => row.id === 'srv') ||
        JSON.stringify(await memory.get('changes')) !== '{}',
      ids: aliases.map((row) => row.id).toSorted(),
    };
  }

  const cases = Array.from({ length: 36 }, (_, settleAfter) =>
    [0, 1, 2, 3].map((latency) => [settleAfter, latency] as const),
  ).flat();

  it('loses neither the sync nor the settle at any interleaving', async () => {
    const results = await Promise.all(
      cases.map(async ([settleAfter, latency]) => ({
        label: `settle after ${settleAfter}, latency ${latency}`,
        result: await run(createLock(), settleAfter, latency),
      })),
    );
    for (const { label, result } of results) {
      expect({ label, ...result }).toEqual({ label, lost: false, ids: ['a', 'b', 'srv'] });
    }
  });

  it('would lose one of them at some interleaving without the lock', async () => {
    const results = await Promise.all(
      cases.map(([settleAfter, latency]) => run(NO_LOCK, settleAfter, latency)),
    );
    expect(results.some((result) => result.lost)).toBe(true);
  });
});

describe('sync takes the lock only around its final read and write', () => {
  it('does not hold the lock during the fetch', async () => {
    const store = createMemoryStore({
      [KEYS.token]: TOKEN,
      [KEYS.session]: SESSION,
      [KEYS.connection]: connected(),
    });
    const client = fakeClient();
    const lock = createLock();
    const service = createConnectionService({ store, client, now: () => NOW, lock });
    let release: () => void = () => undefined;
    client.getMaskedEmails.mockImplementation(
      () => new Promise<MaskedEmail[]>((resolve) => (release = () => resolve(NEW_ALIASES))),
    );
    const sync = service.sync();
    await ticks(5);
    // The fetch is pending; another holder gets the lock at once.
    await expect(lock.run(() => Promise.resolve('free'))).resolves.toBe('free');
    release();
    await sync;
    expect(await store.get(KEYS.aliases)).toEqual(NEW_ALIASES);
  });

  it('does not write a stale sync after the token changed while it waited for the lock', async () => {
    const memory = createMemoryStore({
      [KEYS.token]: TOKEN,
      [KEYS.session]: SESSION,
      [KEYS.aliases]: OLD_ALIASES,
      [KEYS.connection]: connected(),
    });
    const lock = createLock();
    const client = fakeClient();
    const service = createConnectionService({ store: memory, client, now: () => NOW, lock });
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const blocker = lock.run(() => gate);
    const sync = service.sync();
    await ticks(10);
    await memory.set({ [KEYS.token]: 'another-token' });
    release();
    await blocker;
    await sync;
    expect(await memory.get(KEYS.aliases)).toEqual(OLD_ALIASES);
  });
});

describe('saveToken takes the lock only around its store writes', () => {
  it('does not hold the lock during the token check', async () => {
    const memory = createMemoryStore({ [KEYS.connection]: connected() });
    const lock = createLock();
    const client = fakeClient();
    const service = createConnectionService({ store: memory, client, now: () => NOW, lock });
    let release: () => void = () => undefined;
    client.getSession.mockImplementation(
      () => new Promise<JmapSession>((resolve) => (release = () => resolve(SESSION))),
    );
    const saving = service.saveToken(TOKEN);
    await ticks(5);
    await expect(lock.run(() => Promise.resolve('free'))).resolves.toBe('free');
    release();
    await saving;
    expect(await memory.get(KEYS.token)).toBe(TOKEN);
  });
});

describe('icons and the account (R139)', () => {
  const ICONS = { account: SESSION.username, sites: { 'example.com': `${PNG_PREFIX}AAAA` } };
  const OTHER_ICONS = {
    account: 'other@example.com',
    sites: { 'example.com': `${PNG_PREFIX}BBBB` },
  };
  /** The icons are the connected account's, as the background writes them; `account` is that account. */
  const seedFor = (icons: unknown, account: string | null = SESSION.username) => ({
    [KEYS.token]: 'fmu1-old',
    [KEYS.session]: SESSION,
    [KEYS.aliases]: OLD_ALIASES,
    [KEYS.icons]: icons,
    [KEYS.connection]: connected({ account }),
  });
  const OTHER = OTHER_ICONS.account;

  /** How many times the icons value was read, which is the large one. */
  function countIconReads(store: ReturnType<typeof setup>['store']): () => number {
    const get = vi.spyOn(store, 'get');
    return () => get.mock.calls.filter(([key]) => key === KEYS.icons).length;
  }

  it('saveToken for a different account removes icons before the new aliases are written', async () => {
    const { store, service } = setup(seedFor(OTHER_ICONS, OTHER));
    const seen: Record<string, unknown>[] = [];
    store.subscribe((changes) => seen.push(changes));
    await service.saveToken(TOKEN);
    const removed = seen.findIndex((changes) => KEYS.icons in changes);
    const written = seen.findIndex((changes) => KEYS.aliases in changes);
    expect(removed).toBeGreaterThanOrEqual(0);
    expect(seen[removed]?.[KEYS.icons]).toBeUndefined();
    expect(removed).toBeLessThan(written);
    expect(await store.get(KEYS.icons)).toBeUndefined();
    expect(await store.get(KEYS.aliases)).toEqual(NEW_ALIASES);
  });

  it('saveToken removes icons that are malformed', async () => {
    const { store, service } = setup(seedFor('junk', OTHER));
    await service.saveToken(TOKEN);
    expect(await store.get(KEYS.icons)).toBeUndefined();
  });

  it('saveToken for the same account keeps icons', async () => {
    const { store, service } = setup(seedFor(ICONS));
    await service.saveToken(TOKEN);
    expect(await store.get(KEYS.icons)).toEqual(ICONS);
    expect(await store.get(KEYS.aliases)).toEqual(NEW_ALIASES);
  });

  it('sync that finds a different account removes icons', async () => {
    const { store, client, service } = setup(seedFor(OTHER_ICONS, OTHER));
    client.getSession.mockResolvedValue(SESSION);
    await store.set({ [KEYS.token]: TOKEN });
    await service.sync();
    expect(await store.get(KEYS.icons)).toBeUndefined();
    expect(await store.get(KEYS.aliases)).toEqual(NEW_ALIASES);
  });

  it('sync that finds the same account keeps icons', async () => {
    const { store, service } = setup(seedFor(ICONS));
    await store.set({ [KEYS.token]: TOKEN });
    await service.sync();
    expect(await store.get(KEYS.icons)).toEqual(ICONS);
  });

  it('sync for the connected account does not read the icons', async () => {
    const { store, service } = setup(seedFor(ICONS));
    await store.set({ [KEYS.token]: TOKEN });
    const reads = countIconReads(store);
    await service.sync();
    expect(reads()).toBe(0);
    expect(await store.get(KEYS.icons)).toEqual(ICONS);
    expect(await store.get(KEYS.aliases)).toEqual(NEW_ALIASES);
  });

  it('saveToken for the connected account does not read the icons', async () => {
    const { store, service } = setup(seedFor(ICONS));
    const reads = countIconReads(store);
    await service.saveToken(TOKEN);
    expect(reads()).toBe(0);
    expect(await store.get(KEYS.icons)).toEqual(ICONS);
  });

  it('sync with no connected account yet still compares the icons', async () => {
    const { store, service } = setup(seedFor(OTHER_ICONS, null));
    await store.set({ [KEYS.token]: TOKEN });
    await service.sync();
    expect(await store.get(KEYS.icons)).toBeUndefined();
  });

  it('saveToken after clearToken keeps the same account’s icons and drops another’s', async () => {
    const same = setup(seedFor(ICONS));
    await same.service.clearToken();
    await same.service.saveToken(TOKEN);
    expect(await same.store.get(KEYS.icons)).toEqual(ICONS);

    const other = setup(seedFor(OTHER_ICONS));
    await other.service.clearToken();
    await other.service.saveToken(TOKEN);
    expect(await other.store.get(KEYS.icons)).toBeUndefined();
  });

  it('sync that is no longer current keeps icons', async () => {
    const { store, client, service } = setup(seedFor(OTHER_ICONS, OTHER));
    client.getMaskedEmails.mockImplementation(async () => {
      await store.set({ [KEYS.token]: 'another-token' });
      return NEW_ALIASES;
    });
    await service.sync();
    expect(await store.get(KEYS.icons)).toEqual(OTHER_ICONS);
  });

  it('clearToken keeps icons', async () => {
    const { store, service } = setup(seedFor(ICONS));
    await service.clearToken();
    expect(await store.get(KEYS.icons)).toEqual(ICONS);
  });

  it.each(['unauthorized', 'no-permission'] as const)(
    'an invalid token keeps icons (%s)',
    async (kind) => {
      const { store, client, service } = setup(seedFor(ICONS));
      client.getSession.mockRejectedValue(new JmapError(kind));
      await service.saveToken(TOKEN);
      expect(await store.get(KEYS.icons)).toEqual(ICONS);
    },
  );

  it('a schema change removes icons', async () => {
    const { store, service } = setup({ ...seedFor(ICONS), [KEYS.schemaVersion]: 0 });
    await service.startup();
    expect(await store.get(KEYS.icons)).toBeUndefined();
  });
});
