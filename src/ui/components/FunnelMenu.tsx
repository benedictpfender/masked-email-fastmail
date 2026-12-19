import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { FILTERS, type Filter, type FilterCounts } from '../../core/list/filter';
import { DEFAULT_SORT, type SortKey, type SortPrefs } from '../../core/list/sort';
import { directionLabel, FILTER_LABEL, SORT_LABEL } from '../../core/list/wording';
import {
  ActiveIcon,
  ArrowDownIcon,
  AtIcon,
  CalendarIcon,
  CheckIcon,
  DeletedIcon,
  DisabledIcon,
  FunnelIcon,
  ListIcon,
  MailIcon,
} from '../icons';
import './FunnelMenu.css';

interface FunnelMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Focus goes back here on close; null means the funnel trigger (R35). */
  returnFocusTo: RefObject<HTMLElement | null> | null;
  filter: Filter;
  onFilter: (filter: Filter) => void;
  counts: FilterCounts;
  sort: SortPrefs;
  onSort: (key: SortKey) => void;
  onReverse: () => void;
}

/** Px between the funnel button and the menu, and the nudge that lines the menu's edge with the field's. */
const MENU_SIDE_OFFSET = 11;
const MENU_ALIGN_OFFSET = -4;

const FILTER_ICON: Record<Filter, ReactNode> = {
  all: <ListIcon size={15} />,
  active: <ActiveIcon size={15} />,
  disabled: <DisabledIcon size={15} />,
  deleted: <DeletedIcon size={15} />,
};

const SORT_OPTIONS: readonly { key: SortKey; icon: ReactNode }[] = [
  { key: 'last-mail', icon: <MailIcon size={15} /> },
  { key: 'created', icon: <CalendarIcon size={15} /> },
  { key: 'address', icon: <AtIcon size={15} /> },
];

/** One row: check column, icon column, label, and whatever sits at the right end. */
function ItemBody({ icon, label, end }: { icon: ReactNode; label: string; end: ReactNode }) {
  return (
    <>
      <span className="funnel-menu__check">
        <DropdownMenu.ItemIndicator>
          <CheckIcon size={14} />
        </DropdownMenu.ItemIndicator>
      </span>
      <span className="funnel-menu__icon">{icon}</span>
      <span className="funnel-menu__label">{label}</span>
      <span className="funnel-menu__end">{end}</span>
    </>
  );
}

function FilterItem({ id, count }: { id: Filter; count: number }) {
  return (
    <DropdownMenu.RadioItem value={id} className="funnel-menu__item">
      <ItemBody icon={FILTER_ICON[id]} label={FILTER_LABEL[id]} end={count} />
    </DropdownMenu.RadioItem>
  );
}

/** The "Filter and sort" menu (docs/features.md, Funnel menu): the funnel trigger and its popover. */
export function FunnelMenu({
  open,
  onOpenChange,
  returnFocusTo,
  filter,
  onFilter,
  counts,
  sort,
  onSort,
  onReverse,
}: FunnelMenuProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  // A click or focus move outside the menu closes it; focus must then stay where the user put it.
  const interactedOutside = useRef(false);
  // A fresh open starts clean, so a stale flag cannot skip the next focus return.
  useEffect(() => {
    if (open) interactedOutside.current = false;
  }, [open]);
  const changed = filter !== 'all' || sort.key !== DEFAULT_SORT.key || sort.reversed;

  return (
    // Not modal: the rest of the popup stays interactive and scroll is not locked.
    <DropdownMenu.Root open={open} onOpenChange={onOpenChange} modal={false}>
      <DropdownMenu.Trigger asChild>
        <button
          ref={triggerRef}
          type="button"
          className="funnel-menu__trigger icon-button"
          data-changed={changed || undefined}
          aria-label="Filter and sort"
          title="Filter and sort"
          // Radix opens the menu on pointerdown and cancels it so the trigger keeps off focus. Firefox
          // still sends mousedown afterwards, and its default moves focus from the freshly opened menu
          // back to this button; the non-modal menu reads that as focus leaving and closes at once.
          // Cancelling mousedown too keeps focus in the menu. Focus returns here on close (onCloseAutoFocus).
          onMouseDown={(event) => {
            event.preventDefault();
          }}
        >
          <FunnelIcon size={16} />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="funnel-menu"
          align="end"
          sideOffset={MENU_SIDE_OFFSET}
          alignOffset={MENU_ALIGN_OFFSET}
          collisionPadding={8}
          onInteractOutside={(event) => {
            // The sort chip toggles the menu itself: a pointerdown here must not close it first.
            if (event.target instanceof Element && event.target.closest('[data-sort-chip]')) {
              event.preventDefault();
              return;
            }
            interactedOutside.current = true;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (!interactedOutside.current) (returnFocusTo?.current ?? triggerRef.current)?.focus();
            interactedOutside.current = false;
          }}
        >
          <DropdownMenu.Label className="funnel-menu__heading">Show</DropdownMenu.Label>
          <DropdownMenu.RadioGroup
            value={filter}
            onValueChange={(value) => {
              const next = FILTERS.find((candidate) => candidate === value);
              if (next !== undefined) onFilter(next);
            }}
          >
            <FilterItem id="all" count={counts.all} />
            <FilterItem id="active" count={counts.active} />
            <FilterItem id="disabled" count={counts.disabled} />
            <DropdownMenu.Separator className="funnel-menu__separator" />
            <FilterItem id="deleted" count={counts.deleted} />
          </DropdownMenu.RadioGroup>
          <DropdownMenu.Separator className="funnel-menu__separator" />
          <DropdownMenu.Label className="funnel-menu__heading">Sort by</DropdownMenu.Label>
          <DropdownMenu.RadioGroup
            value={sort.key}
            onValueChange={(value) => {
              const next = SORT_OPTIONS.find((candidate) => candidate.key === value);
              if (next !== undefined) onSort(next.key);
            }}
          >
            {SORT_OPTIONS.map(({ key, icon }) => (
              <DropdownMenu.RadioItem key={key} value={key} className="funnel-menu__item">
                <ItemBody icon={icon} label={SORT_LABEL[key]} end={null} />
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
          <DropdownMenu.Separator className="funnel-menu__separator" />
          <DropdownMenu.CheckboxItem
            className="funnel-menu__item"
            checked={sort.reversed}
            // preventDefault keeps the menu open. onCheckedChange is not used: onSelect already fires once.
            onSelect={(event) => {
              event.preventDefault();
              onReverse();
            }}
          >
            <ItemBody
              icon={
                <span className="funnel-menu__direction" data-reversed={sort.reversed || undefined}>
                  <ArrowDownIcon size={15} />
                </span>
              }
              label="Reverse order"
              end={directionLabel(sort)}
            />
          </DropdownMenu.CheckboxItem>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
