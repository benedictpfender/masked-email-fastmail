import type { MaskedEmail } from '../types';

export type Filter = 'all' | 'active' | 'disabled' | 'deleted';
export const FILTERS: readonly Filter[] = ['all', 'active', 'disabled', 'deleted'];

/** all = enabled and disabled; active = enabled. Pending never matches (O4). */
export function matchesFilter(alias: MaskedEmail, filter: Filter): boolean {
  switch (filter) {
    case 'all':
      return alias.state === 'enabled' || alias.state === 'disabled';
    case 'active':
      return alias.state === 'enabled';
    case 'disabled':
      return alias.state === 'disabled';
    case 'deleted':
      return alias.state === 'deleted';
  }
}

export interface FilterCounts {
  all: number;
  active: number;
  disabled: number;
  deleted: number;
}

/** Counts over the whole cached list, pending excluded; all = active + disabled. */
export function countByFilter(aliases: readonly MaskedEmail[]): FilterCounts {
  const counts: FilterCounts = { all: 0, active: 0, disabled: 0, deleted: 0 };
  for (const alias of aliases) {
    if (alias.state === 'enabled') counts.active += 1;
    else if (alias.state === 'disabled') counts.disabled += 1;
    else if (alias.state === 'deleted') counts.deleted += 1;
  }
  counts.all = counts.active + counts.disabled;
  return counts;
}
