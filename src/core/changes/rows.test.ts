import { describe, expect, it } from 'vitest';
import type { MaskedEmail } from '../types';
import { alias } from '../testing/fixtures';
import { initialRows, transition, type RowsEvent, type RowsResult, type RowsState } from './rows';
import type { ChangeKind, ChangePatch, ChangeRecord, ChangeRecords } from './types';

const NOW = Date.parse('2026-11-12T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const RECENT = new Date(NOW - DAY).toISOString();
const OLD = new Date(NOW - 30 * DAY).toISOString();

function failed(kind: ChangeKind, patch: ChangePatch, at = 1): ChangeRecord {
  return { kind, patch, status: 'failed', at };
}

function pending(kind: ChangeKind, patch: ChangePatch, at = 1): ChangeRecord {
  return { kind, patch, status: 'pending', at };
}

/** Applies the events in order and returns the final result. */
function run(events: RowsEvent[], from: RowsState = initialRows()): RowsResult {
  let result: RowsResult = { state: from, request: null, dismiss: [] };
  for (const event of events) result = transition(result.state, event);
  return result;
}

/** A state whose failure copies are `shown`, as `recordsChanged` leaves it. */
function withCopies(shown: ChangeRecords, from: RowsState = initialRows()): RowsState {
  const keys = Object.entries(shown).map(([id, record]) => `${id}@${record.at}`);
  return { ...from, shown, handled: [...from.handled, ...keys] };
}

const sw = (id: string, state: MaskedEmail['state']): RowsEvent => ({ type: 'switch', id, state });
const del = (id: string, state: MaskedEmail['state'], lastMessageAt: string | null): RowsEvent => ({
  type: 'delete',
  id,
  state,
  lastMessageAt,
  now: NOW,
});
const note = (id: string, value: string, current = ''): RowsEvent => ({
  type: 'saveNote',
  id,
  current,
  value,
});
const idle = (state: RowsState): RowsResult => ({ state, request: null, dismiss: [] });
const changed = (records: ChangeRecords, aliases: readonly MaskedEmail[]): RowsEvent => ({
  type: 'recordsChanged',
  records,
  aliases,
});

describe('switch', () => {
  it.each([
    ['enabled', 'disable', 'disabled'],
    ['disabled', 'enable', 'enabled'],
  ] as const)('sends from a %s row: %s, and shows %s at once', (from, kind, to) => {
    const { state, request, dismiss } = run([sw('a', from)]);
    expect(request).toEqual({ id: 'a', kind, patch: { state: to } });
    expect(dismiss).toEqual([]);
    expect(state.overlay).toEqual({ a: { state: to } });
  });

  it('holds the row', () => {
    expect(run([sw('a', 'enabled')]).state.held).toEqual(['a']);
  });

  it.each(['deleted', 'pending'] as const)('is ignored on a %s row', (row) => {
    const start = initialRows();
    const result = transition(start, sw('a', row));
    expect(result).toEqual({ state: start, request: null, dismiss: [] });
    expect(result.state).toBe(start);
  });

  it('gives the overlay a new patch object on a second switch of the same alias', () => {
    const first = run([sw('a', 'enabled')]).state;
    const { state, request } = transition(first, sw('a', 'disabled'));
    expect(request).toEqual({ id: 'a', kind: 'enable', patch: { state: 'enabled' } });
    expect(state.overlay['a']).toEqual({ state: 'enabled' });
    expect(state.overlay['a']).not.toBe(first.overlay['a']);
    expect(state.held).toEqual(['a']);
  });

  it('gives different aliases their own overlay entries', () => {
    const { state } = run([sw('a', 'enabled'), sw('b', 'disabled')]);
    expect(state.overlay).toEqual({ a: { state: 'disabled' }, b: { state: 'enabled' } });
    expect(state.held).toEqual(['a', 'b']);
  });

  it('keeps the failure copy, which the overlay then hides', () => {
    const copy = failed('disable', { state: 'disabled' });
    const { state } = run([sw('a', 'enabled')], withCopies({ a: copy }));
    expect(state.shown).toEqual({ a: copy });
  });
});

describe('delete', () => {
  it('asks for confirmation for an alias with recent mail and sends nothing', () => {
    const { state, request, dismiss } = run([del('a', 'enabled', RECENT)]);
    expect(state.confirmId).toBe('a');
    expect(request).toBeNull();
    expect(dismiss).toEqual([]);
    expect(state.overlay).toEqual({});
    expect(state.undo).toEqual({});
    expect(state.held).toEqual([]);
  });

  it.each([
    ['does not parse', 'garbage'],
    ['lies in the future', new Date(NOW + DAY).toISOString()],
  ])('asks for an alias whose mail date %s', (_, date) => {
    expect(run([del('a', 'enabled', date)]).state.confirmId).toBe('a');
  });

  it('deletes a quiet alias at once: request, overlay, undo state and hold', () => {
    const { state, request } = run([del('a', 'enabled', OLD)]);
    expect(request).toEqual({ id: 'a', kind: 'delete', patch: { state: 'deleted' } });
    expect(state.overlay).toEqual({ a: { state: 'deleted' } });
    expect(state.undo).toEqual({ a: 'enabled' });
    expect(state.held).toEqual(['a']);
    expect(state.confirmId).toBeNull();
  });

  it('treats an alias with no mail as quiet', () => {
    expect(run([del('a', 'enabled', null)]).request?.kind).toBe('delete');
  });

  it('records disabled as the state to restore for a disabled alias', () => {
    expect(run([del('a', 'disabled', null)]).state.undo).toEqual({ a: 'disabled' });
  });

  it.each(['deleted', 'pending'] as const)('is ignored on a %s row', (row) => {
    const start = initialRows();
    const result = transition(start, del('a', row, null));
    expect(result.state).toBe(start);
    expect(result.request).toBeNull();
  });

  it('moves the confirmation to another alias', () => {
    const { state } = run([del('a', 'enabled', RECENT), del('b', 'enabled', RECENT)]);
    expect(state.confirmId).toBe('b');
  });

  it('keeps the same state when the confirmation is already open for that alias', () => {
    const open = run([del('a', 'enabled', RECENT)]).state;
    expect(transition(open, del('a', 'enabled', RECENT)).state).toBe(open);
  });
});

describe('cancelDelete and deleteAnyway', () => {
  it('cancelDelete closes the confirmation and sends nothing', () => {
    const { state, request } = run([del('a', 'enabled', RECENT), { type: 'cancelDelete' }]);
    expect(state.confirmId).toBeNull();
    expect(request).toBeNull();
    expect(state.held).toEqual([]);
  });

  it('cancelDelete without a confirmation changes nothing', () => {
    const start = initialRows();
    expect(transition(start, { type: 'cancelDelete' }).state).toBe(start);
  });

  it('deleteAnyway sends delete, records the previous state, holds the row and closes the confirmation', () => {
    const { state, request } = run([
      del('a', 'disabled', RECENT),
      { type: 'deleteAnyway', id: 'a', state: 'disabled' },
    ]);
    expect(request).toEqual({ id: 'a', kind: 'delete', patch: { state: 'deleted' } });
    expect(state.undo).toEqual({ a: 'disabled' });
    expect(state.held).toEqual(['a']);
    expect(state.confirmId).toBeNull();
    expect(state.overlay).toEqual({ a: { state: 'deleted' } });
  });

  it('deleteAnyway is ignored when that alias is not the one being confirmed', () => {
    const start = initialRows();
    const result = transition(start, { type: 'deleteAnyway', id: 'a', state: 'enabled' });
    expect(result.state).toBe(start);
    expect(result.request).toBeNull();
    const other = run([
      del('b', 'enabled', RECENT),
      { type: 'deleteAnyway', id: 'a', state: 'enabled' },
    ]);
    expect(other.request).toBeNull();
    expect(other.state.confirmId).toBe('b');
  });
});

describe('the confirmation and the other events', () => {
  const open = run([del('c', 'enabled', RECENT)]).state;
  const copy = withCopies({ a: failed('note', { description: 'x' }) }, open);

  it.each<[string, RowsEvent, RowsState]>([
    ['switch', sw('a', 'enabled'), open],
    ['switch on a deleted row, which sends nothing', sw('a', 'deleted'), open],
    ['restore', { type: 'restore', id: 'a' }, open],
    ['saveNote', note('a', 'x'), open],
    ['saveNote of an unchanged note, which sends nothing', note('a', 'x', 'x'), open],
    ['retry', { type: 'retry', id: 'a' }, copy],
    ['retry without a copy, which sends nothing', { type: 'retry', id: 'a' }, open],
    ['rowUsed', { type: 'rowUsed', id: 'a' }, open],
  ])('%s closes it', (_, event, from) => {
    expect(transition(from, event).state.confirmId).toBeNull();
  });

  it.each<[string, RowsEvent, RowsState]>([
    ['undo', { type: 'undo', id: 'a' }, { ...open, undo: { a: 'enabled' } }],
    ['undoExpired', { type: 'undoExpired', id: 'a' }, { ...open, undo: { a: 'enabled' } }],
    ['dismissFailure', { type: 'dismissFailure', id: 'a' }, copy],
  ])('%s leaves it open', (_, event, from) => {
    expect(transition(from, event).state.confirmId).toBe('c');
  });
});

describe('the overlay while an older request for the alias is in flight (R104)', () => {
  it('keeps the switch when a note is saved after it', () => {
    const { state, request } = run([sw('a', 'enabled'), note('a', 'hello')]);
    expect(request).toEqual({ id: 'a', kind: 'note', patch: { description: 'hello' } });
    expect(state.overlay).toEqual({ a: { state: 'disabled', description: 'hello' } });
  });

  it('keeps the note when the switch is flipped after it', () => {
    const { state, request } = run([note('a', 'hello'), sw('a', 'enabled')]);
    expect(request).toEqual({ id: 'a', kind: 'disable', patch: { state: 'disabled' } });
    expect(state.overlay).toEqual({ a: { description: 'hello', state: 'disabled' } });
  });

  it('lets the newer value win per field', () => {
    const { state } = run([note('a', 'one'), sw('a', 'enabled'), note('a', 'two')]);
    expect(state.overlay).toEqual({ a: { description: 'two', state: 'disabled' } });
  });

  it('keeps the merged entry when the reply to the older request arrives', () => {
    const first = run([sw('a', 'enabled')]).state;
    const second = transition(first, note('a', 'hello')).state;
    const { state } = transition(second, { type: 'settled', id: 'a', patch: first.overlay['a']! });
    expect(state.overlay).toEqual({ a: { state: 'disabled', description: 'hello' } });
  });

  it('drops the merged entry when the reply to the newest request arrives', () => {
    const first = run([sw('a', 'enabled')]).state;
    const second = transition(first, note('a', 'hello')).state;
    const older = transition(second, { type: 'settled', id: 'a', patch: first.overlay['a']! });
    const { state } = transition(older.state, {
      type: 'settled',
      id: 'a',
      patch: second.overlay['a']!,
    });
    expect(state.overlay).toEqual({});
  });

  it('does not carry another alias’s patch over', () => {
    const { state } = run([sw('a', 'enabled'), note('b', 'hello')]);
    expect(state.overlay).toEqual({ a: { state: 'disabled' }, b: { description: 'hello' } });
  });

  it('shows the undone state, not the deleted one, after an undo of a delete in flight', () => {
    const deleted = run([del('a', 'enabled', OLD)]).state;
    const undone = transition(deleted, { type: 'undo', id: 'a' }).state;
    const { state } = transition(undone, {
      type: 'settled',
      id: 'a',
      patch: deleted.overlay['a']!,
    });
    expect(state.overlay).toEqual({ a: { state: 'enabled' } });
  });

  it('keeps a note saved before a delete and shows the row deleted', () => {
    const { state } = run([note('a', 'hello'), del('a', 'enabled', OLD)]);
    expect(state.overlay).toEqual({ a: { description: 'hello', state: 'deleted' } });
  });
});

describe('settled', () => {
  it('drops the overlay entry when it is the patch that was sent', () => {
    const sent = run([sw('a', 'enabled')]).state;
    const { state, request, dismiss } = transition(sent, {
      type: 'settled',
      id: 'a',
      patch: sent.overlay['a']!,
    });
    expect(state.overlay).toEqual({});
    expect(request).toBeNull();
    expect(dismiss).toEqual([]);
  });

  it('keeps the row held after the reply', () => {
    const sent = run([sw('a', 'enabled')]).state;
    const { state } = transition(sent, { type: 'settled', id: 'a', patch: sent.overlay['a']! });
    expect(state.held).toEqual(['a']);
  });

  it('leaves the new entry when the older patch settles after a second switch', () => {
    const first = run([sw('a', 'enabled')]).state;
    const second = transition(first, sw('a', 'disabled')).state;
    const { state } = transition(second, { type: 'settled', id: 'a', patch: first.overlay['a']! });
    expect(state).toBe(second);
    expect(state.overlay).toEqual({ a: { state: 'enabled' } });
  });

  it('compares the patch object, not its contents', () => {
    const sent = run([sw('a', 'enabled')]).state;
    const result = transition(sent, { type: 'settled', id: 'a', patch: { state: 'disabled' } });
    expect(result.state).toBe(sent);
  });

  it('changes nothing for an alias with no entry', () => {
    const start = initialRows();
    expect(transition(start, { type: 'settled', id: 'a', patch: {} }).state).toBe(start);
  });
});

describe('undo', () => {
  it('sends undo with the remembered state even while the delete is still queued', () => {
    const deleted = run([del('a', 'disabled', OLD)]).state;
    const { state, request } = transition(deleted, { type: 'undo', id: 'a' });
    expect(request).toEqual({ id: 'a', kind: 'undo', patch: { state: 'disabled' } });
    expect(state.overlay).toEqual({ a: { state: 'disabled' } });
  });

  it('removes the bar at once but keeps the row held', () => {
    const { state } = run([del('a', 'enabled', OLD), { type: 'undo', id: 'a' }]);
    expect(state.undo).toEqual({});
    expect(state.held).toEqual(['a']);
  });

  it('is ignored for an alias with no bar', () => {
    const start = initialRows();
    const result = transition(start, { type: 'undo', id: 'a' });
    expect(result.state).toBe(start);
    expect(result.request).toBeNull();
  });

  it('leaves the old delete reply from clearing the undo overlay', () => {
    const deleted = run([del('a', 'enabled', OLD)]).state;
    const undone = transition(deleted, { type: 'undo', id: 'a' }).state;
    const { state } = transition(undone, {
      type: 'settled',
      id: 'a',
      patch: deleted.overlay['a']!,
    });
    expect(state.overlay).toEqual({ a: { state: 'enabled' } });
  });
});

describe('undoExpired', () => {
  it('removes the bar and releases the row at once', () => {
    const { state, request } = run([del('a', 'enabled', OLD), { type: 'undoExpired', id: 'a' }]);
    expect(state.undo).toEqual({});
    expect(state.held).toEqual([]);
    expect(request).toBeNull();
  });

  it('keeps the overlay for the delete still in flight', () => {
    const { state } = run([del('a', 'enabled', OLD), { type: 'undoExpired', id: 'a' }]);
    expect(state.overlay).toEqual({ a: { state: 'deleted' } });
  });

  it('releases only that row', () => {
    const { state } = run([
      sw('b', 'enabled'),
      del('a', 'enabled', OLD),
      { type: 'undoExpired', id: 'a' },
    ]);
    expect(state.held).toEqual(['b']);
  });

  it('is ignored for an alias with no bar', () => {
    const held = run([sw('a', 'enabled')]).state;
    expect(transition(held, { type: 'undoExpired', id: 'a' }).state).toBe(held);
  });
});

describe('restore', () => {
  it('sends restore (enabled), shows it at once and holds the row', () => {
    const { state, request } = run([{ type: 'restore', id: 'a' }]);
    expect(request).toEqual({ id: 'a', kind: 'restore', patch: { state: 'enabled' } });
    expect(state.overlay).toEqual({ a: { state: 'enabled' } });
    expect(state.held).toEqual(['a']);
  });
});

describe('saveNote', () => {
  it('trims the value and sends it', () => {
    const { state, request } = run([note('a', '  new note  ', 'old')]);
    expect(request).toEqual({ id: 'a', kind: 'note', patch: { description: 'new note' } });
    expect(state.overlay).toEqual({ a: { description: 'new note' } });
    expect(state.held).toEqual(['a']);
  });

  it('sends nothing for an unchanged note', () => {
    const start = initialRows();
    const result = transition(start, note('a', 'same', 'same'));
    expect(result).toEqual({ state: start, request: null, dismiss: [] });
    expect(result.state).toBe(start);
  });

  it.each([
    ['only whitespace differs', 'same', '  same '],
    ['the note to clear is already empty', '', '  '],
  ])('sends nothing when %s', (_, current, value) => {
    expect(run([note('a', value, current)]).request).toBeNull();
  });

  it('sends an empty note to clear it', () => {
    const { request } = run([note('a', '   ', 'old')]);
    expect(request).toEqual({ id: 'a', kind: 'note', patch: { description: '' } });
  });
});

describe('retry', () => {
  it('resends the copy’s kind and patch as a new request and holds the row', () => {
    const from = withCopies({ a: failed('note', { description: 'x' }) });
    const { state, request } = transition(from, { type: 'retry', id: 'a' });
    expect(request).toEqual({ id: 'a', kind: 'note', patch: { description: 'x' } });
    expect(state.overlay).toEqual({ a: { description: 'x' } });
    expect(state.held).toEqual(['a']);
  });

  it('resends a failed delete without touching the Undo bar state', () => {
    const from = withCopies({ a: failed('delete', { state: 'deleted' }) });
    const { request, state } = transition(from, { type: 'retry', id: 'a' });
    expect(request).toEqual({ id: 'a', kind: 'delete', patch: { state: 'deleted' } });
    expect(state.undo).toEqual({});
  });

  it('keeps the copy, so the strip comes back if the retry cannot be delivered', () => {
    const copy = failed('note', { description: 'x' });
    const { state } = transition(withCopies({ a: copy }), { type: 'retry', id: 'a' });
    expect(state.shown).toEqual({ a: copy });
  });

  it('is ignored without a copy', () => {
    const start = withCopies({ b: failed('note', { description: 'x' }) });
    const result = transition(start, { type: 'retry', id: 'a' });
    expect(result.request).toBeNull();
    expect(result.state).toBe(start);
  });
});

describe('dismissFailure and rowUsed', () => {
  const copies = withCopies({
    a: failed('disable', { state: 'disabled' }),
    b: failed('note', { description: 'x' }),
  });

  it.each(['dismissFailure', 'rowUsed'] as const)(
    '%s drops the copy and sends no dismiss',
    (type) => {
      const { state, request, dismiss } = transition(copies, { type, id: 'a' });
      expect(state.shown).toEqual({ b: copies.shown['b'] });
      expect(dismiss).toEqual([]);
      expect(request).toBeNull();
    },
  );

  it.each(['dismissFailure', 'rowUsed'] as const)(
    '%s on a row without a copy returns the same state',
    (type) => {
      const result = transition(copies, { type, id: 'zzz' });
      expect(result).toEqual({ state: copies, request: null, dismiss: [] });
      expect(result.state).toBe(copies);
    },
  );
});

describe('recordsChanged', () => {
  const a = alias('a');
  const b = alias('b');

  it('copies a new failed record and dismisses it', () => {
    const record = failed('disable', { state: 'disabled' });
    const { state, request, dismiss } = transition(initialRows(), changed({ a: record }, [a]));
    expect(state.shown).toEqual({ a: record });
    expect(dismiss).toEqual(['a']);
    expect(request).toBeNull();
  });

  it('copies and dismisses every new failure at once, and no pending record', () => {
    const records = {
      a: failed('disable', { state: 'disabled' }),
      b: failed('note', { description: 'x' }),
      c: pending('enable', { state: 'enabled' }),
    };
    const { state, dismiss } = transition(initialRows(), changed(records, [a, b, alias('c')]));
    expect(Object.keys(state.shown)).toEqual(['a', 'b']);
    expect(dismiss).toEqual(['a', 'b']);
  });

  it('ignores a record whose id@at it already holds', () => {
    const record = failed('disable', { state: 'disabled' });
    const from = withCopies({ a: record });
    const result = transition(from, changed({ a: { ...record } }, [a]));
    expect(result.state).toBe(from);
    expect(result.dismiss).toEqual([]);
  });

  it('replaces the copy with a record of a new at and dismisses it again', () => {
    const from = withCopies({ a: failed('disable', { state: 'disabled' }, 1) });
    const newer = failed('note', { description: 'x' }, 2);
    const { state, dismiss } = transition(from, changed({ a: newer }, [a]));
    expect(state.shown).toEqual({ a: newer });
    expect(dismiss).toEqual(['a']);
  });

  it('copies a new failure for the alias after its copy was dropped', () => {
    const dropped = transition(withCopies({ a: failed('disable', { state: 'disabled' }, 3) }), {
      type: 'dismissFailure',
      id: 'a',
    });
    const newer = failed('disable', { state: 'disabled' }, 4);
    const { state, dismiss } = transition(dropped.state, changed({ a: newer }, [a]));
    expect(state.shown).toEqual({ a: newer });
    expect(dismiss).toEqual(['a']);
  });

  it.each<[string, RowsEvent]>([
    ['its strip was dismissed', { type: 'dismissFailure', id: 'a' }],
    ['its row was used', { type: 'rowUsed', id: 'a' }],
    ['the view changed', { type: 'viewChanged', keep: [] }],
  ])('never copies the same id@at again after %s', (_, drop) => {
    const record = failed('disable', { state: 'disabled' }, 3);
    const copied = transition(initialRows(), changed({ a: record }, [a])).state;
    const dropped = transition(copied, drop).state;
    const result = transition(dropped, changed({ a: { ...record } }, [a]));
    expect(result.state).toBe(dropped);
    expect(result.dismiss).toEqual([]);
  });

  it('dismisses a failure the cache already satisfies and keeps no copy of it', () => {
    const record = failed('disable', { state: 'disabled' });
    const { state, dismiss } = transition(
      initialRows(),
      changed({ a: record }, [alias('a', { state: 'disabled' })]),
    );
    expect(state.shown).toEqual({});
    expect(dismiss).toEqual(['a']);
  });

  it('copies a failure only once its alias has no request in flight in the popup', () => {
    const record = failed('disable', { state: 'disabled' });
    const sent = run([sw('a', 'enabled')]).state;
    expect(transition(sent, changed({ a: record }, [a]))).toEqual(idle(sent));
    const replied = transition(sent, { type: 'settled', id: 'a', patch: sent.overlay['a']! });
    const { state, dismiss } = transition(replied.state, changed({ a: record }, [a]));
    expect(state.shown).toEqual({ a: record });
    expect(dismiss).toEqual(['a']);
  });

  it('does not copy or dismiss a failure whose alias is not cached', () => {
    const start = initialRows();
    const result = transition(start, changed({ a: failed('disable', {}) }, [b]));
    expect(result.state).toBe(start);
    expect(result.dismiss).toEqual([]);
  });

  it.each<[string, ChangeRecords, readonly MaskedEmail[]]>([
    [
      'a newer change for the alias is pending',
      { a: pending('enable', { state: 'enabled' }) },
      [a, b],
    ],
    ['the change landed: the cache holds its patch', {}, [alias('a', { state: 'disabled' }), b]],
    ['its alias left the cache', {}, [b]],
  ])('drops the copy when %s', (_, records, aliases) => {
    const from = withCopies({
      a: failed('disable', { state: 'disabled' }),
      b: failed('note', { description: 'x' }),
    });
    const { state, dismiss } = transition(from, changed(records, aliases));
    expect(state.shown).toEqual({ b: from.shown['b'] });
    expect(dismiss).toEqual([]);
  });

  it('returns the same state object when nothing changes', () => {
    const from = withCopies({ a: failed('disable', { state: 'disabled' }) });
    const result = transition(from, changed({}, [a]));
    expect(result).toEqual({ state: from, request: null, dismiss: [] });
    expect(result.state).toBe(from);
    const empty = initialRows();
    expect(transition(empty, changed({}, [])).state).toBe(empty);
  });
});

describe('viewChanged', () => {
  it('empties undo, confirmId, held and outlined, keeps only the kept copies, and dismisses nothing', () => {
    const busy = run([
      sw('x', 'enabled'),
      del('y', 'enabled', OLD),
      del('z', 'enabled', RECENT),
    ]).state;
    const from: RowsState = {
      ...busy,
      outlined: 'x',
      shown: {
        a: failed('disable', { state: 'disabled' }),
        b: failed('delete', { state: 'deleted' }),
      },
    };
    const { state, request, dismiss } = transition(from, { type: 'viewChanged', keep: ['b'] });
    expect(state.undo).toEqual({});
    expect(state.confirmId).toBeNull();
    expect(state.held).toEqual([]);
    expect(state.outlined).toBeNull();
    expect(state.shown).toEqual({ b: from.shown['b'] });
    expect(request).toBeNull();
    expect(dismiss).toEqual([]);
  });

  it('keeps the overlay and the Show count', () => {
    const busy = { ...run([sw('x', 'enabled')]).state, showSeq: 4 };
    const { state } = transition(busy, { type: 'viewChanged', keep: [] });
    expect(state.overlay).toBe(busy.overlay);
    expect(state.showSeq).toBe(4);
  });

  it('returns the same state object when there is nothing to release', () => {
    const quiet = withCopies({ a: failed('disable', {}) }, run([sw('x', 'enabled')]).state);
    const settled = { ...quiet, held: [] };
    expect(transition(settled, { type: 'viewChanged', keep: ['a'] }).state).toBe(settled);
  });
});

describe('showRow', () => {
  it('holds only that row, clears undo and confirm, outlines it and sends nothing', () => {
    const busy = run([
      sw('x', 'enabled'),
      del('w', 'enabled', OLD),
      del('y', 'enabled', RECENT),
    ]).state;
    expect(busy.confirmId).toBe('y');
    expect(Object.keys(busy.undo)).toEqual(['w']);
    const copies = withCopies({ q: failed('note', {}) }, busy);
    const { state, request, dismiss } = transition(copies, { type: 'showRow', id: 'a' });
    expect(state.held).toEqual(['a']);
    expect(state.undo).toEqual({});
    expect(state.confirmId).toBeNull();
    expect(state.outlined).toBe('a');
    expect(state.shown).toBe(copies.shown);
    expect(state.overlay).toEqual(busy.overlay);
    expect(request).toBeNull();
    expect(dismiss).toEqual([]);
  });
});

describe('showRow repeated', () => {
  it('counts every Show, also for the row that is already outlined', () => {
    const first = transition(initialRows(), { type: 'showRow', id: 'a' }).state;
    const again = transition(first, { type: 'showRow', id: 'a' }).state;
    const other = transition(again, { type: 'showRow', id: 'b' }).state;
    expect([first.showSeq, again.showSeq, other.showSeq]).toEqual([1, 2, 3]);
    expect(again.outlined).toBe('a');
  });
});

describe('released', () => {
  it('removes the id from held', () => {
    const { state, request, dismiss } = transition(
      { ...initialRows(), held: ['a', 'b'] },
      { type: 'released', id: 'a' },
    );
    expect(state.held).toEqual(['b']);
    expect(request).toBeNull();
    expect(dismiss).toEqual([]);
  });

  it('returns the same state object when the id is not held', () => {
    const start = { ...initialRows(), held: ['b'] };
    expect(transition(start, { type: 'released', id: 'a' }).state).toBe(start);
  });
});

describe('outlined', () => {
  const outlinedA = withCopies(
    { a: failed('disable', { state: 'disabled' }) },
    { ...initialRows(), outlined: 'a' },
  );

  it.each<[string, RowsEvent, RowsState]>([
    ['the row is used', { type: 'rowUsed', id: 'a' }, outlinedA],
    ['the row is used and has no copy', { type: 'rowUsed', id: 'a' }, { ...outlinedA, shown: {} }],
    ['the strip is dismissed', { type: 'dismissFailure', id: 'a' }, outlinedA],
    ['a switch is sent for the row', sw('a', 'enabled'), outlinedA],
    ['a retry is sent for the row', { type: 'retry', id: 'a' }, outlinedA],
  ])('is cleared when %s', (_, event, from) => {
    const { state, dismiss } = transition(from, event);
    expect(state.outlined).toBeNull();
    expect(dismiss).toEqual([]);
  });

  it.each<[string, RowsEvent]>([
    ['used', { type: 'rowUsed', id: 'b' }],
    ['sent', sw('b', 'enabled')],
  ])('stays when another row is %s', (_, event) => {
    expect(transition(outlinedA, event).state.outlined).toBe('a');
  });
});

describe('purity', () => {
  it('does not change the state it is given', () => {
    const start = withCopies(
      { c: failed('note', { description: 'x' }) },
      run([sw('a', 'enabled'), del('b', 'enabled', OLD)]).state,
    );
    const frozen = structuredClone(start);
    transition(start, sw('c', 'enabled'));
    transition(start, { type: 'undo', id: 'b' });
    transition(start, { type: 'retry', id: 'c' });
    transition(start, { type: 'settled', id: 'a', patch: start.overlay['a']! });
    transition(start, changed({ c: failed('delete', {}, 9) }, [alias('c')]));
    transition(start, { type: 'dismissFailure', id: 'c' });
    transition(start, { type: 'viewChanged', keep: [] });
    expect(start).toEqual(frozen);
  });
});
