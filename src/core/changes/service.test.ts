import { describe, expect, it, vi } from 'vitest';
import { createConnectionService } from '../connection/service';
import { KEYS } from '../connection/state';
import { JmapError } from '../jmap/errors';
import { createLock, type Lock } from '../lock';
import type { KeyValueStore } from '../platform';
import { createMemoryStore } from '../testing/memoryStore';
import { ticks, yieldingStore } from '../testing/yieldingStore';
import type { MaskedEmail } from '../types';
import { createChangeService, type ChangeService } from './service';
import type { ChangeRecords, ChangeRequest } from './types';
import {
  FRESH_SESSION,
  SESSION,
  TOKEN,
  alias,
  connected,
  deferred,
  fakeClient,
} from '../testing/fixtures';

const NOW = 7_000;

const disable = (id: string): ChangeRequest => ({
  id,
  kind: 'disable',
  patch: { state: 'disabled' },
});

/** The change service only updates; the update succeeds unless a test says otherwise. */
const changeClient = () => fakeClient({ updateMaskedEmail: () => Promise.resolve('updated') });

const seed = (extra: Record<string, unknown> = {}) => ({
  [KEYS.token]: TOKEN,
  [KEYS.session]: SESSION,
  [KEYS.aliases]: [alias('a'), alias('b')],
  ...extra,
});

function setup(initial: Record<string, unknown> = seed()) {
  const store = createMemoryStore(initial);
  const sets: Record<string, unknown>[] = [];
  const recording: KeyValueStore & { dump(): Record<string, unknown> } = {
    ...store,
    set(values) {
      sets.push(structuredClone(values));
      return store.set(values);
    },
  };
  const client = changeClient();
  const onFailure = vi.fn<() => Promise<void>>(() => Promise.resolve());
  const service = createChangeService({
    store: recording,
    client,
    now: () => NOW,
    lock: createLock(),
    onFailure,
  });
  return { store, sets, client, onFailure, service };
}

const aliasesOf = async (store: KeyValueStore) =>
  (await store.get<MaskedEmail[]>(KEYS.aliases)) ?? [];
const recordsOf = async (store: KeyValueStore) =>
  (await store.get<ChangeRecords>(KEYS.changes)) ?? {};

describe('apply: success', () => {
  // Guarantee: write pending before send
  it('writes the patched row and removes the record in one set', async () => {
    const { store, sets, client, onFailure, service } = setup();
    await service.apply(disable('a'));

    expect(client.updateMaskedEmail).toHaveBeenCalledExactlyOnceWith(SESSION, TOKEN, 'a', {
      state: 'disabled',
    });
    const aliases = await aliasesOf(store);
    expect(aliases.map((row) => [row.id, row.state])).toEqual([
      ['a', 'disabled'],
      ['b', 'enabled'],
    ]);
    expect(await recordsOf(store)).toEqual({});
    // One write for the pending record, one for the settle, and the settle holds both keys.
    expect(sets).toHaveLength(2);
    expect(Object.keys(sets[1] ?? {}).toSorted()).toEqual([KEYS.aliases, KEYS.changes]);
    expect(onFailure).not.toHaveBeenCalled();
  });

  // Guarantee: write pending before send
  it('has written the pending record when the request is sent', async () => {
    const { store, client, service } = setup();
    let seen: ChangeRecords | undefined;
    client.updateMaskedEmail.mockImplementation(async () => {
      seen = await recordsOf(store);
      return 'updated';
    });
    await service.apply({ id: 'a', kind: 'disable', patch: { state: 'disabled' } });
    expect(seen).toEqual({
      a: { kind: 'disable', patch: { state: 'disabled' }, status: 'pending', at: NOW },
    });
  });

  it('keeps the records of other aliases', async () => {
    const other = { kind: 'note', patch: { description: 'x' }, status: 'failed', at: 1 };
    const { store, service } = setup(seed({ [KEYS.changes]: { b: other } }));
    await service.apply(disable('a'));
    expect(await recordsOf(store)).toEqual({ b: other });
  });

  it('sends a note that clears the description as an empty string', async () => {
    const { store, client, service } = setup(
      seed({ [KEYS.aliases]: [alias('a', { description: 'old' })] }),
    );
    await service.apply({ id: 'a', kind: 'note', patch: { description: '' } });
    expect(client.updateMaskedEmail).toHaveBeenCalledExactlyOnceWith(SESSION, TOKEN, 'a', {
      description: '',
    });
    expect((await aliasesOf(store))[0]?.description).toBe('');
  });

  it('fetches and stores a session when none is stored', async () => {
    const { store, client, service } = setup(seed({ [KEYS.session]: undefined }));
    await store.remove([KEYS.session]);
    await service.apply(disable('a'));
    expect(client.getSession).toHaveBeenCalledExactlyOnceWith(TOKEN);
    expect(client.updateMaskedEmail.mock.calls[0]?.[0]).toEqual(FRESH_SESSION);
    expect(await store.get(KEYS.session)).toEqual(FRESH_SESSION);
  });

  it('removes the record and leaves the cache when the alias is gone at settle', async () => {
    const { store, client, service } = setup();
    client.updateMaskedEmail.mockImplementation(async () => {
      await store.set({ [KEYS.aliases]: [alias('b')] });
      return 'updated';
    });
    await service.apply(disable('a'));
    expect((await aliasesOf(store)).map((row) => row.id)).toEqual(['b']);
    expect(await recordsOf(store)).toEqual({});
  });
});

describe('apply: failure', () => {
  const failureCases: [string, (client: ReturnType<typeof changeClient>) => void][] = [
    ['notUpdated', (c) => c.updateMaskedEmail.mockResolvedValue('rejected')],
    ['a 500', (c) => c.updateMaskedEmail.mockRejectedValue(new JmapError('server', 500))],
    ['a timeout', (c) => c.updateMaskedEmail.mockRejectedValue(new JmapError('timeout'))],
    ['a plain throw', (c) => c.updateMaskedEmail.mockRejectedValue(new Error('boom'))],
  ];

  it.each(failureCases)(
    'marks the record failed, leaves the cache and calls onFailure once for %s',
    async (_name, arrange) => {
      const { store, sets, client, onFailure, service } = setup();
      arrange(client);
      await expect(service.apply(disable('a'))).resolves.toBeUndefined();

      expect(await recordsOf(store)).toEqual({
        a: { kind: 'disable', patch: { state: 'disabled' }, status: 'failed', at: NOW },
      });
      expect(await aliasesOf(store)).toEqual([alias('a'), alias('b')]);
      // The failure settle is one write of `changes` only.
      expect(Object.keys(sets.at(-1) ?? {})).toEqual([KEYS.changes]);
      expect(onFailure).toHaveBeenCalledTimes(1);
    },
  );

  it('stamps the failed record with the time of the failure', async () => {
    const store = createMemoryStore(seed());
    const client = changeClient();
    let clock = 100;
    client.updateMaskedEmail.mockImplementation(() => {
      clock = 900;
      return Promise.resolve('rejected');
    });
    const service = createChangeService({ store, client, now: () => clock, lock: createLock() });
    await service.apply(disable('a'));
    expect((await recordsOf(store)).a?.at).toBe(900);
  });

  it('calls onFailure after the failed record is written and outside the lock', async () => {
    const store = createMemoryStore(seed());
    const client = changeClient();
    client.updateMaskedEmail.mockResolvedValue('rejected');
    const lock = createLock();
    let seenRecords: ChangeRecords | undefined;
    let lockFree = false;
    const service = createChangeService({
      store,
      client,
      now: () => NOW,
      lock,
      onFailure: async () => {
        seenRecords = await recordsOf(store);
        lockFree = await lock.run(() => Promise.resolve(true));
      },
    });
    await service.apply(disable('a'));
    expect(seenRecords?.a?.status).toBe('failed');
    expect(lockFree).toBe(true);
  });

  it('swallows a throw from onFailure', async () => {
    const { client, onFailure, service } = setup();
    client.updateMaskedEmail.mockResolvedValue('rejected');
    onFailure.mockRejectedValue(new Error('sync broke'));
    await expect(service.apply(disable('a'))).resolves.toBeUndefined();
  });

  it('retries a 401 once with a fresh session', async () => {
    const { store, client, onFailure, service } = setup();
    client.updateMaskedEmail
      .mockRejectedValueOnce(new JmapError('unauthorized', 401))
      .mockResolvedValueOnce('updated');
    await service.apply(disable('a'));

    expect(client.getSession).toHaveBeenCalledExactlyOnceWith(TOKEN);
    expect(client.updateMaskedEmail).toHaveBeenCalledTimes(2);
    expect(client.updateMaskedEmail.mock.calls[0]?.[0]).toEqual(SESSION);
    expect(client.updateMaskedEmail.mock.calls[1]?.[0]).toEqual(FRESH_SESSION);
    expect(await store.get(KEYS.session)).toEqual(FRESH_SESSION);
    expect((await aliasesOf(store))[0]?.state).toBe('disabled');
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('fails after a second 401 without a third request', async () => {
    const { store, client, onFailure, service } = setup();
    client.updateMaskedEmail.mockRejectedValue(new JmapError('unauthorized', 401));
    await service.apply(disable('a'));
    expect(client.updateMaskedEmail).toHaveBeenCalledTimes(2);
    expect(client.getSession).toHaveBeenCalledTimes(1);
    expect((await recordsOf(store)).a?.status).toBe('failed');
    expect(onFailure).toHaveBeenCalledTimes(1);
  });

  it('fails when the fresh session cannot be fetched', async () => {
    const { store, client, service } = setup();
    client.updateMaskedEmail.mockRejectedValue(new JmapError('unauthorized', 401));
    client.getSession.mockRejectedValue(new JmapError('network'));
    await service.apply(disable('a'));
    expect((await recordsOf(store)).a?.status).toBe('failed');
  });

  // Guarantee: token never leaks
  it('never puts the token in the stored record', async () => {
    const { store, client, service } = setup();
    client.updateMaskedEmail.mockRejectedValue(new JmapError('server', 500));
    await service.apply(disable('a'));
    expect(JSON.stringify(await recordsOf(store))).not.toContain(TOKEN);
  });
});

describe('apply: nothing to do', () => {
  it('writes nothing and sends nothing without a token', async () => {
    const { sets, client, onFailure, service } = setup(seed({ [KEYS.token]: '' }));
    await service.apply(disable('a'));
    expect(client.updateMaskedEmail).not.toHaveBeenCalled();
    expect(sets).toEqual([]);
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('writes nothing and sends nothing for an alias that is not cached', async () => {
    const { sets, client, service } = setup();
    await service.apply(disable('zzz'));
    expect(client.updateMaskedEmail).not.toHaveBeenCalled();
    expect(sets).toEqual([]);
  });

  it('writes nothing and sends nothing when no aliases are cached', async () => {
    const { sets, client, service } = setup({ [KEYS.token]: TOKEN, [KEYS.session]: SESSION });
    await service.apply(disable('a'));
    expect(client.updateMaskedEmail).not.toHaveBeenCalled();
    expect(sets).toEqual([]);
  });

  it.each([
    ['cleared', (store: KeyValueStore) => store.remove([KEYS.token])],
    ['replaced', (store: KeyValueStore) => store.set({ [KEYS.token]: 'another-token' })],
  ])('writes nothing at settle when the token was %s during the request', async (_name, change) => {
    const { store, sets, client, onFailure, service } = setup();
    client.updateMaskedEmail.mockImplementation(async () => {
      await change(store);
      return 'updated';
    });
    await service.apply(disable('a'));
    // Only the pending record was written; the settle wrote nothing.
    expect(sets).toHaveLength(1);
    expect(await aliasesOf(store)).toEqual([alias('a'), alias('b')]);
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('writes no failure when the token was cleared during a failing request', async () => {
    const { store, sets, client, onFailure, service } = setup();
    client.updateMaskedEmail.mockImplementation(async () => {
      await store.remove([KEYS.token]);
      throw new JmapError('server', 500);
    });
    await service.apply(disable('a'));
    expect(sets).toHaveLength(1);
    expect(onFailure).not.toHaveBeenCalled();
  });
});

describe('apply: one running and one waiting request per alias (R116)', () => {
  it('sends exactly two requests for three quick requests, the second with the merged patch', async () => {
    const { store, client, service } = setup(
      seed({ [KEYS.aliases]: [alias('a', { description: 'old' })] }),
    );
    const first = deferred<'updated'>();
    client.updateMaskedEmail.mockReturnValueOnce(first.promise);

    const one = service.apply({ id: 'a', kind: 'disable', patch: { state: 'disabled' } });
    await ticks(3);
    expect(client.updateMaskedEmail).toHaveBeenCalledTimes(1);
    const two = service.apply({ id: 'a', kind: 'note', patch: { description: 'first' } });
    const three = service.apply({ id: 'a', kind: 'enable', patch: { state: 'enabled' } });
    const four = service.apply({ id: 'a', kind: 'note', patch: { description: 'final' } });
    await ticks(3);
    expect(client.updateMaskedEmail).toHaveBeenCalledTimes(1);

    first.resolve('updated');
    await Promise.all([one, two, three, four]);

    expect(client.updateMaskedEmail).toHaveBeenCalledTimes(2);
    expect(client.updateMaskedEmail.mock.calls[0]?.[3]).toEqual({ state: 'disabled' });
    expect(client.updateMaskedEmail.mock.calls[1]?.[3]).toEqual({
      state: 'enabled',
      description: 'final',
    });
    const [row] = await aliasesOf(store);
    expect([row?.state, row?.description]).toEqual(['enabled', 'final']);
    expect(await recordsOf(store)).toEqual({});
  });

  it('takes the kind of the newer request', async () => {
    const { store, client, service } = setup();
    const first = deferred<'updated'>();
    client.updateMaskedEmail.mockReturnValueOnce(first.promise);
    client.updateMaskedEmail.mockResolvedValueOnce('rejected');
    const one = service.apply(disable('a'));
    await ticks(3);
    const two = service.apply({ id: 'a', kind: 'note', patch: { description: 'x' } });
    const three = service.apply({ id: 'a', kind: 'enable', patch: { state: 'enabled' } });
    first.resolve('updated');
    await Promise.all([one, two, three]);
    expect((await recordsOf(store)).a?.kind).toBe('enable');
  });

  it('sends only the undo when the undo arrives before the delete has started', async () => {
    const { store, client, service } = setup(
      seed({ [KEYS.aliases]: [alias('a', { state: 'disabled' })] }),
    );
    const blocker = deferred<'updated'>();
    client.updateMaskedEmail.mockReturnValueOnce(blocker.promise);
    const running = service.apply({ id: 'a', kind: 'note', patch: { description: 'n' } });
    await ticks(3);
    const del = service.apply({ id: 'a', kind: 'delete', patch: { state: 'deleted' } });
    const undo = service.apply({ id: 'a', kind: 'undo', patch: { state: 'disabled' } });
    blocker.resolve('updated');
    await Promise.all([running, del, undo]);

    expect(client.updateMaskedEmail).toHaveBeenCalledTimes(2);
    expect(client.updateMaskedEmail.mock.calls[1]?.[3]).toEqual({ state: 'disabled' });
    expect((await aliasesOf(store))[0]?.state).toBe('disabled');
  });

  it('runs two aliases at the same time', async () => {
    const { store, client, service } = setup();
    const a = deferred<'updated'>();
    const b = deferred<'updated'>();
    client.updateMaskedEmail.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
    const doneA = service.apply(disable('a'));
    const doneB = service.apply(disable('b'));
    await ticks(5);

    expect(client.updateMaskedEmail).toHaveBeenCalledTimes(2);
    expect(Object.keys(await recordsOf(store)).toSorted()).toEqual(['a', 'b']);

    b.resolve('updated');
    await doneB;
    expect(Object.keys(await recordsOf(store))).toEqual(['a']);
    a.resolve('updated');
    await doneA;
    expect(await recordsOf(store)).toEqual({});
    expect((await aliasesOf(store)).map((row) => row.state)).toEqual(['disabled', 'disabled']);
  });

  it('keeps a later job running after an earlier one failed', async () => {
    const { client, onFailure, service } = setup();
    const first = deferred<'updated'>();
    client.updateMaskedEmail.mockReturnValueOnce(first.promise).mockResolvedValueOnce('updated');
    const one = service.apply(disable('a'));
    await ticks(3);
    const two = service.apply({ id: 'a', kind: 'enable', patch: { state: 'enabled' } });
    first.reject(new JmapError('server', 500));
    await Promise.all([one, two]);
    expect(client.updateMaskedEmail).toHaveBeenCalledTimes(2);
    expect(onFailure).toHaveBeenCalledTimes(1);
  });

  /** Each update waits for its own gate; `sent` lists them in order with the record stored at send time. */
  function gated(store: KeyValueStore, client: ReturnType<typeof changeClient>) {
    const sent: {
      patch: ChangeRequest['patch'];
      record: ChangeRecords[string] | undefined;
      gate: ReturnType<typeof deferred<'updated' | 'rejected'>>;
    }[] = [];
    client.updateMaskedEmail.mockImplementation(async (_session, _token, id, patch) => {
      const record = (await recordsOf(store))[id];
      const gate = deferred<'updated' | 'rejected'>();
      sent.push({ patch, record, gate });
      return gate.promise;
    });
    return sent;
  }

  /** Tracks a promise's settlement without awaiting it. */
  function track(promise: Promise<unknown>): { done: boolean } {
    const status = { done: false };
    void promise.then(() => {
      status.done = true;
      return undefined;
    });
    return status;
  }

  const note = (description: string): ChangeRequest => ({
    id: 'a',
    kind: 'note',
    patch: { description },
  });

  // Guarantee: write pending before send
  it('writes the merged record of the running and waiting requests before the waiting one is sent', async () => {
    const { store, client, service } = setup();
    const sent = gated(store, client);
    const one = service.apply(disable('a'));
    await ticks(3);
    const two = service.apply(note('n'));
    await ticks(3);

    expect(sent).toHaveLength(1);
    expect((await recordsOf(store)).a).toEqual({
      kind: 'note',
      patch: { state: 'disabled', description: 'n' },
      status: 'pending',
      at: NOW,
    });
    sent[0]?.gate.resolve('updated');
    await ticks(3);
    expect(sent.map((item) => item.record)).toEqual([
      { kind: 'disable', patch: { state: 'disabled' }, status: 'pending', at: NOW },
      { kind: 'note', patch: { description: 'n' }, status: 'pending', at: NOW },
    ]);
    sent[1]?.gate.resolve('updated');
    await Promise.all([one, two]);
  });

  it('after the running request lands, the record holds only the waiting patch, still pending', async () => {
    const { store, sets, client, service } = setup();
    const sent = gated(store, client);
    const one = service.apply(disable('a'));
    await ticks(3);
    const two = service.apply(note('n'));
    sent[0]?.gate.resolve('updated');
    await one;

    expect(await recordsOf(store)).toEqual({
      a: { kind: 'note', patch: { description: 'n' }, status: 'pending', at: NOW },
    });
    expect((await aliasesOf(store))[0]?.state).toBe('disabled');
    // The settle wrote the landed row and the waiting record in one set.
    expect(Object.keys(sets.at(-1) ?? {}).toSorted()).toEqual([KEYS.aliases, KEYS.changes]);
    await ticks(3);
    sent[1]?.gate.resolve('updated');
    await two;
    expect(await recordsOf(store)).toEqual({});
  });

  it('after the running request fails with one waiting, the record holds the waiting patch, pending, and onFailure runs once', async () => {
    const { store, client, onFailure, service } = setup();
    const sent = gated(store, client);
    const one = service.apply(disable('a'));
    await ticks(3);
    const two = service.apply(note('n'));
    sent[0]?.gate.resolve('rejected');
    await one;

    expect(await recordsOf(store)).toEqual({
      a: { kind: 'note', patch: { description: 'n' }, status: 'pending', at: NOW },
    });
    expect(await aliasesOf(store)).toEqual([alias('a'), alias('b')]);
    expect(onFailure).toHaveBeenCalledTimes(1);
    await ticks(3);
    expect(sent.map((item) => item.patch)).toEqual([{ state: 'disabled' }, { description: 'n' }]);
    sent[1]?.gate.resolve('updated');
    await two;
    expect(await recordsOf(store)).toEqual({});
    expect(onFailure).toHaveBeenCalledTimes(1);
  });

  it('a request merged into the waiting one resolves when the waiting job settles', async () => {
    const { store, client, service } = setup();
    const sent = gated(store, client);
    const one = track(service.apply(disable('a')));
    await ticks(3);
    const two = track(service.apply(note('n')));
    const three = track(service.apply({ id: 'a', kind: 'enable', patch: { state: 'enabled' } }));
    sent[0]?.gate.resolve('updated');
    await ticks(5);

    expect(one.done).toBe(true);
    expect([two.done, three.done]).toEqual([false, false]);
    expect(sent).toHaveLength(2);
    sent[1]?.gate.resolve('updated');
    await ticks(5);
    expect([two.done, three.done]).toEqual([true, true]);
  });

  it('drops the waiting request and its record when the alias left the cache while the running one was in flight', async () => {
    const { store, client, onFailure, service } = setup();
    const sent = gated(store, client);
    const one = service.apply(disable('a'));
    await ticks(3);
    const two = service.apply(note('n'));
    await store.set({ [KEYS.aliases]: [alias('b')] });
    sent[0]?.gate.resolve('updated');
    await Promise.all([one, two]);

    expect(sent).toHaveLength(1);
    expect(await recordsOf(store)).toEqual({});
    expect((await aliasesOf(store)).map((row) => row.id)).toEqual(['b']);
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('never merges into or cancels the running job', async () => {
    const { store, client, service } = setup();
    const sent = gated(store, client);
    const first = service.apply(disable('a'));
    const one = track(first);
    await ticks(3);
    const two = service.apply(note('n'));
    await ticks(3);

    expect(sent.map((item) => item.patch)).toEqual([{ state: 'disabled' }]);
    expect(one.done).toBe(false);
    sent[0]?.gate.resolve('updated');
    await ticks(5);
    expect(one.done).toBe(true);
    expect(sent.map((item) => item.patch)).toEqual([{ state: 'disabled' }, { description: 'n' }]);
    sent[1]?.gate.resolve('updated');
    await Promise.all([first, two]);
  });

  it('lets a new request wait again after the waiting job has started', async () => {
    const { store, client, service } = setup();
    const sent = gated(store, client);
    const one = service.apply(disable('a'));
    await ticks(3);
    const two = service.apply(note('first'));
    sent[0]?.gate.resolve('updated');
    await ticks(5);
    expect(sent).toHaveLength(2);

    const last = service.apply(note('second'));
    const three = track(last);
    await ticks(5);
    expect(sent).toHaveLength(2);
    sent[1]?.gate.resolve('updated');
    await ticks(5);
    expect(sent.map((item) => item.patch)).toEqual([
      { state: 'disabled' },
      { description: 'first' },
      { description: 'second' },
    ]);
    expect(three.done).toBe(false);
    sent[2]?.gate.resolve('updated');
    await ticks(5);
    expect(three.done).toBe(true);
    await Promise.all([one, two, last]);
  });

  it('never lets a request arriving right after a job ends overlap the next job', async () => {
    const { store, client, service } = setup();
    const sent = gated(store, client);
    const one = service.apply(disable('a'));
    await ticks(3);
    const two = service.apply(note('first'));
    const three = one.then(() => service.apply(note('second')));
    sent[0]?.gate.resolve('updated');
    await ticks(5);
    // The second request is running, so the third waits instead of running beside it.
    expect(sent.map((item) => item.patch)).toEqual([
      { state: 'disabled' },
      { description: 'first' },
    ]);
    sent[1]?.gate.resolve('updated');
    await ticks(5);
    expect(sent.map((item) => item.patch)).toEqual([
      { state: 'disabled' },
      { description: 'first' },
      { description: 'second' },
    ]);
    sent[2]?.gate.resolve('updated');
    await Promise.all([one, two, three]);
  });

  // Guarantee: lock ordering
  it('a request that waited across saveToken is sent with the new token, and its record is settled', async () => {
    const NEW_TOKEN = 'fmu1-new-account';
    const { store, client, onFailure, service } = setup(
      seed({ [KEYS.aliases]: [alias('a', { description: 'old' })] }),
    );
    const sent = gated(store, client);
    const one = service.apply(disable('a'));
    await ticks(3);
    // saveToken stores the new token and drops the old account's records.
    await store.set({ [KEYS.token]: NEW_TOKEN });
    await store.remove([KEYS.changes]);
    const two = service.apply(note('n'));
    await ticks(3);
    // Nothing of the old account's running request carries over into the new record.
    expect(await recordsOf(store)).toEqual({
      a: { kind: 'note', patch: { description: 'n' }, status: 'pending', at: NOW },
    });

    sent[0]?.gate.resolve('updated');
    await one;
    await ticks(3);
    expect(client.updateMaskedEmail.mock.calls.map((call) => [call[1], call[3]])).toEqual([
      [TOKEN, { state: 'disabled' }],
      [NEW_TOKEN, { description: 'n' }],
    ]);
    expect(sent[1]?.record).toEqual({
      kind: 'note',
      patch: { description: 'n' },
      status: 'pending',
      at: NOW,
    });
    // The old account's outcome is not written into the cache.
    expect((await aliasesOf(store))[0]?.state).toBe('enabled');

    sent[1]?.gate.resolve('updated');
    await two;
    expect(await recordsOf(store)).toEqual({});
    expect((await aliasesOf(store))[0]?.description).toBe('n');
    expect(onFailure).not.toHaveBeenCalled();
  });

  // Guarantee: lock ordering
  it("two requests made after a token change are merged and both reach the new token's send", async () => {
    const NEW_TOKEN = 'fmu1-new-account';
    const { store, client, service } = setup();
    const sent = gated(store, client);
    const one = service.apply(disable('a'));
    await ticks(3);
    await store.set({ [KEYS.token]: NEW_TOKEN });
    await store.remove([KEYS.changes]);
    const two = service.apply({ id: 'a', kind: 'delete', patch: { state: 'deleted' } });
    const three = service.apply(note('n'));
    await ticks(3);
    expect(await recordsOf(store)).toEqual({
      a: {
        kind: 'note',
        patch: { state: 'deleted', description: 'n' },
        status: 'pending',
        at: NOW,
      },
    });

    sent[0]?.gate.resolve('updated');
    await one;
    await ticks(3);
    expect(client.updateMaskedEmail.mock.calls.map((call) => [call[1], call[3]])).toEqual([
      [TOKEN, { state: 'disabled' }],
      [NEW_TOKEN, { state: 'deleted', description: 'n' }],
    ]);
    sent[1]?.gate.resolve('updated');
    await Promise.all([two, three]);
    expect(await recordsOf(store)).toEqual({});
    const [row] = await aliasesOf(store);
    expect([row?.state, row?.description]).toEqual(['deleted', 'n']);
  });

  // Guarantee: lock ordering
  it('a request that waited from before a token change is sent alone with the new token', async () => {
    const NEW_TOKEN = 'fmu1-new-account';
    const { store, client, service } = setup();
    const sent = gated(store, client);
    const one = service.apply(disable('a'));
    await ticks(3);
    const two = service.apply(note('n'));
    await ticks(3);
    await store.set({ [KEYS.token]: NEW_TOKEN });
    await store.remove([KEYS.changes]);

    sent[0]?.gate.resolve('updated');
    await one;
    await ticks(3);
    expect(client.updateMaskedEmail.mock.calls.map((call) => [call[1], call[3]])).toEqual([
      [TOKEN, { state: 'disabled' }],
      [NEW_TOKEN, { description: 'n' }],
    ]);
    expect(sent[1]?.record).toEqual({
      kind: 'note',
      patch: { description: 'n' },
      status: 'pending',
      at: NOW,
    });
    sent[1]?.gate.resolve('updated');
    await two;
    expect(await recordsOf(store)).toEqual({});
    const [row] = await aliasesOf(store);
    expect([row?.state, row?.description]).toEqual(['enabled', 'n']);
  });

  it('drops a waiting request and its pending record when the token was cleared', async () => {
    const { store, client, onFailure, service } = setup();
    const sent = gated(store, client);
    const one = service.apply(disable('a'));
    await ticks(3);
    const two = service.apply(note('n'));
    await ticks(3);
    await store.remove([KEYS.token]);
    sent[0]?.gate.resolve('rejected');
    await Promise.all([one, two]);

    expect(sent).toHaveLength(1);
    expect(await recordsOf(store)).toEqual({});
    expect(onFailure).not.toHaveBeenCalled();
  });
});

describe('dismiss', () => {
  const failed = { kind: 'disable', patch: { state: 'disabled' }, status: 'failed', at: 1 };
  const pending = { ...failed, status: 'pending' };

  it('removes failed records only, and leaves a pending one', async () => {
    const { store, service } = setup(
      seed({ [KEYS.changes]: { a: failed, b: pending, c: failed } }),
    );
    await service.dismiss(['a', 'b', 'zzz']);
    expect(await recordsOf(store)).toEqual({ b: pending, c: failed });
  });

  it('writes nothing when nothing is removed', async () => {
    const { sets, service } = setup(seed({ [KEYS.changes]: { b: pending } }));
    await service.dismiss(['b', 'zzz']);
    await service.dismiss([]);
    expect(sets).toEqual([]);
  });
});

describe('markSeen', () => {
  const failed = { kind: 'disable', patch: { state: 'disabled' }, status: 'failed', at: 1 };
  const pending = { ...failed, status: 'pending' };

  it('sets seen on a failed record and keeps its other fields', async () => {
    const { store, service } = setup(seed({ [KEYS.changes]: { a: failed, b: failed } }));
    await service.markSeen(['a']);
    expect(await recordsOf(store)).toEqual({ a: { ...failed, seen: true }, b: failed });
  });

  it('leaves a pending record and an unknown id untouched', async () => {
    const { store, sets, service } = setup(seed({ [KEYS.changes]: { a: failed, b: pending } }));
    await service.markSeen(['b', 'zzz']);
    expect(await recordsOf(store)).toEqual({ a: failed, b: pending });
    expect(sets).toEqual([]);
  });

  it('writes nothing when nothing changes', async () => {
    const seen = { ...failed, seen: true };
    const { sets, service } = setup(seed({ [KEYS.changes]: { a: seen } }));
    await service.markSeen(['a']);
    await service.markSeen([]);
    expect(sets).toEqual([]);
  });

  it('writes one set for several ids', async () => {
    const { store, sets, service } = setup(seed({ [KEYS.changes]: { a: failed, b: failed } }));
    await service.markSeen(['a', 'b']);
    expect(sets).toHaveLength(1);
    expect(await recordsOf(store)).toEqual({
      a: { ...failed, seen: true },
      b: { ...failed, seen: true },
    });
  });

  it('a later apply for the same alias writes a fresh record without seen', async () => {
    const { store, client, service } = setup(
      seed({ [KEYS.changes]: { a: { ...failed, seen: true } } }),
    );
    client.updateMaskedEmail.mockResolvedValue('rejected');
    await service.apply(disable('a'));
    expect(await recordsOf(store)).toEqual({ a: { ...failed, at: NOW } });
    expect((await recordsOf(store))['a']).not.toHaveProperty('seen');
  });

  it('resolves when the store rejects', async () => {
    const store = createMemoryStore(seed({ [KEYS.changes]: { a: failed } }));
    const broken: KeyValueStore = {
      ...store,
      get: () => Promise.reject(new Error('storage gone')),
      set: () => Promise.reject(new Error('storage gone')),
    };
    const service = createChangeService({
      store: broken,
      client: changeClient(),
      now: () => NOW,
      lock: createLock(),
    });
    await expect(service.markSeen(['a'])).resolves.toBeUndefined();
  });
});

describe('hasPending', () => {
  const record = (status: string) => ({ kind: 'disable', patch: {}, status, at: 1 });
  it('is true when any record is pending', async () => {
    const { service } = setup(
      seed({ [KEYS.changes]: { a: record('failed'), b: record('pending') } }),
    );
    await expect(service.hasPending()).resolves.toBe(true);
  });
  it('is false with only failed records or none', async () => {
    await expect(
      setup(seed({ [KEYS.changes]: { a: record('failed') } })).service.hasPending(),
    ).resolves.toBe(false);
    await expect(setup().service.hasPending()).resolves.toBe(false);
  });
});

describe('reconcile', () => {
  const failed = { kind: 'disable', patch: { state: 'disabled' }, status: 'failed', at: 3 };
  const pending = { ...failed, status: 'pending' };

  it('removes a failed record that landed', async () => {
    const { store, service } = setup(
      seed({
        [KEYS.aliases]: [alias('a', { state: 'disabled' }), alias('b')],
        [KEYS.changes]: { a: failed, b: failed },
      }),
    );
    await service.reconcile({ deadPage: false });
    expect(await recordsOf(store)).toEqual({ b: failed });
  });

  it('leaves a live job pending record alone', async () => {
    const { sets, service } = setup(seed({ [KEYS.changes]: { a: pending } }));
    await service.reconcile({ deadPage: false });
    expect(sets).toEqual([]);
  });

  it('fails a dead page pending record that did not land, and drops one that did', async () => {
    const { store, service } = setup(
      seed({
        [KEYS.aliases]: [alias('a', { state: 'disabled' }), alias('b')],
        [KEYS.changes]: { a: pending, b: pending },
      }),
    );
    await service.reconcile({ deadPage: true });
    expect(await recordsOf(store)).toEqual({ b: { ...failed, at: 3 } });
  });

  it('writes nothing when there are no records or no cache', async () => {
    const none = setup();
    await none.service.reconcile({ deadPage: true });
    expect(none.sets).toEqual([]);
    const noCache = setup({ [KEYS.token]: TOKEN, [KEYS.changes]: { a: failed } });
    await noCache.service.reconcile({ deadPage: true });
    expect(noCache.sets).toEqual([]);
  });
});

describe('the service never throws', () => {
  /**
   * The service is built on the failing store itself, so every call goes through it. The
   * seed holds a failed and a pending record, so `dismiss` and `reconcile` have work to do
   * and `hasPending` has something to read. `failFrom` is the 1-based number of the first
   * call of that method that rejects.
   */
  function failingService(method: 'get' | 'set', failFrom: number) {
    const inner = createMemoryStore(
      seed({
        [KEYS.changes]: {
          a: { kind: 'disable', patch: { state: 'disabled' }, status: 'failed', at: 1 },
          b: { kind: 'disable', patch: { state: 'disabled' }, status: 'pending', at: 1 },
        },
      }),
    );
    let calls = 0;
    const reject = (): boolean => {
      calls += 1;
      return calls >= failFrom;
    };
    const store: KeyValueStore = {
      ...inner,
      get<T>(key: string): Promise<T | undefined> {
        return method === 'get' && reject()
          ? Promise.reject(new Error('storage gone'))
          : inner.get<T>(key);
      },
      set(values) {
        return method === 'set' && reject()
          ? Promise.reject(new Error('storage gone'))
          : inner.set(values);
      },
    };
    const client = changeClient();
    const service = createChangeService({ store, client, now: () => NOW, lock: createLock() });
    return { service, client, calls: () => calls };
  }

  // [failing method, what hasPending reads, storage calls of that method the four calls make]
  it.each([
    ['get', false, 4],
    ['set', true, 3],
  ] as const)(
    'apply, dismiss, reconcile and hasPending resolve when every %s rejects',
    async (method, pendingSeen, minCalls) => {
      const { service, client, calls } = failingService(method, 1);
      await expect(service.apply(disable('a'))).resolves.toBeUndefined();
      await expect(service.dismiss(['a'])).resolves.toBeUndefined();
      await expect(service.reconcile({ deadPage: true })).resolves.toBeUndefined();
      await expect(service.hasPending()).resolves.toBe(pendingSeen);
      // The failing method really was reached, and the job stopped before any request.
      expect(calls()).toBeGreaterThanOrEqual(minCalls);
      expect(client.updateMaskedEmail).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['apply', (service: ChangeService) => service.apply(disable('a'))],
    ['dismiss', (service: ChangeService) => service.dismiss(['a'])],
    ['reconcile', (service: ChangeService) => service.reconcile({ deadPage: true })],
  ])('%s resolves wherever the storage starts to fail', async (_name, call) => {
    // A request makes at most about ten storage calls; start failing at each one in turn.
    const starts = ['get', 'set'].flatMap((method) =>
      Array.from({ length: 10 }, (_item, index) => [method, index + 1] as const),
    );
    const outcomes = starts.map(([method, failFrom]) =>
      call(failingService(method === 'get' ? 'get' : 'set', failFrom).service),
    );
    await expect(Promise.all(outcomes)).resolves.toEqual(outcomes.map(() => undefined));
  });

  it('when the store rejects only the settle write', async () => {
    const { store, service, onFailure } = setup();
    const realSet = store.set.bind(store);
    let writes = 0;
    vi.spyOn(store, 'set').mockImplementation((values) => {
      writes += 1;
      return writes === 1 ? realSet(values) : Promise.reject(new Error('quota'));
    });
    await expect(service.apply(disable('a'))).resolves.toBeUndefined();
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('when the lock callback is the only thing that throws', async () => {
    const store = createMemoryStore(seed());
    const lock: Lock = { run: () => Promise.reject(new Error('lock broke')) };
    const service = createChangeService({ store, client: changeClient(), now: () => NOW, lock });
    await expect(service.apply(disable('a'))).resolves.toBeUndefined();
    await expect(service.dismiss(['a'])).resolves.toBeUndefined();
    await expect(service.markSeen(['a'])).resolves.toBeUndefined();
    await expect(service.reconcile({ deadPage: false })).resolves.toBeUndefined();
  });
});

/** A lock that guards nothing, to show the interleaving test can lose an update. */
const NO_LOCK: Lock = { run: (fn) => fn() };

describe('a settle interleaved with a sync (R115, O37)', () => {
  const server = ['a', 'b', 'srv'].map((id) => alias(id));

  /**
   * A sync of the real connection service and a change of alias `a`. The change starts
   * `startAfter` event-loop turns after the sync; both requests take `latency` turns, and
   * the server applies the change in the middle of the update request. The fetch reads
   * the server when it is made, as a real one does.
   */
  async function run(lock: Lock, startAfter: number, fetchLatency: number, latency = fetchLatency) {
    const rows = structuredClone(server);
    const memory = createMemoryStore({
      [KEYS.token]: TOKEN,
      [KEYS.session]: SESSION,
      [KEYS.aliases]: [alias('a'), alias('b')],
      [KEYS.connection]: connected(),
    });
    const store = yieldingStore(memory);
    const client = changeClient();
    client.getMaskedEmails.mockImplementation(async () => {
      const snapshot = structuredClone(rows);
      await ticks(fetchLatency);
      return snapshot;
    });
    client.updateMaskedEmail.mockImplementation(async (_session, _token, id, patch) => {
      await ticks(latency);
      for (const row of rows) if (row.id === id) Object.assign(row, patch);
      await ticks(latency);
      return 'updated';
    });
    const connection = createConnectionService({ store, client, now: () => NOW, lock });
    const changes = createChangeService({ store, client, now: () => NOW, lock });

    const sync = connection.sync();
    await ticks(startAfter);
    const change = changes.apply(disable('a'));
    await Promise.all([sync, change]);

    const aliases = await aliasesOf(memory);
    return {
      lost:
        !aliases.some((row) => row.id === 'a' && row.state === 'disabled') ||
        !aliases.some((row) => row.id === 'srv') ||
        JSON.stringify(await memory.get(KEYS.changes)) !== '{}',
      ids: aliases.map((row) => row.id).toSorted(),
    };
  }

  const cases = Array.from({ length: 40 }, (_start, startAfter) =>
    Array.from({ length: 7 }, (_fetch, fetchLatency) =>
      Array.from(
        { length: 4 },
        (_, updateLatency) => [startAfter, fetchLatency, updateLatency] as const,
      ),
    ).flat(),
  ).flat();

  // Guarantee: lock ordering
  it('loses neither the sync nor the settle at any interleaving', async () => {
    const results = await Promise.all(
      cases.map(async ([startAfter, fetchLatency, updateLatency]) => ({
        label: `change starts after ${startAfter}, fetch ${fetchLatency}, update ${updateLatency}`,
        result: await run(createLock(), startAfter, fetchLatency, updateLatency),
      })),
    );
    for (const { label, result } of results) {
      expect({ label, ...result }).toEqual({ label, lost: false, ids: ['a', 'b', 'srv'] });
    }
  });

  it('would lose one of them at some interleaving without the lock', async () => {
    const results = await Promise.all(cases.map(([s, f, u]) => run(NO_LOCK, s, f, u)));
    expect(results.some((result) => result.lost)).toBe(true);
  });
});

describe('lock use', () => {
  // Guarantee: lock ordering
  it('does not hold the lock during the request', async () => {
    const client = changeClient();
    const lock = createLock();
    const store = createMemoryStore(seed());
    const held = deferred<'updated'>();
    client.updateMaskedEmail.mockReturnValueOnce(held.promise);
    const locked = createChangeService({ store, client, now: () => NOW, lock });
    const done = locked.apply(disable('a'));
    await ticks(3);
    await expect(lock.run(() => Promise.resolve('free'))).resolves.toBe('free');
    held.resolve('updated');
    await done;
  });
});

describe('a settle interleaved with clearToken and saveToken (R115)', () => {
  const NEW_TOKEN = 'fmu1-new-account';
  const NEW_ALIASES = [alias('n1'), alias('n2')];

  /**
   * A change of alias `a` (it succeeds or fails at the server) and, `afterTurns` event-loop
   * turns later, a call of the real connection service, on one store whose every access yields.
   */
  async function run(
    lock: Lock,
    afterTurns: number,
    outcome: 'updated' | 'rejected',
    call: (service: ReturnType<typeof createConnectionService>) => Promise<void>,
  ) {
    const memory = createMemoryStore({
      [KEYS.token]: TOKEN,
      [KEYS.session]: SESSION,
      [KEYS.aliases]: [alias('a'), alias('b')],
      [KEYS.connection]: connected(),
    });
    const store = yieldingStore(memory);
    const client = changeClient();
    client.updateMaskedEmail.mockResolvedValue(outcome === 'updated' ? 'updated' : 'rejected');
    client.getSession.mockResolvedValue(SESSION);
    client.getMaskedEmails.mockResolvedValue(NEW_ALIASES);
    const changes = createChangeService({ store, client, now: () => NOW, lock });
    const connection = createConnectionService({ store, client, now: () => NOW, lock });

    const change = changes.apply({
      id: 'a',
      kind: 'note',
      patch: { description: 'typed just before' },
    });
    await ticks(afterTurns);
    await Promise.all([change, call(connection)]);
    return memory;
  }

  const cases = Array.from({ length: 40 }, (_, afterTurns) => afterTurns);

  // Guarantee: lock ordering
  it('leaves nothing of the old account after clearToken, at any interleaving', async () => {
    const results = await Promise.all(
      cases.flatMap((afterTurns) =>
        (['updated', 'rejected'] as const).map(async (outcome) => {
          const memory = await run(createLock(), afterTurns, outcome, (service) =>
            service.clearToken(),
          );
          return { label: `${afterTurns} ${outcome}`, left: Object.keys(memory.dump()).toSorted() };
        }),
      ),
    );
    for (const { label, left } of results) {
      expect({ label, left }).toEqual({ label, left: [KEYS.connection] });
    }
  });

  // Guarantee: lock ordering
  it('keeps the new account’s aliases after saveToken, at any interleaving', async () => {
    const results = await Promise.all(
      cases.flatMap((afterTurns) =>
        (['updated', 'rejected'] as const).map(async (outcome) => {
          const memory = await run(createLock(), afterTurns, outcome, (service) =>
            service.saveToken(NEW_TOKEN),
          );
          return {
            label: `${afterTurns} ${outcome}`,
            aliases: await memory.get(KEYS.aliases),
            changes: await memory.get(KEYS.changes),
            token: await memory.get(KEYS.token),
          };
        }),
      ),
    );
    for (const { label, ...seen } of results) {
      expect({ label, ...seen }).toEqual({
        label,
        aliases: NEW_ALIASES,
        changes: undefined,
        token: NEW_TOKEN,
      });
    }
  });
});
