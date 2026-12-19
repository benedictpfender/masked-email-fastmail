import { useEffect, useId, useMemo, useRef, type MouseEvent, type RefObject } from 'react';
import type { RowState } from '../../core/changes/display';
import type { SortPrefs } from '../../core/list/sort';
import type { ListView } from '../../core/list/view';
import { sortChipText, sortChipTooltip } from '../../core/list/wording';
import { siteKey } from '../../core/site';
import type { MaskedEmail } from '../../core/types';
import type { CopyFeedback } from '../hooks/useListView';
import { restartAnimations } from '../restartAnimation';
import { AliasRow, type RowActions } from './AliasRow';
import { SectionHeader } from './SectionHeader';
import './AliasList.css';

interface AliasListProps {
  view: ListView;
  sort: SortPrefs;
  /**
   * The saved site icons by site key (R141). Each row gets only its own icon, so a write for one
   * site leaves the rows of the other sites alone.
   */
  icons: ReadonlyMap<string, string>;
  now: Date;
  /** Normalised search query, for highlighting. */
  query: string;
  expandedId: string | null;
  onToggleExpand: (id: string) => void;
  collapsed: { site: boolean; other: boolean };
  onToggleCollapse: (group: 'site' | 'other') => void;
  justCreatedId: string | null;
  /** When this changes while the Just created group has its row, the list jumps to the top (R88). */
  scrollTopSeq?: number;
  copyFeedback: CopyFeedback | null;
  /** The result is ignored; the handler may be async. */
  onCopy: (alias: MaskedEmail) => unknown;
  onToggleSortMenu: () => void;
  sortChipRef: RefObject<HTMLButtonElement | null>;
  /** What each row shows beyond its alias; the row's memo compares it by content. */
  rowState: (id: string) => RowState;
  /** The rows' handlers, one stable object. */
  actions: RowActions;
  /** The search field, where focus lands when the last row goes away (R109). */
  searchRef: RefObject<HTMLInputElement | null>;
}

function copyOf(row: HTMLElement): HTMLElement | null {
  return row.querySelector<HTMLElement>('.alias-row__copy');
}

/**
 * The copy button of the first row after (or else before) `rowId` that has one, else the search
 * field. Only rows on screen count; a collapsed group is hidden and cannot take focus.
 */
function focusNeighbour(list: HTMLElement, rowId: string, search: HTMLInputElement | null): void {
  const rows = Array.from(list.querySelectorAll<HTMLElement>('li.alias-row')).filter(
    (row) => row.closest('[hidden]') === null,
  );
  const index = rows.findIndex((row) => row.dataset.aliasId === rowId);
  const row = rows[index];
  // Only a bar that has focus inside it strands anything.
  if (row === undefined || !row.contains(document.activeElement)) return;
  const target =
    rows
      .slice(index + 1)
      .map(copyOf)
      .find((button) => button !== null) ??
    rows
      .slice(0, index)
      .toReversed()
      .map(copyOf)
      .find((button) => button !== null) ??
    search;
  target?.focus();
}

/** Pointer movement over a fading row starts its fade over; a pointer at rest does not (R125). */
function restartFade(event: MouseEvent<HTMLDivElement>): void {
  if (!(event.target instanceof Element)) return;
  const row = event.target.closest<HTMLElement>('.alias-row[data-leaving="true"]');
  if (row !== null) restartAnimations(row, 'row-fade');
}

/** The scrolling list: each group's header, then its rows or its empty text (docs/design.md, Popup layout and Section header, R23). */
export function AliasList({
  view,
  sort,
  icons,
  now,
  query,
  expandedId,
  onToggleExpand,
  collapsed,
  onToggleCollapse,
  justCreatedId,
  scrollTopSeq = 0,
  copyFeedback,
  onCopy,
  onToggleSortMenu,
  sortChipRef,
  rowState,
  actions,
  searchRef,
}: AliasListProps) {
  const baseId = useId();
  const scrollRef = useRef<HTMLDivElement>(null);

  // A bar that expires, or a row that finishes fading, while focus is inside it takes its focused
  // control away: focus moves first (R109).
  const rowActions = useMemo<RowActions>(() => {
    const leave = (id: string): void => {
      if (scrollRef.current !== null) focusNeighbour(scrollRef.current, id, searchRef.current);
    };
    return {
      ...actions,
      onUndoExpired(id) {
        leave(id);
        actions.onUndoExpired(id);
      },
      onFadeEnd(id) {
        leave(id);
        actions.onFadeEnd(id);
      },
    };
  }, [actions, searchRef]);

  // The alias may reach the list one render after showCreated (storage.onChanged), so the jump waits
  // for the Just created row to exist. Jumping twice is harmless; it is instant, never smooth.
  const hasJustCreated = view.groups.some(
    (group) => group.id === 'just-created' && group.rows.length > 0,
  );
  useEffect(() => {
    if (scrollTopSeq > 0 && hasJustCreated) scrollRef.current?.scrollTo({ top: 0 });
  }, [scrollTopSeq, hasJustCreated]);

  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- delegated pointer movement for the fade; not an interactive control
    <div ref={scrollRef} className="alias-list" onMouseMove={restartFade}>
      {view.groups.map((group) => {
        const rowsId = `${baseId}-${group.id}`;
        // Only the site and other groups are collapsible; the type narrows the key.
        const collapseKey =
          group.collapsible && (group.id === 'site' || group.id === 'other') ? group.id : null;
        const isCollapsed = collapseKey !== null && collapsed[collapseKey];
        return (
          <section key={group.id} className="alias-list__group">
            <SectionHeader
              label={group.label}
              countText={group.countText}
              tile={
                group.tile === null
                  ? null
                  : {
                      letter: group.tile.letter,
                      colour: group.tile.colour,
                      icon: icons.get(group.tile.key) ?? null,
                    }
              }
              collapse={
                collapseKey === null
                  ? null
                  : {
                      collapsed: isCollapsed,
                      onToggle: () => {
                        onToggleCollapse(collapseKey);
                      },
                      controls: rowsId,
                    }
              }
              sortChip={
                group.showsSortChip
                  ? {
                      text: sortChipText(sort),
                      tooltip: sortChipTooltip(sort),
                      onOpen: onToggleSortMenu,
                      buttonRef: sortChipRef,
                    }
                  : null
              }
            />
            {/* Stays in the DOM when collapsed, so the header's aria-controls never dangles. */}
            <div id={rowsId} className="alias-list__body" hidden={isCollapsed}>
              {group.emptyText !== null ? (
                <p className="alias-list__empty">{group.emptyText}</p>
              ) : (
                <ul className="alias-list__rows">
                  {group.rows.map((alias) => {
                    const row = rowState(alias.id);
                    // Once per row: the row takes the key for its tile, the icon is this site's.
                    const key = siteKey(alias.forDomain);
                    return (
                      <AliasRow
                        key={alias.id}
                        alias={alias}
                        now={now}
                        query={query}
                        // The question needs its footer on screen to be announced, so it opens the row.
                        expanded={row.confirming || (!row.undo && expandedId === alias.id)}
                        onToggleExpand={onToggleExpand}
                        onCopy={onCopy}
                        feedback={copyFeedback?.id === alias.id ? copyFeedback.kind : null}
                        justCreated={group.id === 'just-created' && alias.id === justCreatedId}
                        leaving={
                          view.leavingIds.has(alias.id) &&
                          !row.undo &&
                          !row.confirming &&
                          row.failure === null
                        }
                        row={row}
                        actions={rowActions}
                        siteKey={key}
                        icon={key === null ? null : (icons.get(key) ?? null)}
                      />
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
