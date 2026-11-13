import type { MaskedEmail } from '../types';
import { satisfies } from './display';
import type { ChangeRecords } from './types';

/**
 * Settles records against the cache (R106). A record for an alias that is not cached goes.
 * A `failed` record whose patch the cache holds goes. With `deadPage` (background start only)
 * a `pending` record belongs to a page that died: it goes if the cache holds its patch and
 * becomes `failed` otherwise, with `at` unchanged. Without it a `pending` record belongs to a
 * live job and is left alone. Returns the same object when nothing changes.
 */
export function reconcileRecords(
  records: ChangeRecords,
  aliases: readonly MaskedEmail[],
  options: { deadPage: boolean },
): ChangeRecords {
  const byId = new Map(aliases.map((alias) => [alias.id, alias]));
  const next: ChangeRecords = {};
  let changed = false;
  for (const [id, record] of Object.entries(records)) {
    const alias = byId.get(id);
    if (alias === undefined) {
      changed = true;
    } else if (record.status === 'failed') {
      if (satisfies(alias, record.patch)) changed = true;
      else next[id] = record;
    } else if (!options.deadPage) {
      next[id] = record;
    } else if (satisfies(alias, record.patch)) {
      changed = true;
    } else {
      next[id] = { ...record, status: 'failed' };
      changed = true;
    }
  }
  return changed ? next : records;
}
