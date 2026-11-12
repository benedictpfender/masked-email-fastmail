import type { KeyValueStore } from '../platform';

/** Resolves on the next turn of the event loop, after every pending microtask. */
export function tick(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

/** Waits `count` turns of the event loop. */
export function ticks(count: number): Promise<void> {
  return Array.from({ length: count }).reduce<Promise<void>>(
    (previous) => previous.then(tick),
    Promise.resolve(),
  );
}

/**
 * Wraps a store so that every get, set and remove first yields to the event loop.
 * Concurrent callers then interleave at every storage await, the way separate
 * background jobs do in a real browser, so a missing lock shows up as a lost update.
 */
export function yieldingStore<S extends KeyValueStore>(inner: S): S {
  return {
    ...inner,
    async get<T>(key: string): Promise<T | undefined> {
      await tick();
      return inner.get<T>(key);
    },
    async set(values: Record<string, unknown>): Promise<void> {
      await tick();
      return inner.set(values);
    },
    async remove(keys: string[]): Promise<void> {
      await tick();
      return inner.remove(keys);
    },
  };
}
