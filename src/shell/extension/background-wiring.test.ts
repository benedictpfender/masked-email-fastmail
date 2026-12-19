import { describe, expect, it } from 'vitest';
import type { ChangeRecords } from '../../core/changes/types';
import { KEYS, SCHEMA_VERSION } from '../../core/connection/state';
import type { KeyValueStore } from '../../core/platform';
import {
  SESSION,
  TOKEN,
  alias,
  connected,
  deferred,
  fakeClient,
} from '../../core/testing/fixtures';
import { createMemoryStore } from '../../core/testing/memoryStore';
import { ticks } from '../../core/testing/yieldingStore';
import { createBackground } from './background-wiring';

const pending = (kind: 'disable' | 'enable' = 'disable') => ({
  kind,
  patch: { state: kind === 'disable' ? 'disabled' : 'enabled' },
  status: 'pending',
  at: 1,
});

const seed = (extra: Record<string, unknown> = {}) => ({
  [KEYS.schemaVersion]: SCHEMA_VERSION,
  [KEYS.token]: TOKEN,
  [KEYS.session]: SESSION,
  [KEYS.connection]: connected(),
  [KEYS.aliases]: [alias('a')],
  ...extra,
});

function setup(options: {
  initial?: Record<string, unknown>;
  /** Server rows; `getMaskedEmails` answers these (after `serverGate`, when given). */
  server?: ReturnType<typeof alias>[];
  /** Holds the store's first read of the schema version, so startup stays open. */
  startupGate?: Promise<void>;
  serverGate?: Promise<void>;
}) {
  const memory = createMemoryStore(options.initial ?? seed());
  const store: KeyValueStore & { dump(): Record<string, unknown> } = {
    ...memory,
    async get<T>(key: string) {
      if (key === KEYS.schemaVersion) await options.startupGate;
      return memory.get<T>(key);
    },
  };
  const client = fakeClient({
    getMaskedEmails: async () => {
      await options.serverGate;
      return options.server ?? [alias('a')];
    },
    updateMaskedEmail: () => Promise.resolve('updated'),
    createMaskedEmail: () =>
      Promise.resolve({
        kind: 'created',
        fields: {
          id: 'n',
          email: 'n@fastmail.com',
          createdAt: '2026-01-01T00:00:00Z',
          createdBy: 'test',
          lastMessageAt: null,
          url: null,
        },
      }),
  });
  const background = createBackground({
    store,
    client,
    now: () => 9_000,
    rasterise: () => Promise.resolve(null),
  });
  const records = async () => (await memory.get<ChangeRecords>(KEYS.changes)) ?? {};
  return { memory, client, background, records };
}

// A message that waits for `ready` and does nothing else.
const settled = (background: ReturnType<typeof setup>['background']) =>
  background.handle({ type: 'changes/dismiss', ids: [] });

describe('startup of a dead page', () => {
  it("a dead page's pending record that did not land is failed after the startup sync", async () => {
    const { client, background, records } = setup({
      initial: seed({ [KEYS.changes]: { a: pending('disable') } }),
      server: [alias('a')],
    });
    await settled(background);
    expect(client.getMaskedEmails).toHaveBeenCalledTimes(1);
    expect(await records()).toEqual({ a: { ...pending('disable'), status: 'failed' } });
  });

  it("a dead page's pending record that landed is dropped", async () => {
    const { memory, background, records } = setup({
      initial: seed({ [KEYS.changes]: { a: pending('disable') } }),
      server: [alias('a', { state: 'disabled' })],
    });
    await settled(background);
    expect(await records()).toEqual({});
    expect(((await memory.get<{ state: string }[]>(KEYS.aliases)) ?? [])[0]?.state).toBe(
      'disabled',
    );
  });
});

describe('a failed change', () => {
  it('runs a sync, then the reconcile', async () => {
    const { client, background, records } = setup({ server: [alias('a', { state: 'disabled' })] });
    client.updateMaskedEmail.mockRejectedValue(new Error('network'));
    await background.handle({
      type: 'alias/change',
      request: { id: 'a', kind: 'disable', patch: { state: 'disabled' } },
    });
    // The failure hook does not hold the reply up; let its sync and reconcile run.
    await ticks(10);
    expect(client.getMaskedEmails).toHaveBeenCalledTimes(1);
    // The sync found the change landed, and the reconcile then dropped the failed record.
    expect(await records()).toEqual({});
  });
});

describe('ordering at startup', () => {
  it("a change sent during startup is not failed as a dead page's record (O33)", async () => {
    const server = deferred();
    // A dead page's record for `b` holds `ready` in its sync, after startup itself is done.
    const { memory, client, background, records } = setup({
      initial: seed({
        [KEYS.aliases]: [alias('a'), alias('b')],
        [KEYS.changes]: { b: pending('disable') },
      }),
      server: [alias('a'), alias('b')],
      serverGate: server.promise,
    });
    const reply = background.handle({
      type: 'alias/change',
      request: { id: 'a', kind: 'disable', patch: { state: 'disabled' } },
    });
    await ticks(10);
    // The dead-page reconcile has not run: nothing was sent and no record for `a` was written.
    expect(client.updateMaskedEmail).not.toHaveBeenCalled();
    expect(Object.keys(await records())).toEqual(['b']);

    server.resolve();
    await reply;
    expect(client.updateMaskedEmail).toHaveBeenCalledTimes(1);
    // `a` settled; only the dead page's record was failed.
    expect(await records()).toEqual({ b: { ...pending('disable'), status: 'failed' } });
    const rows = (await memory.get<{ id: string; state: string }[]>(KEYS.aliases)) ?? [];
    expect(rows.find((row) => row.id === 'a')?.state).toBe('disabled');
  });

  it('create waits only for startup', async () => {
    const startup = deferred();
    const server = deferred();
    // A pending record makes `ready` run a sync, which stays held on the server.
    const { client, background } = setup({
      initial: seed({ [KEYS.changes]: { a: pending('disable') } }),
      startupGate: startup.promise,
      serverGate: server.promise,
    });
    const reply = background.handle({ type: 'alias/create', options: {} });
    await ticks(10);
    expect(client.createMaskedEmail).not.toHaveBeenCalled();

    startup.resolve();
    await expect(reply).resolves.toMatchObject({ ok: true });
    // The create is answered while the sync that `ready` waits for is still held.
    expect(client.getMaskedEmails).toHaveBeenCalledTimes(1);
    server.resolve();
    await settled(background);
  });
});
