import { useCallback, useMemo } from 'react';
import { KEYS } from '../../core/connection/state';
import { DEFAULT_SORT, parseSortPrefs, type SortPrefs } from '../../core/list/sort';
import { usePlatform } from '../platform';
import { useStored } from './useStored';

/**
 * The persisted sort choice (R24). The stored value is untrusted and is parsed on every change.
 * `loaded` turns true after the first read, so the popup can wait instead of painting the default.
 */
export function useSortPrefs(): {
  prefs: SortPrefs;
  setPrefs: (next: SortPrefs) => void;
  loaded: boolean;
} {
  const { storage } = usePlatform();
  const { value: stored, loaded } = useStored<unknown>(KEYS.listSort, DEFAULT_SORT);
  // Memoised so the same stored value gives the same object and dependent memos do not rerun.
  const prefs = useMemo(() => parseSortPrefs(stored), [stored]);

  const setPrefs = useCallback(
    (next: SortPrefs) => {
      // The sort is a convenience: a failed write leaves the old choice, which is acceptable.
      void storage.set({ [KEYS.listSort]: next }).catch(() => undefined);
    },
    [storage],
  );

  return { prefs, setPrefs, loaded };
}
