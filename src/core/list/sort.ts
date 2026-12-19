import type { MaskedEmail } from '../types';

export type SortKey = 'last-mail' | 'created' | 'address';
export interface SortPrefs {
  key: SortKey;
  reversed: boolean;
}
export const DEFAULT_SORT: SortPrefs = { key: 'last-mail', reversed: false };

const SORT_KEYS: readonly SortKey[] = ['last-mail', 'created', 'address'];

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** Epoch ms, or null for a missing or unparseable date. */
function toTime(value: string | null): number | null {
  if (value === null) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}

/** Newest first; an unparseable date counts as oldest. */
function byCreatedDesc(a: MaskedEmail, b: MaskedEmail): number {
  return (toTime(b.createdAt) ?? -Infinity) - (toTime(a.createdAt) ?? -Infinity) || 0;
}

function byAddress(a: MaskedEmail, b: MaskedEmail): number {
  return collator.compare(a.email, b.email);
}

/**
 * Comparator for Array.prototype.toSorted (R26). `reversed` flips only the primary key: the
 * tie-breaks, and the "never mailed sorts last" rule, hold in both directions.
 */
export function compareAliases(prefs: SortPrefs): (a: MaskedEmail, b: MaskedEmail) => number {
  const direction = prefs.reversed ? -1 : 1;
  switch (prefs.key) {
    case 'last-mail':
      return (a, b) => {
        const timeA = toTime(a.lastMessageAt);
        const timeB = toTime(b.lastMessageAt);
        if (timeA === null && timeB !== null) return 1;
        if (timeA !== null && timeB === null) return -1;
        if (timeA !== null && timeB !== null && timeA !== timeB) {
          return direction * (timeB - timeA);
        }
        return byCreatedDesc(a, b) || byAddress(a, b);
      };
    case 'created':
      return (a, b) => {
        const primary = byCreatedDesc(a, b);
        return primary !== 0 ? direction * primary : byAddress(a, b);
      };
    case 'address':
      return (a, b) => {
        const primary = byAddress(a, b);
        if (primary !== 0) return direction * primary;
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      };
  }
}

/** A stored value of unknown shape falls back to DEFAULT_SORT. */
export function parseSortPrefs(value: unknown): SortPrefs {
  if (typeof value !== 'object' || value === null) return DEFAULT_SORT;
  const key: unknown = 'key' in value ? value.key : undefined;
  const reversed: unknown = 'reversed' in value ? value.reversed : undefined;
  if (typeof reversed !== 'boolean') return DEFAULT_SORT;
  const known = SORT_KEYS.find((candidate) => candidate === key);
  return known === undefined ? DEFAULT_SORT : { key: known, reversed };
}

/** Choosing a sort resets the direction to its default (docs/features.md, Sort). */
export function chooseSort(key: SortKey): SortPrefs {
  return { key, reversed: false };
}

export function reverseSort(prefs: SortPrefs): SortPrefs {
  return { key: prefs.key, reversed: !prefs.reversed };
}
