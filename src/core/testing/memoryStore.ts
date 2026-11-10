import type { KeyValueStore } from '../platform';

/** In-memory KeyValueStore for tests. Values are cloned on the way in and out, so callers cannot mutate state by reference. */
export function createMemoryStore(
  initial: Record<string, unknown> = {},
): KeyValueStore & { dump(): Record<string, unknown> } {
  const data = new Map<string, unknown>(Object.entries(initial).map(([key, value]) => [key, structuredClone(value)]));
  const listeners = new Set<(changes: Record<string, unknown>) => void>();

  function notify(changes: Record<string, unknown>): void {
    if (Object.keys(changes).length === 0) return;
    for (const listener of [...listeners]) listener(structuredClone(changes));
  }

  return {
    get<T>(key: string): Promise<T | undefined> {
      return Promise.resolve(data.has(key) ? (structuredClone(data.get(key)) as T) : undefined);
    },
    set(values) {
      const changes: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(values)) {
        data.set(key, structuredClone(value));
        changes[key] = value;
      }
      notify(changes);
      return Promise.resolve();
    },
    remove(keys) {
      const changes: Record<string, unknown> = {};
      for (const key of keys) {
        if (data.delete(key)) changes[key] = undefined;
      }
      notify(changes);
      return Promise.resolve();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dump() {
      return Object.fromEntries([...data].map(([key, value]) => [key, structuredClone(value)]));
    },
  };
}
