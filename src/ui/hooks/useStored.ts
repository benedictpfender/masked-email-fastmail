import { useEffect, useEffectEvent, useState } from 'react';
import { usePlatform } from '../platform';

/**
 * Reads a storage key once on mount, then follows storage changes.
 * A removed key goes back to `fallback`. `loaded` turns true after the first read settles.
 */
export function useStored<T>(key: string, fallback: T): { value: T; loaded: boolean } {
  const { storage } = usePlatform();
  // Reads the latest `fallback` from inside the effect without making it a dependency.
  const currentFallback = useEffectEvent(() => fallback);
  const [state, setState] = useState<{ value: T; loaded: boolean }>({
    value: fallback,
    loaded: false,
  });

  useEffect(() => {
    let active = true;
    let changedBeforeRead = false;

    // Subscribe first so a change that lands during the initial read is not lost.
    const unsubscribe = storage.subscribe((changes) => {
      if (!active || !(key in changes)) return;
      changedBeforeRead = true;
      const next = changes[key];
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- storage boundary: the key's owner defines T
      setState({ value: next === undefined ? currentFallback() : (next as T), loaded: true });
    });

    void (async () => {
      let value: T;
      try {
        const stored = await storage.get<T>(key);
        value = stored === undefined ? currentFallback() : stored;
      } catch {
        value = currentFallback();
      }
      if (active && !changedBeforeRead) setState({ value, loaded: true });
    })();

    return () => {
      active = false;
      unsubscribe();
    };
  }, [storage, key]);

  return state;
}
