import { useEffect, useRef, useState } from 'react';
import { usePlatform } from '../platform';

/**
 * Reads a storage key once on mount, then follows storage changes.
 * A removed key goes back to `fallback`. `loaded` turns true after the first read settles.
 */
export function useStored<T>(key: string, fallback: T): { value: T; loaded: boolean } {
  const { storage } = usePlatform();
  const fallbackRef = useRef(fallback);
  fallbackRef.current = fallback;
  const [state, setState] = useState<{ value: T; loaded: boolean }>({ value: fallback, loaded: false });

  useEffect(() => {
    let active = true;
    let changedBeforeRead = false;

    // Subscribe first so a change that lands during the initial read is not lost.
    const unsubscribe = storage.subscribe((changes) => {
      if (!active || !(key in changes)) return;
      changedBeforeRead = true;
      const next = changes[key];
      setState({ value: next === undefined ? fallbackRef.current : (next as T), loaded: true });
    });

    storage.get<T>(key).then(
      (stored) => {
        if (!active || changedBeforeRead) return;
        setState({ value: stored === undefined ? fallbackRef.current : stored, loaded: true });
      },
      () => {
        if (!active || changedBeforeRead) return;
        setState({ value: fallbackRef.current, loaded: true });
      },
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [storage, key]);

  return state;
}
