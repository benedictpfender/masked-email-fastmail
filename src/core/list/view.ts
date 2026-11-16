import { siteKey, tileLetter } from '../site';
import { tileColour } from '../tile';
import type { MaskedEmail } from '../types';
import { countByFilter, matchesFilter, type Filter, type FilterCounts } from './filter';
import { matchesQuery, normaliseQuery } from './search';
import { compareAliases, type SortPrefs } from './sort';

export interface ListViewInput {
  aliases: readonly MaskedEmail[];
  /** The current tab's origin, or null when the page has no site. */
  currentSite: string | null;
  filter: Filter;
  sort: SortPrefs;
  /** Raw search text (normalised inside). */
  query: string;
  justCreatedId: string | null;
  /**
   * Rows the user just acted on (R108). A held row stays in its natural group although it no
   * longer matches the filter or the search; it is left out of the group header counts.
   */
  heldIds?: ReadonlySet<string>;
}

export type GroupId = 'just-created' | 'site' | 'other' | 'results';

export interface ListGroup {
  id: GroupId;
  label: string;
  /** Site group only. */
  tile: { key: string; letter: string; colour: string } | null;
  /** '3 aliases', '1 alias', '0 aliases', '3 matches', '1 match'; '' for Just created. */
  countText: string;
  collapsible: boolean;
  showsSortChip: boolean;
  rows: MaskedEmail[];
  /** Set only when rows is empty. */
  emptyText: string | null;
}

export interface ListView {
  mode: 'groups' | 'results';
  groups: ListGroup[];
  counts: FilterCounts;
  /**
   * Held rows (R108) that match neither the filter nor, in results mode, the query: they still
   * show, and fade out (R125). In the groups view the pinned Just created row is never in it; in
   * results mode a held Just created row is an ordinary row and may be (R129).
   */
  leavingIds: ReadonlySet<string>;
  /** Search field placeholder (R29). */
  placeholder: string;
  /** Search field accessible name. */
  searchLabel: string;
}

/** The filter as an adjective in empty-state copy; '' for all. */
const FILTER_WORD: Record<Filter, string> = {
  all: '',
  active: 'active',
  disabled: 'disabled',
  deleted: 'deleted',
};

const SEARCH_LABEL: Record<Filter, string> = {
  all: 'Search aliases',
  active: 'Search active aliases',
  disabled: 'Search disabled aliases',
  deleted: 'Search deleted aliases',
};

function plural(count: number, one: string, many: string): string {
  return count === 1 ? `1 ${one}` : `${count} ${many}`;
}

function placeholderFor(filter: Filter, counts: FilterCounts): string {
  if (filter !== 'all') return 'Search';
  return counts.all === 0 ? 'Search aliases' : `Search ${plural(counts.all, 'alias', 'aliases')}`;
}

function emptyTextFor(rows: readonly MaskedEmail[], text: string): string | null {
  return rows.length === 0 ? text : null;
}

function buildResults(
  pool: readonly MaskedEmail[],
  input: ListViewInput,
  q: string,
  leavingIds: Set<string>,
): ListGroup {
  let matches = 0;
  const rows = pool
    .filter((alias) => {
      if (matchesFilter(alias, input.filter) && matchesQuery(alias, q)) {
        matches += 1;
        return true;
      }
      if (input.heldIds?.has(alias.id) !== true) return false;
      leavingIds.add(alias.id);
      return true;
    })
    .toSorted(compareAliases(input.sort));
  const quoted = `“${input.query.trim()}”`;
  const word = FILTER_WORD[input.filter];
  return {
    id: 'results',
    label: 'Results',
    tile: null,
    countText: plural(matches, 'match', 'matches'),
    collapsible: false,
    showsSortChip: true,
    rows,
    emptyText: emptyTextFor(
      rows,
      word === '' ? `No aliases match ${quoted}.` : `No ${word} aliases match ${quoted}.`,
    ),
  };
}

export function buildListView(input: ListViewInput): ListView {
  const { filter } = input;
  const counts = countByFilter(input.aliases);
  const leavingIds = new Set<string>();
  const base = {
    counts,
    leavingIds,
    placeholder: placeholderFor(filter, counts),
    searchLabel: SEARCH_LABEL[filter],
  };
  const pool = input.aliases.filter((alias) => alias.state !== 'pending');
  const q = normaliseQuery(input.query);

  if (q !== '') {
    return { mode: 'results', groups: [buildResults(pool, input, q, leavingIds)], ...base };
  }

  const compare = compareAliases(input.sort);
  const word = FILTER_WORD[filter];
  const groups: ListGroup[] = [];

  const justCreated =
    input.justCreatedId === null
      ? undefined
      : pool.find((alias) => alias.id === input.justCreatedId);
  if (justCreated !== undefined) {
    groups.push({
      id: 'just-created',
      label: 'Just created',
      tile: null,
      countText: '',
      collapsible: false,
      showsSortChip: false,
      rows: [justCreated],
      emptyText: null,
    });
  }

  // The site group exists only with a non-null key (and so a non-null colour).
  const currentKey = input.currentSite === null ? null : siteKey(input.currentSite);
  const currentColour = tileColour(currentKey);
  const site =
    input.currentSite !== null && currentKey !== null && currentColour !== null
      ? { key: currentKey, letter: tileLetter(input.currentSite), colour: currentColour }
      : null;

  // Each alias's site key is computed once per call, cached by forDomain.
  const keyCache = new Map<string, string | null>();
  const keyOf = (alias: MaskedEmail): string | null => {
    let key = keyCache.get(alias.forDomain);
    if (key === undefined) {
      key = siteKey(alias.forDomain);
      keyCache.set(alias.forDomain, key);
    }
    return key;
  };

  // Held rows that no longer match the filter stay in their group but are not counted (R108).
  const siteRows: MaskedEmail[] = [];
  const otherRows: MaskedEmail[] = [];
  let siteMatching = 0;
  let otherMatching = 0;
  for (const alias of pool) {
    if (alias === justCreated) continue;
    const matches = matchesFilter(alias, filter);
    if (!matches) {
      if (input.heldIds?.has(alias.id) !== true) continue;
      leavingIds.add(alias.id);
    }
    if (site !== null && keyOf(alias) === site.key) {
      siteRows.push(alias);
      if (matches) siteMatching += 1;
    } else {
      otherRows.push(alias);
      if (matches) otherMatching += 1;
    }
  }
  siteRows.sort(compare);
  otherRows.sort(compare);

  // R69: a Just created alias on the current site is counted by the site group (when it matches
  // the filter) although it renders only under Just created, so the header never reads "0 aliases".
  const justOnSite =
    site !== null &&
    justCreated !== undefined &&
    matchesFilter(justCreated, filter) &&
    keyOf(justCreated) === site.key
      ? 1
      : 0;
  const siteCount = siteMatching + justOnSite;

  if (site !== null) {
    groups.push({
      id: 'site',
      label: site.key,
      tile: { key: site.key, letter: site.letter, colour: site.colour },
      countText: plural(siteCount, 'alias', 'aliases'),
      collapsible: true,
      showsSortChip: true,
      rows: siteRows,
      emptyText:
        siteCount > 0
          ? null
          : emptyTextFor(
              siteRows,
              word === ''
                ? `No aliases for ${site.key} yet. Create makes one and copies it.`
                : `No ${word} aliases for ${site.key}.`,
            ),
    });
  }

  let otherEmpty: string;
  if (site !== null) {
    otherEmpty = word === '' ? 'No other aliases.' : `No other ${word} aliases.`;
  } else {
    otherEmpty = word === '' ? 'No aliases yet' : `No ${word} aliases.`;
  }
  groups.push({
    id: 'other',
    label: site !== null ? 'Other aliases' : 'All aliases',
    tile: null,
    countText: plural(otherMatching, 'alias', 'aliases'),
    collapsible: true,
    showsSortChip: site === null,
    rows: otherRows,
    emptyText: emptyTextFor(otherRows, otherEmpty),
  });

  return { mode: 'groups', groups, ...base };
}
