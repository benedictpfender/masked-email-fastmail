import { afterEach, describe, expect, it, vi } from 'vitest';
import { KEYS } from '../../core/connection/state';
import { createExtensionStore } from './storage';

type Changes = Record<string, { oldValue?: unknown; newValue?: unknown }>;
type ChangeListener = (changes: Changes, area: string) => void;

/** A `browser.storage.local` over a map, with an `onChanged` the test can fire. */
function stubBrowser(initial: Record<string, unknown> = {}) {
  const data = new Map(Object.entries(initial));
  const listeners = new Set<ChangeListener>();
  const local = {
    get: vi.fn<(key: string) => Promise<Record<string, unknown>>>((key) =>
      Promise.resolve(data.has(key) ? { [key]: data.get(key) } : {}),
    ),
    set: vi.fn<(values: Record<string, unknown>) => Promise<void>>((values) => {
      for (const [key, value] of Object.entries(values)) data.set(key, value);
      return Promise.resolve();
    }),
    remove: vi.fn<(keys: string[]) => Promise<void>>(),
  };
  vi.stubGlobal('browser', {
    storage: {
      local,
      onChanged: {
        addListener: (listener: ChangeListener) => listeners.add(listener),
        removeListener: (listener: ChangeListener) => listeners.delete(listener),
      },
    },
  });
  return {
    local,
    data,
    listeners,
    fire: (changes: Changes, area = 'local') => {
      for (const listener of listeners) listener(changes, area);
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('the popup store (hideSecrets)', () => {
  it('rejects a get of the token without reading storage', async () => {
    const { local } = stubBrowser({ [KEYS.token]: 'fmu1-secret' });
    const store = createExtensionStore({ hideSecrets: true });
    await expect(store.get(KEYS.token)).rejects.toThrow('background-only');
    expect(local.get).not.toHaveBeenCalled();
  });

  it('rejects a set of the token and writes nothing for a mixed set', async () => {
    const { local, data } = stubBrowser();
    const store = createExtensionStore({ hideSecrets: true });
    await expect(store.set({ [KEYS.token]: 'x' })).rejects.toThrow('background-only');
    await expect(store.set({ [KEYS.listSort]: 'name', [KEYS.token]: 'x' })).rejects.toThrow(
      'background-only',
    );
    expect(local.set).not.toHaveBeenCalled();
    expect(data.size).toBe(0);
  });

  it('reads and writes other keys', async () => {
    const { data } = stubBrowser({ [KEYS.listSort]: 'name' });
    const store = createExtensionStore({ hideSecrets: true });
    expect(await store.get(KEYS.listSort)).toBe('name');
    await store.set({ [KEYS.addressDomain]: 'example.com' });
    expect(data.get(KEYS.addressDomain)).toBe('example.com');
  });

  it('drops a token-only change from subscribe', () => {
    const { fire } = stubBrowser();
    const listener = vi.fn<(changes: Record<string, unknown>) => void>();
    createExtensionStore({ hideSecrets: true }).subscribe(listener);
    fire({ [KEYS.token]: { newValue: 'fmu1-secret' } });
    expect(listener).not.toHaveBeenCalled();
  });

  it('strips the token from a mixed change', () => {
    const { fire } = stubBrowser();
    const listener = vi.fn<(changes: Record<string, unknown>) => void>();
    createExtensionStore({ hideSecrets: true }).subscribe(listener);
    fire({ [KEYS.token]: { newValue: 'fmu1-secret' }, [KEYS.listSort]: { newValue: 'name' } });
    expect(listener).toHaveBeenCalledExactlyOnceWith({ [KEYS.listSort]: 'name' });
  });

  it('ignores changes from another area and stops after unsubscribe', () => {
    const { fire, listeners } = stubBrowser();
    const listener = vi.fn<(changes: Record<string, unknown>) => void>();
    const unsubscribe = createExtensionStore({ hideSecrets: true }).subscribe(listener);
    fire({ [KEYS.listSort]: { newValue: 'name' } }, 'sync');
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
    expect(listeners.size).toBe(0);
  });
});

describe('the background store (hideSecrets false)', () => {
  it('reads, writes and observes the token', async () => {
    const { data, fire } = stubBrowser({ [KEYS.token]: 'fmu1-secret' });
    const store = createExtensionStore({ hideSecrets: false });
    expect(await store.get(KEYS.token)).toBe('fmu1-secret');
    await store.set({ [KEYS.token]: 'fmu1-other' });
    expect(data.get(KEYS.token)).toBe('fmu1-other');
    const listener = vi.fn<(changes: Record<string, unknown>) => void>();
    store.subscribe(listener);
    fire({ [KEYS.token]: { newValue: 'fmu1-other' } });
    expect(listener).toHaveBeenCalledExactlyOnceWith({ [KEYS.token]: 'fmu1-other' });
  });
});
