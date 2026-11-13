import { describe, expect, it, vi } from 'vitest';
import type { CreatedFields, JmapClient, JmapSession } from '../jmap/client';
import { JmapError, type JmapErrorKind } from '../jmap/errors';
import { KEYS } from '../connection/state';
import type { KeyValueStore } from '../platform';
import { createLock, type Lock } from '../lock';
import { createMemoryStore } from '../testing/memoryStore';
import { ticks, yieldingStore } from '../testing/yieldingStore';
import { createConnectionService } from '../connection/service';
import type { CreateArgs, MaskedEmail } from '../types';
import { createCreateService, mergeCreated } from './service';

const TOKEN = 'fmu1-secret-token';
const SESSION: JmapSession = {
  apiUrl: 'https://ams.api.fastmail.com/jmap/api/',
  accountId: 'u1',
  username: 'me@example.com',
};
const FRESH_SESSION: JmapSession = { ...SESSION, accountId: 'u2' };
const ARGS: CreateArgs = { forDomain: 'https://www.example.com', description: 'Shopping' };
const FIELDS: CreatedFields = {
  id: 'new1',
  email: 'abc.def@fastmail.com',
  createdAt: '2026-11-11T10:00:00Z',
  createdBy: 'Masked Email for Fastmail',
  lastMessageAt: null,
  url: 'https://app.fastmail.com/masked/new1',
};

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

function fakeClient() {
  return {
    getSession: vi.fn<JmapClient['getSession']>(() => Promise.resolve(FRESH_SESSION)),
    getMaskedEmails: vi.fn<JmapClient['getMaskedEmails']>(() =>
      Promise.reject(new Error('getMaskedEmails is not used by the create service')),
    ),
    createMaskedEmail: vi.fn<JmapClient['createMaskedEmail']>(() =>
      Promise.resolve({ kind: 'created', fields: FIELDS }),
    ),
    updateMaskedEmail: vi.fn<JmapClient['updateMaskedEmail']>(() =>
      Promise.reject(new Error('updateMaskedEmail is not used by the create service')),
    ),
  };
}

const seed = (extra: Record<string, unknown> = {}) => ({
  [KEYS.token]: TOKEN,
  [KEYS.session]: SESSION,
  ...extra,
});

function setup(initial: Record<string, unknown> = seed()) {
  const store = createMemoryStore(initial);
  const client = fakeClient();
  const onFailure = vi.fn<() => Promise<void>>(() => Promise.resolve());
  const service = createCreateService({ store, client, onFailure, lock: createLock() });
  return { store, client, onFailure, service };
}

describe('mergeCreated (R82)', () => {
  it('combines the response fields with the arguments', () => {
    expect(mergeCreated(ARGS, FIELDS)).toEqual({
      id: 'new1',
      email: 'abc.def@fastmail.com',
      state: 'enabled',
      forDomain: 'https://www.example.com',
      description: 'Shopping',
      lastMessageAt: null,
      createdAt: '2026-11-11T10:00:00Z',
      createdBy: 'Masked Email for Fastmail',
      url: 'https://app.fastmail.com/masked/new1',
    });
  });

  it('uses empty strings for an omitted domain and description', () => {
    const merged = mergeCreated({}, FIELDS);
    expect(merged.forDomain).toBe('');
    expect(merged.description).toBe('');
    expect(merged.state).toBe('enabled');
  });
});

describe('create', () => {
  it('stores the merged row and returns it', async () => {
    const { store, client, onFailure, service } = setup();
    const result = await service.create(ARGS);
    const expected = mergeCreated(ARGS, FIELDS);
    expect(result).toEqual({ ok: true, alias: expected });
    expect(client.createMaskedEmail).toHaveBeenCalledWith(SESSION, TOKEN, ARGS);
    expect(await store.get(KEYS.aliases)).toEqual([expected]);
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('writes the unseen marker in the same store write as the aliases (R96)', async () => {
    const memory = createMemoryStore(seed());
    const writes: Record<string, unknown>[] = [];
    const store: KeyValueStore = {
      ...memory,
      set: (values) => {
        writes.push(values);
        return memory.set(values);
      },
    };
    const service = createCreateService({ store, client: fakeClient(), lock: createLock() });
    await service.create(ARGS);
    const aliasWrites = writes.filter((values) => KEYS.aliases in values);
    expect(aliasWrites).toHaveLength(1);
    expect(aliasWrites[0]).toEqual({
      [KEYS.aliases]: [mergeCreated(ARGS, FIELDS)],
      [KEYS.unseenCreateId]: 'new1',
    });
    expect(await memory.get(KEYS.unseenCreateId)).toBe('new1');
    expect(writes.filter((values) => KEYS.unseenCreateId in values)).toHaveLength(1);
  });

  it('overwrites an older unseen marker with the newest alias', async () => {
    const { store, service } = setup(seed({ [KEYS.unseenCreateId]: 'older' }));
    await service.create(ARGS);
    expect(await store.get(KEYS.unseenCreateId)).toBe('new1');
  });

  it('appends after existing aliases', async () => {
    const { store, service } = setup(seed({ [KEYS.aliases]: [alias('a'), alias('b')] }));
    await service.create(ARGS);
    expect(await store.get<MaskedEmail[]>(KEYS.aliases)).toEqual([
      alias('a'),
      alias('b'),
      mergeCreated(ARGS, FIELDS),
    ]);
  });

  it('replaces an existing row with the same id instead of duplicating it', async () => {
    const { store, service } = setup(
      seed({ [KEYS.aliases]: [alias('a'), alias('new1'), alias('b')] }),
    );
    await service.create(ARGS);
    expect(await store.get<MaskedEmail[]>(KEYS.aliases)).toEqual([
      alias('a'),
      mergeCreated(ARGS, FIELDS),
      alias('b'),
    ]);
  });

  it('fails without calling the client when there is no token', async () => {
    const { client, onFailure, service } = setup({});
    expect(await service.create(ARGS)).toEqual({ ok: false });
    expect(onFailure).toHaveBeenCalledOnce();
    expect(client.getSession).not.toHaveBeenCalled();
    expect(client.createMaskedEmail).not.toHaveBeenCalled();
  });

  it('fetches and stores the session when it is missing', async () => {
    const { store, client, service } = setup({ [KEYS.token]: TOKEN });
    const result = await service.create(ARGS);
    expect(result.ok).toBe(true);
    expect(client.getSession).toHaveBeenCalledWith(TOKEN);
    expect(client.createMaskedEmail).toHaveBeenCalledWith(FRESH_SESSION, TOKEN, ARGS);
    expect(await store.get(KEYS.session)).toEqual(FRESH_SESSION);
  });

  it('fails and calls onFailure when the server rejects the create', async () => {
    const { store, client, onFailure, service } = setup();
    client.createMaskedEmail.mockResolvedValue({ kind: 'rejected' });
    expect(await service.create(ARGS)).toEqual({ ok: false });
    expect(onFailure).toHaveBeenCalledOnce();
    expect(await store.get(KEYS.aliases)).toBeUndefined();
    expect(await store.get(KEYS.unseenCreateId)).toBeUndefined();
  });

  it.each<JmapErrorKind>(['network', 'timeout', 'server', 'bad-response', 'no-permission'])(
    'fails and calls onFailure on a %s error',
    async (kind) => {
      const { store, client, onFailure, service } = setup();
      client.createMaskedEmail.mockRejectedValue(new JmapError(kind));
      expect(await service.create(ARGS)).toEqual({ ok: false });
      expect(client.createMaskedEmail).toHaveBeenCalledOnce();
      expect(onFailure).toHaveBeenCalledOnce();
      expect(await store.get(KEYS.aliases)).toBeUndefined();
      expect(await store.get(KEYS.unseenCreateId)).toBeUndefined();
    },
  );

  it('fails on a non-JMAP error', async () => {
    const { client, onFailure, service } = setup();
    client.createMaskedEmail.mockRejectedValue(new TypeError('boom'));
    expect(await service.create(ARGS)).toEqual({ ok: false });
    expect(onFailure).toHaveBeenCalledOnce();
  });

  it('fetches one fresh session and retries once on unauthorized', async () => {
    const { store, client, onFailure, service } = setup();
    client.createMaskedEmail.mockRejectedValueOnce(new JmapError('unauthorized', 401));
    const result = await service.create(ARGS);
    expect(result.ok).toBe(true);
    expect(client.getSession).toHaveBeenCalledOnce();
    expect(client.createMaskedEmail).toHaveBeenCalledTimes(2);
    expect(client.createMaskedEmail).toHaveBeenLastCalledWith(FRESH_SESSION, TOKEN, ARGS);
    expect(await store.get(KEYS.session)).toEqual(FRESH_SESSION);
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('fails after a second unauthorized without a third attempt', async () => {
    const { client, onFailure, service } = setup();
    client.createMaskedEmail.mockRejectedValue(new JmapError('unauthorized', 401));
    expect(await service.create(ARGS)).toEqual({ ok: false });
    expect(client.getSession).toHaveBeenCalledOnce();
    expect(client.createMaskedEmail).toHaveBeenCalledTimes(2);
    expect(onFailure).toHaveBeenCalledOnce();
  });

  it('fails when the fresh session fetch throws', async () => {
    const { client, onFailure, service } = setup();
    client.createMaskedEmail.mockRejectedValue(new JmapError('unauthorized', 401));
    client.getSession.mockRejectedValue(new JmapError('network'));
    expect(await service.create(ARGS)).toEqual({ ok: false });
    expect(client.createMaskedEmail).toHaveBeenCalledOnce();
    expect(onFailure).toHaveBeenCalledOnce();
  });

  it('does not write the cache when the token was cleared during the request', async () => {
    const { store, client, service } = setup(seed({ [KEYS.aliases]: [alias('a')] }));
    client.createMaskedEmail.mockImplementation(async () => {
      await store.remove([KEYS.token, KEYS.session, KEYS.aliases]);
      return { kind: 'created', fields: FIELDS };
    });
    expect(await service.create(ARGS)).toEqual({ ok: false });
    expect(await store.get(KEYS.aliases)).toBeUndefined();
    expect(await store.get(KEYS.unseenCreateId)).toBeUndefined();
  });

  it('does not write the cache when the token was replaced during the request', async () => {
    const { store, client, service } = setup(seed({ [KEYS.aliases]: [alias('a')] }));
    client.createMaskedEmail.mockImplementation(async () => {
      await store.set({ [KEYS.token]: 'other-token' });
      return { kind: 'created', fields: FIELDS };
    });
    expect(await service.create(ARGS)).toEqual({ ok: false });
    expect(await store.get(KEYS.aliases)).toEqual([alias('a')]);
    expect(await store.get(KEYS.unseenCreateId)).toBeUndefined();
  });

  it('does not store a fresh session after the token was cleared', async () => {
    const { store, client, service } = setup();
    client.createMaskedEmail.mockRejectedValue(new JmapError('unauthorized', 401));
    client.getSession.mockImplementation(async () => {
      await store.remove([KEYS.token, KEYS.session]);
      return FRESH_SESSION;
    });
    expect(await service.create(ARGS)).toEqual({ ok: false });
    expect(await store.get(KEYS.session)).toBeUndefined();
    expect(client.createMaskedEmail).toHaveBeenCalledOnce();
  });

  it('swallows an onFailure that throws', async () => {
    const { client, onFailure, service } = setup();
    client.createMaskedEmail.mockRejectedValue(new JmapError('network'));
    onFailure.mockRejectedValue(new Error('sync broke'));
    expect(await service.create(ARGS)).toEqual({ ok: false });
  });

  it('swallows an onFailure that throws synchronously', async () => {
    const store = createMemoryStore(seed());
    const client = fakeClient();
    client.createMaskedEmail.mockRejectedValue(new JmapError('network'));
    const service = createCreateService({
      store,
      client,
      lock: createLock(),
      onFailure: () => {
        throw new Error('sync broke');
      },
    });
    expect(await service.create(ARGS)).toEqual({ ok: false });
  });

  it('works without onFailure', async () => {
    const store = createMemoryStore(seed());
    const client = fakeClient();
    client.createMaskedEmail.mockRejectedValue(new JmapError('network'));
    const service = createCreateService({ store, client, lock: createLock() });
    expect(await service.create(ARGS)).toEqual({ ok: false });
  });

  it('does not throw when the store throws', async () => {
    const memory = createMemoryStore(seed());
    const broken: KeyValueStore = {
      ...memory,
      set: () => Promise.reject(new Error('quota')),
    };
    const client = fakeClient();
    const onFailure = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const service = createCreateService({ store: broken, client, onFailure, lock: createLock() });
    expect(await service.create(ARGS)).toEqual({ ok: false });
    expect(onFailure).toHaveBeenCalledOnce();
  });

  it('does not throw when reading the store throws', async () => {
    const memory = createMemoryStore(seed());
    const broken: KeyValueStore = { ...memory, get: () => Promise.reject(new Error('gone')) };
    const service = createCreateService({
      store: broken,
      client: fakeClient(),
      lock: createLock(),
    });
    expect(await service.create(ARGS)).toEqual({ ok: false });
  });

  it('never puts the token in the result or in a stored value', async () => {
    const { store, client, service } = setup({ [KEYS.token]: TOKEN });
    const ok = await service.create(ARGS);
    client.createMaskedEmail.mockRejectedValue(new JmapError('network'));
    const failed = await service.create(ARGS);
    expect(JSON.stringify(ok)).not.toContain(TOKEN);
    expect(JSON.stringify(failed)).not.toContain(TOKEN);
    const { [KEYS.token]: _token, ...rest } = store.dump();
    expect(JSON.stringify(rest)).not.toContain(TOKEN);
  });

  it('never logs', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => undefined),
    );
    const { client, service } = setup();
    client.createMaskedEmail.mockRejectedValue(new JmapError('network'));
    await service.create(ARGS);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});

/** A lock that guards nothing, to show the interleaving test can lose an update. */
const NO_LOCK: Lock = { run: (fn) => fn() };

describe('create interleaved with a sync (R115)', () => {
  const created = mergeCreated(ARGS, FIELDS);

  /**
   * A create and a sync on one store that yields at every access. The fake server
   * records the new alias when the create request is made and answers the fetch with
   * what it holds when the fetch request is made, as the real one does.
   */
  async function run(lock: Lock, createAfter: number, fetchLatency: number, createLatency: number) {
    const rows = [alias('a'), alias('b')];
    const memory = createMemoryStore({
      ...seed(),
      [KEYS.aliases]: [alias('a'), alias('b')],
      [KEYS.connection]: {
        status: 'connected',
        account: SESSION.username,
        lastSyncedAt: 1,
        syncingSince: null,
        errorDetail: null,
      },
    });
    const store = yieldingStore(memory);
    const client = fakeClient();
    client.createMaskedEmail.mockImplementation(async () => {
      rows.push(created);
      await ticks(createLatency);
      return { kind: 'created', fields: FIELDS };
    });
    client.getMaskedEmails.mockImplementation(async () => {
      const snapshot = structuredClone(rows);
      await ticks(fetchLatency);
      return snapshot;
    });
    const createService = createCreateService({ store, client, lock });
    const connection = createConnectionService({ store, client, now: () => 5, lock });

    const sync = connection.sync();
    await ticks(createAfter);
    const result = await createService.create(ARGS);
    await sync;

    const aliases = (await memory.get<MaskedEmail[]>(KEYS.aliases)) ?? [];
    return {
      ok: result.ok,
      ids: aliases.map((row) => row.id).toSorted(),
      marker: await memory.get(KEYS.unseenCreateId),
    };
  }

  const cases = Array.from({ length: 24 }, (_, createAfter) =>
    [0, 1, 2, 3].flatMap((fetchLatency) =>
      [0, 1, 2, 3].map((createLatency) => [createAfter, fetchLatency, createLatency] as const),
    ),
  ).flat();

  it('keeps the created alias, once, whichever finishes first', async () => {
    const results = await Promise.all(
      cases.map(async ([createAfter, fetchLatency, createLatency]) => ({
        label: `create after ${createAfter}, fetch latency ${fetchLatency}, create latency ${createLatency}`,
        result: await run(createLock(), createAfter, fetchLatency, createLatency),
      })),
    );
    for (const { label, result } of results) {
      expect({ label, ...result }).toEqual({
        label,
        ok: true,
        ids: ['a', 'b', 'new1'],
        marker: 'new1',
      });
    }
  });

  it('would lose the created alias at some interleaving without the lock', async () => {
    const results = await Promise.all(
      cases.map(([createAfter, fetchLatency, createLatency]) =>
        run(NO_LOCK, createAfter, fetchLatency, createLatency),
      ),
    );
    expect(results.some((result) => result.ids.join() === 'a,b')).toBe(true);
  });
});

describe('create under the lock', () => {
  it('does not hold the lock during the request', async () => {
    const lock = createLock();
    const store = createMemoryStore(seed());
    const client = fakeClient();
    let release: () => void = () => undefined;
    client.createMaskedEmail.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ kind: 'created', fields: FIELDS });
        }),
    );
    const pending = createCreateService({ store, client, lock }).create(ARGS);
    await ticks(5);
    await expect(lock.run(() => Promise.resolve('free'))).resolves.toBe('free');
    release();
    expect(await pending).toMatchObject({ ok: true });
  });

  it('writes nothing when the token changed while it waited for the lock', async () => {
    const lock = createLock();
    const store = createMemoryStore(seed({ [KEYS.aliases]: [alias('a')] }));
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const blocker = lock.run(() => gate);
    const { client, onFailure } = setup();
    const service = createCreateService({ store, client, lock, onFailure });
    const pending = service.create(ARGS);
    await ticks(10);
    await store.set({ [KEYS.token]: 'another-token' });
    release();
    await blocker;
    expect(await pending).toEqual({ ok: false });
    expect(await store.get(KEYS.aliases)).toEqual([alias('a')]);
    expect(await store.get(KEYS.unseenCreateId)).toBeUndefined();
  });
});
