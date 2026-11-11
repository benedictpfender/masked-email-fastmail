import { useId, type RefObject } from 'react';
import type { SortPrefs } from '../../core/list/sort';
import type { ListView } from '../../core/list/view';
import { sortChipText, sortChipTooltip } from '../../core/list/wording';
import type { MaskedEmail } from '../../core/types';
import type { CopyFeedback } from '../hooks/useListView';
import { AliasRow } from './AliasRow';
import { SectionHeader } from './SectionHeader';
import './AliasList.css';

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
  copyFeedback: CopyFeedback | null;
  onCopy: (alias: MaskedEmail) => void;
  onOpenSortMenu: () => void;
  sortChipRef: RefObject<HTMLButtonElement | null>;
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
  copyFeedback,
  onCopy,
  onOpenSortMenu,
  sortChipRef,
}: AliasListProps) {
  const baseId = useId();

  return (
    <div className="alias-list">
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
                      onOpen: onOpenSortMenu,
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
                      onToggleExpand={() => {
                        onToggleExpand(alias.id);
                      }}
                      onCopy={() => {
                        onCopy(alias);
                      }}
                      feedback={copyFeedback?.id === alias.id ? copyFeedback.kind : null}
                      justCreated={group.id === 'just-created' && alias.id === justCreatedId}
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
