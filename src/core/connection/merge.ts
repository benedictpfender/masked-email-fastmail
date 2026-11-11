import type { MaskedEmail } from '../types';

/**
 * The list to cache when a sync finishes (R79): the fetched list, then every alias
 * that entered the cache after the sync started (not in `cachedAtStart`, not in `fetched`).
 * An alias that was cached at the start but is absent from `fetched` is gone from the server.
 */
export function mergeSyncResult(
  fetched: readonly MaskedEmail[],
  cachedAtStart: readonly MaskedEmail[],
  cachedNow: readonly MaskedEmail[],
): MaskedEmail[] {
  const known = new Set<string>([...cachedAtStart, ...fetched].map((item) => item.id));
  return [...fetched, ...cachedNow.filter((item) => !known.has(item.id))];
}
