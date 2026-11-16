import { useRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { Filter, FilterCounts } from '../../core/list/filter';
import { DEFAULT_SORT, type SortKey, type SortPrefs } from '../../core/list/sort';
import { directionLabel, FILTER_LABEL, SORT_LABEL } from '../../core/list/wording';
import { ignore } from '../testing/fixtures';
import { FunnelMenu } from './FunnelMenu';

const COUNTS: FilterCounts = { all: 12, active: 9, disabled: 3, deleted: 4 };
const TRIGGER_NAME = 'Filter and sort';
const REVERSE_NAME = 'Reverse order';
const ELSEWHERE = 'Elsewhere';

/** Menu item labels in document order. */
const ITEM_ORDER = [
  FILTER_LABEL.all,
  FILTER_LABEL.active,
  FILTER_LABEL.disabled,
  FILTER_LABEL.deleted,
  SORT_LABEL['last-mail'],
  SORT_LABEL.created,
  SORT_LABEL.address,
  REVERSE_NAME,
];

interface HarnessProps {
  filter?: Filter;
  sort?: SortPrefs;
  /** Send focus back to the "Elsewhere" button instead of the funnel trigger. */
  returnToElsewhere?: boolean;
  onFilter?: (filter: Filter) => void;
  onSort?: (key: SortKey) => void;
  onReverse?: () => void;
}

/** Owns `open` the way the popup does; the chosen filter and sort come from the props. */
function Harness({
  filter = 'all',
  sort = DEFAULT_SORT,
  returnToElsewhere = false,
  onFilter = ignore,
  onSort = ignore,
  onReverse = ignore,
}: HarnessProps) {
  const [open, setOpen] = useState(false);
  const elsewhereRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <FunnelMenu
        open={open}
        onOpenChange={setOpen}
        returnFocusTo={returnToElsewhere ? elsewhereRef : null}
        filter={filter}
        onFilter={onFilter}
        counts={COUNTS}
        sort={sort}
        onSort={onSort}
        onReverse={onReverse}
      />
      <button type="button" ref={elsewhereRef}>
        {ELSEWHERE}
      </button>
      <button type="button" data-sort-chip>
        Sort chip
      </button>
    </>
  );
}

function trigger() {
  return page.getByRole('button', { name: TRIGGER_NAME, exact: true });
}
function menu() {
  return page.getByRole('menu');
}
function elsewhere() {
  return page.getByRole('button', { name: ELSEWHERE, exact: true });
}
function item(label: string) {
  const role = label === REVERSE_NAME ? 'menuitemcheckbox' : 'menuitemradio';
  // The accessible name is the label followed by the count or the direction word.
  return page.getByRole(role, { name: new RegExp(`^${label}( |$)`) });
}

function focusTrigger(): void {
  trigger().element().focus();
}

async function openWithKeyboard(): Promise<void> {
  focusTrigger();
  await userEvent.keyboard('{Enter}');
  await expect.element(menu()).toBeVisible();
  // Opening from the keyboard lands on the first item, after the menu is shown.
  await expect.element(item(FILTER_LABEL.all)).toHaveFocus();
}

/** Label of the focused menu item: its own `.funnel-menu__label` text. */
function focusedLabel(): string | null {
  return document.activeElement?.querySelector('.funnel-menu__label')?.textContent ?? null;
}

/** Presses `key` once per label and waits for focus to land on that label's item each time. */
async function walkFocus(key: string, labels: readonly string[]): Promise<void> {
  for (const label of labels) {
    // oxlint-disable-next-line no-await-in-loop -- each press must settle before the next one
    await userEvent.keyboard(key);
    // oxlint-disable-next-line no-await-in-loop -- each press must settle before the next one
    await expect.poll(focusedLabel).toBe(label);
  }
}

describe('FunnelMenu opening from the keyboard', () => {
  it.each([
    ['Enter', '{Enter}'],
    ['Space', ' '],
    ['ArrowDown', '{ArrowDown}'],
  ])('opens with %s on the focused trigger and puts focus inside the menu', async (_name, keys) => {
    await render(<Harness />);
    focusTrigger();
    await expect.element(menu()).not.toBeInTheDocument();

    await userEvent.keyboard(keys);

    await expect.element(menu()).toBeVisible();
    await expect.element(trigger()).toHaveAttribute('aria-expanded', 'true');
    await expect.element(item(FILTER_LABEL.all)).toHaveFocus();
  });
});

describe('FunnelMenu closing', () => {
  it('closes on Esc and returns focus to the trigger', async () => {
    await render(<Harness />);
    await openWithKeyboard();

    await userEvent.keyboard('{Escape}');

    await expect.element(menu()).not.toBeInTheDocument();
    await expect.element(trigger()).toHaveFocus();
  });

  it('returns focus to the returnFocusTo element on Esc when one is set', async () => {
    await render(<Harness returnToElsewhere />);
    await openWithKeyboard();

    await userEvent.keyboard('{Escape}');

    await expect.element(menu()).not.toBeInTheDocument();
    await expect.element(elsewhere()).toHaveFocus();
  });

  it('closes when focus moves to an element outside the menu, and leaves focus there', async () => {
    await render(<Harness />);
    await openWithKeyboard();

    elsewhere().element().focus();

    await expect.element(menu()).not.toBeInTheDocument();
    // Radix hands focus back from a zero-delay timer queued as the menu unmounts. Nothing can be
    // awaited for focus that must not move. This timer is queued after Radix's, so it runs after
    // it, and the assertion below sees the final focus.
    await new Promise((resolve) => setTimeout(resolve, 0));
    await expect.element(elsewhere()).toHaveFocus();
  });

  it('stays open when a pointerdown is dispatched on an element marked data-sort-chip', async () => {
    await render(<Harness />);
    await openWithKeyboard();

    page
      .getByRole('button', { name: 'Sort chip', exact: true })
      .element()
      .dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));

    await expect.element(menu()).toBeVisible();
  });
});

describe('FunnelMenu keyboard navigation', () => {
  it('moves down through the items in document order', async () => {
    await render(<Harness />);
    await openWithKeyboard();

    await walkFocus('{ArrowDown}', ITEM_ORDER.slice(1));

    await expect.element(item(REVERSE_NAME)).toHaveFocus();
  });

  it('moves up through the items in reverse document order', async () => {
    await render(<Harness />);
    await openWithKeyboard();
    item(REVERSE_NAME).element().focus();
    await expect.poll(focusedLabel).toBe(REVERSE_NAME);

    await walkFocus('{ArrowUp}', ITEM_ORDER.toReversed().slice(1));

    await expect.element(item(FILTER_LABEL.all)).toHaveFocus();
  });
});

describe('FunnelMenu choosing with the keyboard', () => {
  it.each([
    ['active', FILTER_LABEL.active],
    ['disabled', FILTER_LABEL.disabled],
    ['deleted', FILTER_LABEL.deleted],
  ] as const)('chooses the %s filter with Enter and closes', async (filter, label) => {
    const onFilter = vi.fn<(filter: Filter) => void>();
    await render(<Harness onFilter={onFilter} />);
    await openWithKeyboard();
    item(label).element().focus();

    await userEvent.keyboard('{Enter}');

    expect(onFilter).toHaveBeenCalledExactlyOnceWith(filter);
    await expect.element(menu()).not.toBeInTheDocument();
  });

  it.each([
    ['created', SORT_LABEL.created],
    ['address', SORT_LABEL.address],
  ] as const)('chooses the %s sort with Enter and closes', async (key, label) => {
    const onSort = vi.fn<(key: SortKey) => void>();
    await render(<Harness onSort={onSort} />);
    await openWithKeyboard();
    item(label).element().focus();

    await userEvent.keyboard('{Enter}');

    expect(onSort).toHaveBeenCalledExactlyOnceWith(key);
    await expect.element(menu()).not.toBeInTheDocument();
  });

  it.each([
    ['Enter', '{Enter}'],
    ['Space', ' '],
  ])('toggles the direction with %s and keeps the menu open', async (_name, keys) => {
    const onReverse = vi.fn<() => void>();
    await render(<Harness onReverse={onReverse} />);
    await openWithKeyboard();
    item(REVERSE_NAME).element().focus();

    await userEvent.keyboard(keys);

    expect(onReverse).toHaveBeenCalledTimes(1);
    await expect.element(menu()).toBeVisible();
  });
});

describe('FunnelMenu state', () => {
  it('checks the selected filter and sort, and no other item', async () => {
    await render(<Harness filter="disabled" sort={{ key: 'address', reversed: false }} />);
    await openWithKeyboard();

    const checked = new Set([FILTER_LABEL.disabled, SORT_LABEL.address]);
    await Promise.all(
      ITEM_ORDER.map(async (label) => {
        await expect
          .element(item(label))
          .toHaveAttribute('aria-checked', checked.has(label) ? 'true' : 'false');
      }),
    );
  });

  it('shows the count of every filter', async () => {
    await render(<Harness />);
    await openWithKeyboard();

    const counts: [Filter, number][] = [
      ['all', COUNTS.all],
      ['active', COUNTS.active],
      ['disabled', COUNTS.disabled],
      ['deleted', COUNTS.deleted],
    ];
    await Promise.all(
      counts.map(async ([filter, count]) => {
        await expect
          .element(item(FILTER_LABEL[filter]))
          .toHaveTextContent(`${FILTER_LABEL[filter]}${count}`);
      }),
    );
  });

  it.each([
    ['last-mail', false],
    ['last-mail', true],
    ['created', false],
    ['created', true],
    ['address', false],
    ['address', true],
  ] as const)(
    'shows the direction word on the Reverse row for %s, reversed=%s',
    async (key, reversed) => {
      const sort: SortPrefs = { key, reversed };
      await render(<Harness sort={sort} />);
      await openWithKeyboard();

      await expect
        .element(item(REVERSE_NAME))
        .toHaveTextContent(`${REVERSE_NAME}${directionLabel(sort)}`);
      await expect
        .element(item(REVERSE_NAME))
        .toHaveAttribute('aria-checked', reversed ? 'true' : 'false');
    },
  );

  it('leaves data-changed off the trigger for the default filter and sort', async () => {
    await render(<Harness filter="all" sort={DEFAULT_SORT} />);

    await expect.element(trigger()).not.toHaveAttribute('data-changed');
  });

  it.each([
    ['a non-default filter', { filter: 'active', sort: DEFAULT_SORT }],
    ['a non-default sort key', { filter: 'all', sort: { key: 'created', reversed: false } }],
    ['a reversed direction', { filter: 'all', sort: { key: 'last-mail', reversed: true } }],
  ] as const)('sets data-changed on the trigger for %s', async (_name, props) => {
    await render(<Harness {...props} />);

    await expect.element(trigger()).toHaveAttribute('data-changed', 'true');
  });
});

describe('FunnelMenu structure', () => {
  it('has the Show and Sort by headings', async () => {
    await render(<Harness />);
    await openWithKeyboard();

    await expect.element(page.getByText('Show', { exact: true })).toBeVisible();
    await expect.element(page.getByText('Sort by', { exact: true })).toBeVisible();
  });

  it('has two radio groups of four and three items and one checkbox item', async () => {
    await render(<Harness />);
    await openWithKeyboard();

    const groups = page.getByRole('group').elements();
    expect(groups).toHaveLength(2);
    const radiosIn = (group: Element | undefined) =>
      Array.from(group?.querySelectorAll('[role="menuitemradio"]') ?? []).map(
        (radio) => radio.querySelector('.funnel-menu__label')?.textContent,
      );
    expect(radiosIn(groups[0])).toEqual(ITEM_ORDER.slice(0, 4));
    expect(radiosIn(groups[1])).toEqual(ITEM_ORDER.slice(4, 7));
    expect(page.getByRole('menuitemcheckbox').elements()).toHaveLength(1);
    expect(page.getByRole('menuitemradio').elements()).toHaveLength(7);
  });
});
