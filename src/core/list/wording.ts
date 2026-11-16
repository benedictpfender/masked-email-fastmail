import { formatDateTime, relativeLong } from '../relativeTime';
import type { Filter } from './filter';
import type { SortKey, SortPrefs } from './sort';

export const SORT_LABEL: Record<SortKey, string> = {
  'last-mail': 'Last mail',
  created: 'Created',
  address: 'Address',
};

/** Direction words, in default order then reversed order. */
const DIRECTION_WORDS: Record<SortKey, readonly [string, string]> = {
  'last-mail': ['Newest first', 'Oldest first'],
  created: ['Newest first', 'Oldest first'],
  address: ['A–Z', 'Z–A'],
};

const CHIP_DIRECTION: Record<SortKey, readonly [string, string]> = {
  'last-mail': ['newest', 'oldest'],
  created: ['newest', 'oldest'],
  address: ['A–Z', 'Z–A'],
};

const TOOLTIP_NAME: Record<SortKey, string> = {
  'last-mail': 'last mail',
  created: 'date created',
  address: 'address',
};

function pick(words: readonly [string, string], prefs: SortPrefs): string {
  return prefs.reversed ? words[1] : words[0];
}

/** 'Newest first' | 'Oldest first' (last-mail, created) or 'A–Z' | 'Z–A' (address). */
export function directionLabel(prefs: SortPrefs): string {
  return pick(DIRECTION_WORDS[prefs.key], prefs);
}

/** 'Last mail · newest', 'Created · oldest', 'Address · A–Z', and so on (O19). */
export function sortChipText(prefs: SortPrefs): string {
  return `${SORT_LABEL[prefs.key]} · ${pick(CHIP_DIRECTION[prefs.key], prefs)}`;
}

/** 'Sorted by last mail, newest first. Click to change.' and so on (R43). */
export function sortChipTooltip(prefs: SortPrefs): string {
  const direction = directionLabel(prefs);
  const lowered = prefs.key === 'address' ? direction : direction.toLowerCase();
  return `Sorted by ${TOOLTIP_NAME[prefs.key]}, ${lowered}. Click to change.`;
}

export const FILTER_LABEL: Record<Filter, string> = {
  all: 'All',
  active: 'Active',
  disabled: 'Disabled',
  deleted: 'Deleted',
};

/** The `:` command list's descriptions, from the prototype (O22). */
export const COMMAND_DESCRIPTION: Record<Filter, string> = {
  active: 'Active aliases',
  disabled: 'Disabled aliases',
  deleted: 'Deleted aliases · mail bounces',
  all: 'Clear the filter',
};

function relative(then: Date, now: Date): string {
  const text = relativeLong(then, now);
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** The words after 'Last mail ' in a row's detail line ('yesterday', '3 hours ago'), or null for no mail. */
export function lastMailDetail(lastMail: Date | null, now: Date): string | null {
  return lastMail === null ? null : relative(lastMail, now);
}

/** A row's last-mail tooltip: 'No mail yet' or 'Last mail yesterday · 11 Mar 2025, 09:00'. */
export function lastMailText(lastMail: Date | null, now: Date): string {
  return lastMail === null
    ? 'No mail yet'
    : `Last mail ${relative(lastMail, now)} · ${formatDateTime(lastMail)}`;
}

/** A row's created line: 'Created 4 days ago'. */
export function createdText(created: Date, now: Date): string {
  return `Created ${relative(created, now)}`;
}
