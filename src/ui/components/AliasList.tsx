import { useEffect, useId, useRef, type RefObject } from 'react';
import type { SortPrefs } from '../../core/list/sort';
import type { ListView } from '../../core/list/view';
import { sortChipText, sortChipTooltip } from '../../core/list/wording';
import type { MaskedEmail } from '../../core/types';
import type { CopyFeedback } from '../hooks/useListView';
import { AliasRow, type RowActions, type RowState } from './AliasRow';
import { SectionHeader } from './SectionHeader';
import './AliasList.css';

/** Until the row actions are wired in, every row is idle and its handlers do nothing. */
const IDLE_ROW: RowState = { undo: false, confirming: false, failure: null };
const idleRowState = (): RowState => IDLE_ROW;
const NO_ACTIONS: RowActions = {
  onSwitch: () => undefined,
  onDelete: () => undefined,
  onDeleteAnyway: () => undefined,
  onCancelDelete: () => undefined,
  onUndo: () => undefined,
  onUndoExpired: () => undefined,
  onRestore: () => undefined,
  onSaveNote: () => undefined,
  onRetry: () => undefined,
  onDismissFailure: () => undefined,
  onUse: () => undefined,
};

interface AliasListProps {
  view: ListView;
  sort: SortPrefs;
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
  /** What each row shows beyond its alias; stable per row so memo holds. */
  rowState?: (id: string) => RowState;
  /** The rows' handlers, one stable object. */
  actions?: RowActions;
}

/** The scrolling list: each group's header, then its rows or its empty text (handoff §4, R23). */
export function AliasList({
  view,
  sort,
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
  rowState = idleRowState,
  actions = NO_ACTIONS,
}: AliasListProps) {
  const baseId = useId();
  const scrollRef = useRef<HTMLDivElement>(null);

  // The alias may reach the list one render after showCreated (storage.onChanged), so the jump waits
  // for the Just created row to exist. Jumping twice is harmless; it is instant, never smooth.
  const hasJustCreated = view.groups.some(
    (group) => group.id === 'just-created' && group.rows.length > 0,
  );
  useEffect(() => {
    if (scrollTopSeq > 0 && hasJustCreated) scrollRef.current?.scrollTo({ top: 0 });
  }, [scrollTopSeq, hasJustCreated]);

  return (
    <div ref={scrollRef} className="alias-list">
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
              tile={group.tile}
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
                  {group.rows.map((alias) => (
                    <AliasRow
                      key={alias.id}
                      alias={alias}
                      now={now}
                      query={query}
                      expanded={expandedId === alias.id}
                      onToggleExpand={onToggleExpand}
                      onCopy={onCopy}
                      feedback={copyFeedback?.id === alias.id ? copyFeedback.kind : null}
                      justCreated={group.id === 'just-created' && alias.id === justCreatedId}
                      row={rowState(alias.id)}
                      actions={actions}
                    />
                  ))}
                </ul>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
