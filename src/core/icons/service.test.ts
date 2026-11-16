import { describe, expect, it, vi } from 'vitest';
import { KEYS, type ConnectionState } from '../connection/state';
import { createLock } from '../lock';
import type { KeyValueStore } from '../platform';
import { createMemoryStore } from '../testing/memoryStore';
import { ticks } from '../testing/yieldingStore';
import { createIconService, type Rasterise } from './service';
import { MAX_ICON_CHARS, PNG_PREFIX, type SiteIcons } from './types';

const ACCOUNT = 'me@example.com';
const SOURCE = 'data:image/png;base64,SOURCE';
const PNG = `${PNG_PREFIX}AAAA`;
const OTHER_PNG = `${PNG_PREFIX}BBBB`;

const connected = (account: string | null = ACCOUNT): ConnectionState => ({
  status: 'connected',
  account,
  lastSyncedAt: 500,
  syncingSince: null,
  errorDetail: null,
});

function setup(initial: Record<string, unknown> = { [KEYS.connection]: connected() }) {
  const memory = createMemoryStore(initial);
  const set = vi.spyOn(memory, 'set');
  const lock = createLock();
  const rasterise = vi.fn<Rasterise>(() => Promise.resolve(PNG));
  const service = createIconService({ store: memory, lock, rasterise });
  return { memory, set, lock, rasterise, service };
}

describe('createIconService.save', () => {
  it('saves the rasterised PNG under the key for the connected account', async () => {
    const { memory, rasterise, service } = setup();
    await service.save('example.com', SOURCE);
    expect(rasterise).toHaveBeenCalledWith(SOURCE);
    expect(await memory.get(KEYS.icons)).toEqual({
      account: ACCOUNT,
      sites: { 'example.com': PNG },
    } satisfies SiteIcons);
  });

  it('adds a site to the map of the same account', async () => {
    const { memory, service } = setup({
      [KEYS.connection]: connected(),
      [KEYS.icons]: { account: ACCOUNT, sites: { 'a.com': OTHER_PNG } },
    });
    await service.save('example.com', SOURCE);
    expect(await memory.get(KEYS.icons)).toEqual({
      account: ACCOUNT,
      sites: { 'a.com': OTHER_PNG, 'example.com': PNG },
    });
  });

  it.each([
    ['no connection', {}],
    ['no account', { [KEYS.connection]: connected(null) }],
    ['an empty account', { [KEYS.connection]: connected('') }],
  ])('writes nothing when no account is connected (%s)', async (_name, initial) => {
    const { memory, set, service } = setup(initial);
    await service.save('example.com', SOURCE);
    expect(set).not.toHaveBeenCalled();
    expect(await memory.get(KEYS.icons)).toBeUndefined();
  });

  it.each([
    ['another account', { account: 'other@example.com', sites: { 'a.com': OTHER_PNG } }],
    ['an empty account', { account: '', sites: { 'a.com': OTHER_PNG } }],
    ['a malformed value', 'junk'],
    ['a value without sites', { account: ACCOUNT }],
    ['a value with an array for sites', { account: ACCOUNT, sites: [OTHER_PNG] }],
  ])('replaces the map when the stored icons are %s', async (_name, stored) => {
    const { memory, service } = setup({
      [KEYS.connection]: connected(),
      [KEYS.icons]: stored,
    });
    await service.save('example.com', SOURCE);
    expect(await memory.get(KEYS.icons)).toEqual({
      account: ACCOUNT,
      sites: { 'example.com': PNG },
    });
  });

  it('writes nothing when the same PNG is already stored', async () => {
    const { set, service } = setup({
      [KEYS.connection]: connected(),
      [KEYS.icons]: { account: ACCOUNT, sites: { 'example.com': PNG } },
    });
    await service.save('example.com', SOURCE);
    expect(set).not.toHaveBeenCalled();
  });

  it('keeps the first icon seen: a different PNG for a stored site writes nothing (O53)', async () => {
    const { memory, set, service } = setup({
      [KEYS.connection]: connected(),
      [KEYS.icons]: { account: ACCOUNT, sites: { 'example.com': OTHER_PNG, 'a.com': OTHER_PNG } },
    });
    await service.save('example.com', SOURCE);
    expect(set).not.toHaveBeenCalled();
    expect(await memory.get(KEYS.icons)).toEqual({
      account: ACCOUNT,
      sites: { 'example.com': OTHER_PNG, 'a.com': OTHER_PNG },
    });
  });

  it('replaces a stored entry that is not a usable PNG', async () => {
    const { memory, service } = setup({
      [KEYS.connection]: connected(),
      [KEYS.icons]: { account: ACCOUNT, sites: { 'example.com': 'junk', 'a.com': OTHER_PNG } },
    });
    await service.save('example.com', SOURCE);
    expect(await memory.get(KEYS.icons)).toEqual({
      account: ACCOUNT,
      sites: { 'example.com': PNG, 'a.com': OTHER_PNG },
    });
  });

  it('keeps the stored icon when rasterise returns null', async () => {
    const { memory, set, rasterise, service } = setup({
      [KEYS.connection]: connected(),
      [KEYS.icons]: { account: ACCOUNT, sites: { 'example.com': OTHER_PNG } },
    });
    rasterise.mockResolvedValue(null);
    await service.save('example.com', SOURCE);
    expect(set).not.toHaveBeenCalled();
    expect(await memory.get(KEYS.icons)).toEqual({
      account: ACCOUNT,
      sites: { 'example.com': OTHER_PNG },
    });
  });

  it.each([
    ['an SVG data URL', 'data:image/svg+xml;base64,AAAA'],
    ['an oversized PNG', `${PNG_PREFIX}${'A'.repeat(MAX_ICON_CHARS)}`],
    ['an empty string', ''],
  ])('drops a result that is not a stored PNG (%s)', async (_name, result) => {
    const { memory, rasterise, service } = setup();
    rasterise.mockResolvedValue(result);
    await service.save('example.com', SOURCE);
    expect(await memory.get(KEYS.icons)).toBeUndefined();
  });

  it.each([
    ['an upper-case key', 'Example.com', SOURCE],
    ['a key with a slash', 'example.com/x', SOURCE],
    ['an empty key', '', SOURCE],
    ['an https source', 'example.com', 'https://example.com/favicon.ico'],
    ['a text data source', 'example.com', 'data:text/html;base64,AAAA'],
    ['a non-string source', 'example.com', 42],
  ])('never calls rasterise for %s', async (_name, key, source) => {
    const { set, rasterise, service } = setup();
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the test sends a value the types forbid
    await service.save(key, source as string);
    expect(rasterise).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  });

  it('does not throw when rasterise rejects', async () => {
    const { set, rasterise, service } = setup();
    rasterise.mockRejectedValue(new Error('decode failed'));
    await expect(service.save('example.com', SOURCE)).resolves.toBeUndefined();
    expect(set).not.toHaveBeenCalled();
  });

  it('does not throw when the store rejects', async () => {
    const memory = createMemoryStore({ [KEYS.connection]: connected() });
    const failing: KeyValueStore = {
      ...memory,
      set: () => Promise.reject(new Error('quota')),
    };
    const service = createIconService({
      store: failing,
      lock: createLock(),
      rasterise: () => Promise.resolve(PNG),
    });
    await expect(service.save('example.com', SOURCE)).resolves.toBeUndefined();
  });

  it('holds the lock only for the read and write', async () => {
    const { lock, rasterise, service } = setup();
    rasterise.mockReturnValue(new Promise<string | null>(() => undefined));
    void service.save('example.com', SOURCE);
    await ticks(5);
    await expect(lock.run(() => Promise.resolve('free'))).resolves.toBe('free');
  });

  it('writes under the lock, after a holder that started earlier', async () => {
    const { memory, lock, service } = setup();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const blocker = lock.run(() => gate);
    const saving = service.save('example.com', SOURCE);
    await ticks(5);
    expect(await memory.get(KEYS.icons)).toBeUndefined();
    release();
    await blocker;
    await saving;
    expect(await memory.get(KEYS.icons)).toEqual({
      account: ACCOUNT,
      sites: { 'example.com': PNG },
    });
  });
});
