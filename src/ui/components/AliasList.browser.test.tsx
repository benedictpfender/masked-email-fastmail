import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { DEFAULT_SORT } from '../../core/list/sort';
import { buildListView } from '../../core/list/view';
import type { MaskedEmail } from '../../core/types';
import { makeAlias, rowFor } from '../testing/fixtures';
import { makePng } from '../testing/makePng';
import { AliasList } from './AliasList';
import type { RowActions, RowState } from './AliasRow';

const NOW = new Date('2026-11-12T12:00:00Z');
/** What the rows of these tests share besides their id and site. */
const LISTED: Partial<MaskedEmail> = { description: 'Receipts', lastMessageAt: null };
const ICON = makePng(16, 'rgb(200, 30, 30)');

/** Counts how often a row reads its alias's note, which only a render of that row does. */
function counted(alias: MaskedEmail, renders: Map<string, number>): MaskedEmail {
  let note = alias.description;
  return Object.defineProperty({ ...alias }, 'description', {
    enumerable: true,
    get() {
      renders.set(alias.id, (renders.get(alias.id) ?? 0) + 1);
      return note;
    },
    set(value: string) {
      note = value;
    },
  });
}

const noop = (): void => undefined;
const actions: RowActions = {
  onSwitch: noop,
  onDelete: noop,
  onDeleteAnyway: noop,
  onCancelDelete: noop,
  onUndo: noop,
  onUndoExpired: noop,
  onRestore: noop,
  onSaveNote: noop,
  onRetry: noop,
  onDismissFailure: noop,
  onUse: noop,
  onFadeEnd: noop,
};

const collapsed = { site: false, other: false };
const sortChipRef = { current: null };

const IDLE: RowState = {
  undo: false,
  confirming: false,
  failure: null,
  outlined: false,
  showSeq: 0,
};
/** The same object every time, like the rows hook's, so memoised rows can hold. */
const rowState = (): RowState => IDLE;

function List({
  aliases,
  icons,
  searchRef,
}: {
  aliases: readonly MaskedEmail[];
  icons: ReadonlyMap<string, string>;
  searchRef: React.RefObject<HTMLInputElement | null>;
}) {
  const [view] = useState(() =>
    buildListView({
      aliases,
      currentSite: null,
      filter: 'all',
      sort: DEFAULT_SORT,
      query: '',
      justCreatedId: null,
    }),
  );
  return (
    <AliasList
      view={view}
      sort={DEFAULT_SORT}
      icons={icons}
      now={NOW}
      query=""
      expandedId={null}
      onToggleExpand={noop}
      collapsed={collapsed}
      onToggleCollapse={noop}
      justCreatedId={null}
      copyFeedback={null}
      onCopy={noop}
      onToggleSortMenu={noop}
      sortChipRef={sortChipRef}
      rowState={rowState}
      actions={actions}
      searchRef={searchRef}
    />
  );
}

describe('AliasList site icons', () => {
  const searchRef = { current: null };

  it('gives each row the icon of its own site, and a row with no site none (R142)', async () => {
    const aliases = [
      makeAlias({ ...LISTED, id: 'gh1', forDomain: 'https://github.com' }),
      makeAlias({ ...LISTED, id: 'ex1', forDomain: 'https://example.org' }),
      makeAlias({ ...LISTED, id: 'none1', forDomain: '' }),
    ];
    const { container } = await render(
      <List aliases={aliases} icons={new Map([['github.com', ICON]])} searchRef={searchRef} />,
    );

    expect(
      rowFor(container, 'gh1@fastmail.com').querySelector('.site-tile img')?.getAttribute('src'),
    ).toBe(ICON);
    expect(rowFor(container, 'ex1@fastmail.com').querySelector('.site-tile img')).toBeNull();
    expect(rowFor(container, 'ex1@fastmail.com').querySelector('.site-tile')?.textContent).toBe(
      'E',
    );
    expect(rowFor(container, 'none1@fastmail.com').querySelector('.site-tile img')).toBeNull();
    expect(rowFor(container, 'none1@fastmail.com').querySelector('.site-tile')?.textContent).toBe(
      '@',
    );
  });

  it('an icon written for one site re-renders only that site’s rows', async () => {
    const renders = new Map<string, number>();
    const aliases = [
      counted(makeAlias({ ...LISTED, id: 'gh1', forDomain: 'https://github.com' }), renders),
      counted(makeAlias({ ...LISTED, id: 'gh2', forDomain: 'https://login.github.com' }), renders),
      counted(makeAlias({ ...LISTED, id: 'ex1', forDomain: 'https://example.org' }), renders),
      counted(makeAlias({ ...LISTED, id: 'ex2', forDomain: 'https://example.org' }), renders),
    ];
    const { container, rerender } = await render(
      <List aliases={aliases} icons={new Map()} searchRef={searchRef} />,
    );
    expect(renders.size).toBe(4);
    renders.clear();

    // A new Map, as useSiteIcons makes on every write to the stored icons.
    await rerender(
      <List aliases={aliases} icons={new Map([['github.com', ICON]])} searchRef={searchRef} />,
    );

    expect(
      rowFor(container, 'gh1@fastmail.com').querySelector('.site-tile img')?.getAttribute('src'),
    ).toBe(ICON);
    expect(
      rowFor(container, 'gh2@fastmail.com').querySelector('.site-tile img')?.getAttribute('src'),
    ).toBe(ICON);
    expect([...renders.keys()].toSorted()).toEqual(['gh1', 'gh2']);
  });
});
