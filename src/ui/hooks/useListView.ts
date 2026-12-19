import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Filter } from '../../core/list/filter';
import { normaliseQuery } from '../../core/list/search';
import { chooseSort, reverseSort, type SortKey, type SortPrefs } from '../../core/list/sort';
import { buildListView, type ListView } from '../../core/list/view';
import type { MaskedEmail } from '../../core/types';
import { usePlatform } from '../platform';
import { useCurrentSite } from './useCurrentSite';
import { useSortPrefs } from './useSortPrefs';

const COPIED_MS = 1_500;
const COPY_FAILED_MS = 3_000;

export interface CopyFeedback {
  /** Counts copies, so a repeated result is a new value and its live region announces it again. */
  seq: number;
  id: string;
  address: string;
  kind: 'copied' | 'copy-failed';
}

/** Which control opened the funnel menu, so focus can return to it on close (R35). */
export type MenuOpener = 'funnel' | 'chip';

export interface ListViewModel {
  /** False until the sort preference and the current site have been read. */
  ready: boolean;
  /** The current tab's origin, read once; null when there is no site. */
  origin: string | null;
  /** The current tab's icon as the browser reports it, read with the origin; null when none. */
  favIconUrl: string | null;
  view: ListView;
  filter: Filter;
  query: string;
  /** For row highlighting. `buildListView` takes the raw query. */
  highlightQuery: string;
  sort: SortPrefs;
  expandedId: string | null;
  collapsed: { site: boolean; other: boolean };
  justCreatedId: string | null;
  /** Bumped by showCreated; the list scrolls to the top when it changes (R88). */
  scrollTopSeq: number;
  menuOpen: boolean;
  menuOpener: MenuOpener;
  chipRef: RefObject<HTMLButtonElement | null>;
  copyFeedback: CopyFeedback | null;
  setFilter: (filter: Filter) => void;
  setQuery: (query: string) => void;
  chooseSortKey: (key: SortKey) => void;
  reverse: () => void;
  // The row and group handlers are stable, so memoised rows do not rerender on unrelated changes.
  toggleExpand: (id: string) => void;
  toggleCollapse: (group: 'site' | 'other') => void;
  setMenuOpen: (open: boolean) => void;
  /** Opens the menu from the sort chip, or closes it when it is already open. */
  toggleMenuFromChip: () => void;
  /**
   * Resolves true when the clipboard write succeeded, false when it failed. A newer copy only
   * supersedes the visible feedback, not this result.
   */
  copy: (alias: MaskedEmail) => Promise<boolean>;
  /** Pins a just-created alias under Just created (O25, R88): clears the search, keeps the filter. */
  showCreated: (alias: MaskedEmail) => void;
  /**
   * The failure bar's Show (R124): filter All, no search, both groups open, no expanded row, Just
   * created released. It is not a view change: `onViewChange` is not called, so no failed record
   * is dismissed.
   */
  showAll: () => void;
}

const NO_HELD: ReadonlySet<string> = new Set();

interface ListViewOptions {
  /** Rows the user acted on; they stay in the list although they no longer match (R108). */
  heldIds?: ReadonlySet<string>;
  /**
   * The view changed: a different filter, sort or search. Called exactly when "Just created"
   * is released (R36, R71), so held rows, Undo bars and failure strips go with it.
   */
  onViewChange?: () => void;
}

/**
 * The list view's state and handlers (docs/features.md, The list, Search, filter and sort, Held rows and fading). Filter, search, expansion, collapse
 * and "Just created" are per open and live only in memory (docs/features.md, What survives closing the popup); the sort persists.
 */
export function useListView(
  aliases: readonly MaskedEmail[],
  initialJustCreatedId: string | null,
  { heldIds = NO_HELD, onViewChange }: ListViewOptions = {},
): ListViewModel {
  const { clipboard } = usePlatform();
  const { origin, favIconUrl, loaded: siteLoaded } = useCurrentSite();
  const { prefs: sort, setPrefs, loaded: sortLoaded } = useSortPrefs();

  const [filter, setFilterState] = useState<Filter>('all');
  const [query, setQueryState] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState({ site: false, other: false });
  const [justCreatedId, setJustCreatedId] = useState<string | null>(initialJustCreatedId);
  const [scrollTopSeq, setScrollTopSeq] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuOpener, setMenuOpener] = useState<MenuOpener>('funnel');
  const [copyFeedback, setCopyFeedback] = useState<CopyFeedback | null>(null);
  const chipRef = useRef<HTMLButtonElement>(null);

  const view = useMemo(
    () =>
      buildListView({ aliases, currentSite: origin, filter, sort, query, justCreatedId, heldIds }),
    [aliases, origin, filter, sort, query, justCreatedId, heldIds],
  );

  // The latest sort, including a choice whose storage write has not come back yet, so two quick
  // reverses compose instead of both starting from the same stored value.
  const latestSort = useRef(sort);
  useEffect(() => {
    latestSort.current = sort;
  }, [sort]);

  // Copy feedback timer and the latest-copy token. A late clipboard result from an older copy,
  // or from after unmount, must not show.
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyToken = useRef(0);
  useEffect(
    () => () => {
      copyToken.current += 1;
      if (feedbackTimer.current !== null) clearTimeout(feedbackTimer.current);
    },
    [],
  );

  const release = useCallback(() => {
    setJustCreatedId(null);
    onViewChange?.();
  }, [onViewChange]);

  const toggleExpand = useCallback((id: string) => {
    setExpandedId((current) => (current === id ? null : id));
  }, []);

  const toggleCollapse = useCallback((group: 'site' | 'other') => {
    setCollapsed((current) => ({ ...current, [group]: !current[group] }));
  }, []);

  const copy = useCallback(
    (alias: MaskedEmail) => {
      if (feedbackTimer.current !== null) clearTimeout(feedbackTimer.current);
      feedbackTimer.current = null;
      copyToken.current += 1;
      const token = copyToken.current;
      return (async () => {
        let kind: CopyFeedback['kind'] = 'copied';
        try {
          await clipboard.writeText(alias.email);
        } catch {
          kind = 'copy-failed';
        }
        if (token !== copyToken.current) return kind === 'copied';
        setCopyFeedback({ seq: token, id: alias.id, address: alias.email, kind });
        feedbackTimer.current = setTimeout(
          () => {
            feedbackTimer.current = null;
            setCopyFeedback(null);
          },
          kind === 'copied' ? COPIED_MS : COPY_FAILED_MS,
        );
        return kind === 'copied';
      })();
    },
    [clipboard],
  );

  const showCreated = useCallback((alias: MaskedEmail) => {
    // Clear the query first and without release(): the alias is pinned right after, and a query
    // would hide Just created (R25). The filter stays (O25).
    setQueryState('');
    setJustCreatedId(alias.id);
    setScrollTopSeq((seq) => seq + 1);
  }, []);

  const showAll = useCallback(() => {
    setFilterState('all');
    setQueryState('');
    setCollapsed({ site: false, other: false });
    setExpandedId(null);
    setJustCreatedId(null);
  }, []);

  return {
    ready: siteLoaded && sortLoaded,
    origin,
    favIconUrl,
    view,
    filter,
    query,
    highlightQuery: normaliseQuery(query),
    sort,
    expandedId,
    collapsed,
    justCreatedId,
    scrollTopSeq,
    menuOpen,
    menuOpener,
    chipRef,
    copyFeedback,
    setFilter(next) {
      // R71: re-choosing the current filter changes nothing, so it keeps the expanded row.
      if (next === filter) return;
      setFilterState(next);
      setExpandedId(null);
      release();
    },
    setQuery(next) {
      // The search field reports command text as '' too; only a real change releases.
      if (next === query) return;
      setQueryState(next);
      release();
    },
    chooseSortKey(key) {
      const next = chooseSort(key);
      latestSort.current = next;
      setPrefs(next);
      release();
    },
    reverse() {
      const next = reverseSort(latestSort.current);
      latestSort.current = next;
      setPrefs(next);
      release();
    },
    toggleExpand,
    toggleCollapse,
    setMenuOpen(open) {
      // Radix reports opens from the funnel trigger only; the chip goes through toggleMenuFromChip.
      if (open) setMenuOpener('funnel');
      setMenuOpen(open);
    },
    toggleMenuFromChip() {
      // Either way focus ends on the chip: the menu returns it there on close.
      setMenuOpener('chip');
      setMenuOpen(!menuOpen);
    },
    copy,
    showCreated,
    showAll,
  };
}
