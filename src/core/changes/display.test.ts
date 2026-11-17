import { describe, expect, it } from 'vitest';
import type { MaskedEmail } from '../types';
import type { Filter } from '../list/filter';
import { DEFAULT_SORT } from '../list/sort';
import { buildListView } from '../list/view';
import { alias as baseAlias } from '../testing/fixtures';
import { applyPatch, effectiveAliases, failureBar, rowView, satisfies } from './display';
import { initialRows, transition, type RowsState } from './rows';
import type { ChangeKind, ChangePatch, ChangeRecord, ChangeRecords } from './types';

const alias = (id: string, overrides: Partial<MaskedEmail> = {}): MaskedEmail =>
  baseAlias(id, { description: 'note', ...overrides });

function record(patch: ChangePatch, status: ChangeRecord['status'] = 'pending'): ChangeRecord {
  return { kind: 'note', patch, status, at: 1 };
}

describe('satisfies', () => {
  it('is true when every key in the patch equals the alias field', () => {
    expect(satisfies(alias('a'), { state: 'enabled', description: 'note' })).toBe(true);
  });

  it('is false when one key differs', () => {
    expect(satisfies(alias('a'), { state: 'enabled', description: 'other' })).toBe(false);
    expect(satisfies(alias('a'), { state: 'disabled' })).toBe(false);
  });

  it('is true for an empty patch', () => {
    expect(satisfies(alias('a'), {})).toBe(true);
  });

  it('compares an empty description', () => {
    expect(satisfies(alias('a', { description: '' }), { description: '' })).toBe(true);
  });
});

describe('applyPatch', () => {
  it('returns a new row with the patched fields', () => {
    const original = alias('a');
    const patched = applyPatch(original, { state: 'disabled' });
    expect(patched).not.toBe(original);
    expect(patched).toEqual({ ...original, state: 'disabled' });
  });

  it('leaves the original untouched', () => {
    const original = alias('a');
    applyPatch(original, { state: 'deleted', description: 'x' });
    expect(original).toEqual(alias('a'));
  });

  it('applies a description, including an empty one', () => {
    expect(applyPatch(alias('a'), { description: '' }).description).toBe('');
  });
});

describe('effectiveAliases (R104)', () => {
  it('returns the input array when nothing applies', () => {
    const aliases = [alias('a'), alias('b')];
    expect(effectiveAliases(aliases, {}, {})).toBe(aliases);
  });

  it('keeps the identity of untouched rows', () => {
    const aliases = [alias('a'), alias('b'), alias('c')];
    const result = effectiveAliases(aliases, {}, { b: { state: 'disabled' } });
    expect(result).not.toBe(aliases);
    expect(result[0]).toBe(aliases[0]);
    expect(result[1]).not.toBe(aliases[1]);
    expect(result[1]?.state).toBe('disabled');
    expect(result[2]).toBe(aliases[2]);
  });

  it('applies the patch of a pending record', () => {
    const aliases = [alias('a')];
    const records: ChangeRecords = { a: record({ description: 'new' }) };
    expect(effectiveAliases(aliases, records, {})[0]?.description).toBe('new');
  });

  it('lets the overlay win over a record', () => {
    const aliases = [alias('a')];
    const records: ChangeRecords = { a: record({ state: 'disabled' }) };
    const result = effectiveAliases(aliases, records, { a: { state: 'deleted' } });
    expect(result[0]?.state).toBe('deleted');
  });

  it('does not mix the record into an overlay row', () => {
    const aliases = [alias('a')];
    const records: ChangeRecords = { a: record({ description: 'from record' }) };
    const result = effectiveAliases(aliases, records, { a: { state: 'disabled' } });
    expect(result[0]).toEqual({ ...aliases[0], state: 'disabled' });
  });

  it('ignores a failed record', () => {
    const aliases = [alias('a')];
    const records: ChangeRecords = { a: record({ state: 'disabled' }, 'failed') };
    expect(effectiveAliases(aliases, records, {})).toBe(aliases);
  });

  it('ignores an id that is not in the list', () => {
    const aliases = [alias('a')];
    const records: ChangeRecords = { gone: record({ state: 'disabled' }) };
    expect(effectiveAliases(aliases, records, { other: { state: 'deleted' } })).toBe(aliases);
  });
});

function failedRecord(kind: ChangeKind, at = 1): ChangeRecord {
  return { kind, patch: {}, status: 'failed', at };
}

function rows(extra: Partial<RowsState> = {}): RowsState {
  return { ...initialRows(), ...extra };
}

describe('rowView', () => {
  const a = baseAlias('a');

  it.each([
    ['enable', 'Couldn’t enable'],
    ['disable', 'Couldn’t disable'],
    ['delete', 'Couldn’t delete'],
    ['note', 'Couldn’t save note'],
    ['restore', 'Couldn’t restore'],
    ['undo', 'Couldn’t undo'],
  ] as const)('shows the strip of a failed %s as “%s”', (kind, text) => {
    expect(rowView(rows({ shown: { a: failedRecord(kind) } }), a, {}).failure).toBe(text);
  });

  it('shows no strip without a copy, even for a failed record', () => {
    expect(rowView(rows(), a, { a: failedRecord('disable') }).failure).toBeNull();
  });

  it.each<[string, Partial<RowsState>, ChangeRecords]>([
    ['an overlay entry', { overlay: { a: { state: 'disabled' } } }, {}],
    ['a pending record', {}, { a: { ...failedRecord('note'), status: 'pending' } }],
  ])('hides the strip while a request is in flight: %s', (_, extra, records) => {
    const state = rows({ shown: { a: failedRecord('disable') }, ...extra });
    expect(rowView(state, a, records).failure).toBeNull();
  });

  it('brings the strip back when a Retry cannot be delivered', () => {
    const copy = rows({ shown: { a: failedRecord('note') } });
    const retried = transition(copy, { type: 'retry', id: 'a' }).state;
    expect(rowView(retried, a, {}).failure).toBeNull();
    const settled = transition(retried, { type: 'settled', id: 'a', patch: retried.overlay['a']! });
    expect(rowView(settled.state, a, {}).failure).toBe('Couldn’t save note');
  });

  it.each([
    ['deleted', true],
    ['enabled', false],
    ['disabled', false],
  ] as const)('shows the Undo bar for a %s row: %s', (state, undo) => {
    const view = rowView(rows({ undo: { a: 'enabled' } }), baseAlias('a', { state }), {});
    expect(view.undo).toBe(undo);
  });

  it('shows no Undo bar without an undo entry', () => {
    expect(rowView(rows(), baseAlias('a', { state: 'deleted' }), {}).undo).toBe(false);
  });

  it.each([
    ['a', true],
    ['b', false],
  ])('confirms only the row being asked about (%s)', (id, confirming) => {
    expect(rowView(rows({ confirmId: id }), a, {}).confirming).toBe(confirming);
  });

  it('outlines only the shown row and gives only it the Show count', () => {
    const state = rows({ outlined: 'a', showSeq: 3 });
    expect(rowView(state, a, {})).toEqual({
      undo: false,
      confirming: false,
      failure: null,
      outlined: true,
      showSeq: 3,
    });
    expect(rowView(state, baseAlias('b'), {})).toMatchObject({ outlined: false, showSeq: 0 });
  });
});

describe('failureBar', () => {
  const collapsedNone = { site: false, other: false };

  interface Input {
    shown: ChangeRecords;
    records?: ChangeRecords;
    aliases?: readonly MaskedEmail[];
    /** The aliases the list view is built from; by default none is rendered. */
    rendered?: readonly MaskedEmail[];
    filter?: Filter;
    overlay?: RowsState['overlay'];
    collapsed?: { site: boolean; other: boolean };
    closed?: readonly string[];
  }

  function bar(input: Input) {
    const aliases = input.aliases ?? Object.keys(input.shown).map((id) => baseAlias(id));
    const view = buildListView({
      aliases: input.rendered ?? [],
      currentSite: null,
      filter: input.filter ?? 'all',
      sort: DEFAULT_SORT,
      query: '',
      justCreatedId: null,
    });
    return failureBar({
      state: rows({ shown: input.shown, overlay: input.overlay ?? {} }),
      records: input.records ?? {},
      aliases,
      view,
      collapsed: input.collapsed ?? collapsedNone,
      closed: input.closed ?? [],
    });
  }

  it('is null when no failure is shown', () => {
    expect(bar({ shown: {} })).toBeNull();
  });

  it('lists a copy whose row is not rendered', () => {
    expect(bar({ shown: { a: failedRecord('disable') } })?.ids).toEqual(['a']);
  });

  it('leaves out a copy whose row is rendered, which shows its strip', () => {
    const a = baseAlias('a');
    expect(bar({ shown: { a: failedRecord('disable') }, rendered: [a] })).toBeNull();
  });

  it('lists a copy whose row the filter hides', () => {
    const a = baseAlias('a');
    expect(
      bar({ shown: { a: failedRecord('disable') }, rendered: [a], filter: 'disabled' })?.ids,
    ).toEqual(['a']);
  });

  it('lists a copy of a Deleted row under All', () => {
    const a = baseAlias('a', { state: 'deleted' });
    const shown = { a: failedRecord('restore') };
    expect(bar({ shown, aliases: [a], rendered: [a] })?.ids).toEqual(['a']);
  });

  it('lists a copy whose row is in a collapsed group', () => {
    const a = baseAlias('a');
    const shown = { a: failedRecord('disable') };
    expect(bar({ shown, rendered: [a], collapsed: { site: false, other: true } })?.ids).toEqual([
      'a',
    ]);
  });

  it.each<[string, Partial<Input>]>([
    ['an overlay entry', { overlay: { a: { state: 'disabled' } } }],
    ['a pending record', { records: { a: { ...failedRecord('note'), status: 'pending' } } }],
  ])('leaves out a copy with a request in flight: %s', (_, extra) => {
    expect(
      bar({ shown: { a: failedRecord('disable'), b: failedRecord('note') }, ...extra })?.ids,
    ).toEqual(['b']);
  });

  it.each<[string, readonly string[], readonly string[]]>([
    ['leaves out a copy whose id@at was in a closed bar', ['a@1'], ['b']],
    ['lists a newer failure of an alias whose older one was closed', ['a@0'], ['a', 'b']],
  ])('%s', (_, closed, ids) => {
    const shown = { a: failedRecord('disable', 1), b: failedRecord('note', 2) };
    expect(bar({ shown, closed })?.ids).toEqual(ids);
  });

  it('leaves out a copy whose alias is not cached', () => {
    const shown = { a: failedRecord('disable'), b: failedRecord('note') };
    expect(bar({ shown, aliases: [baseAlias('b')] })?.ids).toEqual(['b']);
  });

  it('reads “Couldn’t restore github.x7p2q” for one failure', () => {
    const result = bar({
      shown: { a: failedRecord('restore') },
      aliases: [baseAlias('a', { email: 'github.x7p2q@fastmail.com' })],
    });
    expect(result?.text).toBe('Couldn’t restore github.x7p2q');
  });

  it('reads “2 changes didn’t save” for two', () => {
    expect(bar({ shown: { a: failedRecord('disable'), b: failedRecord('delete') } })?.text).toBe(
      '2 changes didn’t save',
    );
  });

  it('orders the ids by at, then id', () => {
    const shown = {
      c: failedRecord('note', 5),
      b: failedRecord('note', 7),
      a: failedRecord('note', 7),
    };
    expect(bar({ shown })?.ids).toEqual(['c', 'a', 'b']);
  });

  it('changes its key when an id or its at changes', () => {
    const base = bar({ shown: { a: failedRecord('note', 1), b: failedRecord('note', 2) } })?.key;
    expect(base).toBe('a@1|b@2');
    expect(
      bar({ shown: { a: failedRecord('note', 3), b: failedRecord('note', 2) } })?.key,
    ).not.toBe(base);
    expect(
      bar({ shown: { a: failedRecord('note', 1), c: failedRecord('note', 2) } })?.key,
    ).not.toBe(base);
    expect(bar({ shown: { a: failedRecord('note', 1) } })?.key).not.toBe(base);
  });
});
