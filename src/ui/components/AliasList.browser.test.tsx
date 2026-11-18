import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import type { RowState } from '../../core/changes/display';
import { DEFAULT_SORT } from '../../core/list/sort';
import { buildListView } from '../../core/list/view';
import type { MaskedEmail } from '../../core/types';
import { makeAlias, rowOf } from '../testing/fixtures';
import { makePng } from '../testing/makePng';
import { AliasList } from './AliasList';
import type { RowActions } from './AliasRow';

const NOW = new Date('2026-11-12T12:00:00Z');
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
/** A fresh object every time, like the rows hook's: a row's memo compares it by content. */
const rowState = (): RowState => ({ ...IDLE });

function List({
  aliases,
  icons,
  searchRef,
  undoId = null,
}: {
  aliases: readonly MaskedEmail[];
  icons: ReadonlyMap<string, string>;
  searchRef: React.RefObject<HTMLInputElement | null>;
  /** The alias shown as its Undo bar. */
  undoId?: string | null;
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
      rowState={(id) => ({ ...rowState(), undo: id === undoId })}
      actions={actions}
      searchRef={searchRef}
    />
  );
}

describe('AliasList site icons', () => {
  const searchRef = { current: null };

  it('gives each row the icon of its own site, and a row with no site none (R142)', async () => {
    const aliases = [
      makeAlias({ id: 'gh1', forDomain: 'https://github.com' }),
      makeAlias({ id: 'ex1', forDomain: 'https://example.org' }),
      makeAlias({ id: 'none1', forDomain: '' }),
    ];
    await render(
      <List aliases={aliases} icons={new Map([['github.com', ICON]])} searchRef={searchRef} />,
    );

    expect(rowOf('gh1').querySelector('.site-tile img')?.getAttribute('src')).toBe(ICON);
    expect(rowOf('ex1').querySelector('.site-tile img')).toBeNull();
    expect(rowOf('ex1').querySelector('.site-tile')?.textContent).toBe('E');
    expect(rowOf('none1').querySelector('.site-tile img')).toBeNull();
    expect(rowOf('none1').querySelector('.site-tile')?.textContent).toBe('@');
  });

  it('an icon written for one site re-renders only that site’s rows', async () => {
    const renders = new Map<string, number>();
    const aliases = [
      counted(makeAlias({ id: 'gh1', forDomain: 'https://github.com' }), renders),
      counted(makeAlias({ id: 'gh2', forDomain: 'https://login.github.com' }), renders),
      counted(makeAlias({ id: 'ex1', forDomain: 'https://example.org' }), renders),
      counted(makeAlias({ id: 'ex2', forDomain: 'https://example.org' }), renders),
    ];
    const { rerender } = await render(
      <List aliases={aliases} icons={new Map()} searchRef={searchRef} />,
    );
    expect(renders.size).toBe(4);
    renders.clear();

    // A new Map, as useSiteIcons makes on every write to the stored icons.
    await rerender(
      <List aliases={aliases} icons={new Map([['github.com', ICON]])} searchRef={searchRef} />,
    );

    expect(rowOf('gh1').querySelector('.site-tile img')?.getAttribute('src')).toBe(ICON);
    expect(rowOf('gh2').querySelector('.site-tile img')?.getAttribute('src')).toBe(ICON);
    expect([...renders.keys()].toSorted()).toEqual(['gh1', 'gh2']);
  });
});

describe('AliasList layout', () => {
  const searchRef = { current: null };

  it('keeps an Undo bar with a long address inside the list, as wide as the other rows', async () => {
    const long = 'a.very.long.alias.prefix_that_never_fits.abcde@fastmail.com';
    const aliases = [
      makeAlias({ id: 'long1', email: long, forDomain: '' }),
      makeAlias({ id: 'short1', forDomain: '' }),
    ];
    await render(<List aliases={aliases} icons={new Map()} searchRef={searchRef} undoId="long1" />);

    const list = document.querySelector<HTMLElement>('.alias-list__rows');
    if (!list) throw new Error('No .alias-list__rows rendered');
    const undo = rowOf('long1').getBoundingClientRect();
    expect(undo.width).toBe(rowOf('short1').getBoundingClientRect().width);
    expect(undo.right).toBeLessThanOrEqual(list.getBoundingClientRect().right);
  });
});
