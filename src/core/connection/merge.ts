import type { MaskedEmail } from '../types';

function sameRow(a: MaskedEmail, b: MaskedEmail): boolean {
  return (
    a.id === b.id &&
    a.email === b.email &&
    a.state === b.state &&
    a.forDomain === b.forDomain &&
    a.description === b.description &&
    a.lastMessageAt === b.lastMessageAt &&
    a.createdAt === b.createdAt &&
    a.createdBy === b.createdBy &&
    a.url === b.url
  );
}

/**
 * The list to cache when a sync finishes (R79, O37): the fetched list, then every alias
 * that entered the cache after the sync started (not in `cachedAtStart`, not in `fetched`).
 * An alias that was cached at the start but is absent from `fetched` is gone from the server.
 * For an alias in all three lists whose cached row changed since the start, the current
 * cached row replaces the fetched one: a change settled while the fetch ran, and the
 * fetch may predate it.
 */
export function mergeSyncResult(
  fetched: readonly MaskedEmail[],
  cachedAtStart: readonly MaskedEmail[],
  cachedNow: readonly MaskedEmail[],
): MaskedEmail[] {
  const startById = new Map(cachedAtStart.map((item) => [item.id, item]));
  const nowById = new Map(cachedNow.map((item) => [item.id, item]));
  const known = new Set<string>([...cachedAtStart, ...fetched].map((item) => item.id));
  const kept = fetched.map((row) => {
    const start = startById.get(row.id);
    const current = nowById.get(row.id);
    return start !== undefined && current !== undefined && !sameRow(start, current) ? current : row;
  });
  return [...kept, ...cachedNow.filter((item) => !known.has(item.id))];
}
