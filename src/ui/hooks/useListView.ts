import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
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
  id: string;
  address: string;
  kind: 'copied' | 'copy-failed';
}

/** Which control opened the funnel menu, so focus can return to it on close (R35). */
export type MenuOpener = 'funnel' | 'chip';

export interface ListViewModel {
  /** False until the sort preference and the current site have been read. */
  ready: boolean;
  view: ListView;
  filter: Filter;
  query: string;
  /** For row highlighting. `buildListView` takes the raw query. */
  highlightQuery: string;
  sort: SortPrefs;
  expandedId: string | null;
  collapsed: { site: boolean; other: boolean };
  justCreatedId: string | null;
  menuOpen: boolean;
  menuOpener: MenuOpener;
  chipRef: RefObject<HTMLButtonElement | null>;
  copyFeedback: CopyFeedback | null;
  setFilter: (filter: Filter) => void;
  setQuery: (query: string) => void;
  chooseSortKey: (key: SortKey) => void;
  reverse: () => void;
  toggleExpand: (id: string) => void;
  toggleCollapse: (group: 'site' | 'other') => void;
  setMenuOpen: (open: boolean) => void;
  openMenuFromChip: () => void;
  copy: (alias: MaskedEmail) => void;
}

/**
 * The list view's state and handlers (handoff §4, §5.3, §6). Filter, search, expansion, collapse
 * and "Just created" are per open and live only in memory (§19); the sort persists.
 */
export function useListView(
  aliases: readonly MaskedEmail[],
  initialJustCreatedId: string | null,
): ListViewModel {
  const { clipboard } = usePlatform();
  const { origin, loaded: siteLoaded } = useCurrentSite();
  const { prefs: sort, setPrefs, loaded: sortLoaded } = useSortPrefs();

  const [filter, setFilterState] = useState<Filter>('all');
  const [query, setQueryState] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState({ site: false, other: false });
  const [justCreatedId, setJustCreatedId] = useState<string | null>(initialJustCreatedId);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuOpener, setMenuOpener] = useState<MenuOpener>('funnel');
  const [copyFeedback, setCopyFeedback] = useState<CopyFeedback | null>(null);
  const chipRef = useRef<HTMLButtonElement>(null);

  const view = useMemo(
    () => buildListView({ aliases, currentSite: origin, filter, sort, query, justCreatedId }),
    [aliases, origin, filter, sort, query, justCreatedId],
  );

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

  function release() {
    setJustCreatedId(null);
  }

  function showFeedback(next: CopyFeedback, ms: number) {
    setCopyFeedback(next);
    feedbackTimer.current = setTimeout(() => {
      feedbackTimer.current = null;
      setCopyFeedback(null);
    }, ms);
  }

  return {
    ready: siteLoaded && sortLoaded,
    view,
    filter,
    query,
    highlightQuery: normaliseQuery(query),
    sort,
    expandedId,
    collapsed,
    justCreatedId,
    menuOpen,
    menuOpener,
    chipRef,
    copyFeedback,
    setFilter(next) {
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
      setPrefs(chooseSort(key));
      release();
    },
    reverse() {
      setPrefs(reverseSort(sort));
      release();
    },
    toggleExpand(id) {
      setExpandedId((current) => (current === id ? null : id));
    },
    toggleCollapse(group) {
      setCollapsed((current) => ({ ...current, [group]: !current[group] }));
    },
    setMenuOpen(open) {
      // Radix reports opens from the funnel trigger only; the chip goes through openMenuFromChip.
      if (open) setMenuOpener('funnel');
      setMenuOpen(open);
    },
    openMenuFromChip() {
      setMenuOpener('chip');
      setMenuOpen(true);
    },
    copy(alias) {
      if (feedbackTimer.current !== null) clearTimeout(feedbackTimer.current);
      feedbackTimer.current = null;
      copyToken.current += 1;
      const token = copyToken.current;
      const base = { id: alias.id, address: alias.email };
      void (async () => {
        let kind: CopyFeedback['kind'] = 'copied';
        try {
          await clipboard.writeText(alias.email);
        } catch {
          kind = 'copy-failed';
        }
        if (token === copyToken.current) {
          showFeedback({ ...base, kind }, kind === 'copied' ? COPIED_MS : COPY_FAILED_MS);
        }
      })();
    },
  };
}
