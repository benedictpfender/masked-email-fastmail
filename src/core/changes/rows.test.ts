import { describe, expect, it } from 'vitest';
import type { MaskedEmail } from '../types';
import { alias } from '../testing/fixtures';
import { initialRows, transition, type RowsEvent, type RowsResult, type RowsState } from './rows';
import type { ChangeKind, ChangePatch, ChangeRecord, ChangeRecords, ChangeRequest } from './types';

const NOW = Date.parse('2026-11-12T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const RECENT = new Date(NOW - DAY).toISOString();
const OLD = new Date(NOW - 400 * DAY).toISOString();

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

describe('an event that sends', () => {
  const req = (kind: ChangeKind, patch: ChangePatch): ChangeRequest => ({ id: 'a', kind, patch });
  const deleteA = req('delete', { state: 'deleted' });
  const anyway: RowsEvent = { type: 'deleteAnyway', id: 'a', state: 'disabled' };
  const confirming = run([del('a', 'disabled', RECENT)]).state;
  const retryA: RowsEvent = { type: 'retry', id: 'a' };
  const failedNote = withCopies({ a: failed('note', { description: 'x' }) });
  const failedDelete = withCopies({ a: failed('delete', { state: 'deleted' }) });

  it.each<[string, RowsEvent, ChangeRequest, RowsState?]>([
    ['a switch of an enabled row', sw('a', 'enabled'), req('disable', { state: 'disabled' })],
    ['a switch of a disabled row', sw('a', 'disabled'), req('enable', { state: 'enabled' })],
    ['a delete of an enabled row with no mail', del('a', 'enabled', null), deleteA],
    ['a delete of a row with no mail', del('a', 'disabled', null), deleteA],
    ['deleteAnyway', anyway, deleteA, confirming],
    ['restore', { type: 'restore', id: 'a' }, req('restore', { state: 'enabled' })],
    ['saveNote, trimmed', note('a', '  new ', 'old'), req('note', { description: 'new' })],
    ['saveNote of a blank note', note('a', '   ', 'old'), req('note', { description: '' })],
    ['retry, with the copy’s kind', retryA, req('note', { description: 'x' }), failedNote],
    ['retry of a failed delete', retryA, deleteA, failedDelete],
  ])('%s sends its request, shows it at once and holds the row', (_, event, sent, from) => {
    const { state, ...rest } = transition(from ?? initialRows(), event);
    expect(rest).toEqual({ request: sent, dismiss: [] });
    expect(state.overlay).toEqual({ a: sent.patch });
    expect(state.held).toEqual(['a']);
    expect(state.confirmId).toBeNull();
  });

  it.each<[string, RowsEvent, RowsState['undo'], RowsState?]>([
    ['a delete of an enabled row', del('a', 'enabled', null), { a: 'enabled' }],
    ['a delete of a disabled row', del('a', 'disabled', null), { a: 'disabled' }],
    ['deleteAnyway', anyway, { a: 'disabled' }, confirming],
    ['a retried delete, which leaves it alone', retryA, {}, failedDelete],
  ])('%s remembers the state to restore on Undo', (_, event, undo, from) => {
    expect(transition(from ?? initialRows(), event).state.undo).toEqual(undo);
  });
});

describe('delete', () => {
  it.each([
    ['had mail yesterday', RECENT],
    ['last had mail long ago', OLD],
    ['has a mail date that does not parse', 'garbage'],
    ['has a mail date in the future', new Date(NOW + DAY).toISOString()],
  ])('asks for confirmation and sends nothing for an alias that %s', (_, date) => {
    const { state, request, dismiss } = run([del('a', 'enabled', date)]);
    expect(state).toEqual({ ...initialRows(), confirmId: 'a' });
    expect([request, dismiss]).toEqual([null, []]);
  });

  it('moves the confirmation to another alias', () => {
    const { state } = run([del('a', 'enabled', RECENT), del('b', 'enabled', RECENT)]);
    expect(state.confirmId).toBe('b');
  });
});

describe('cancelDelete and deleteAnyway', () => {
  it('cancelDelete closes the confirmation and sends nothing', () => {
    const { state, request } = run([del('a', 'enabled', RECENT), { type: 'cancelDelete' }]);
    expect(state.confirmId).toBeNull();
    expect(request).toBeNull();
    expect(state.held).toEqual([]);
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

describe('the overlay merges the requests in flight per field, the newest winning (R104)', () => {
  it.each<[string, RowsEvent[], ChangeRequest, RowsState['overlay']]>([
    [
      'a note after a switch',
      [sw('a', 'enabled'), note('a', 'hello')],
      { id: 'a', kind: 'note', patch: { description: 'hello' } },
      { a: { state: 'disabled', description: 'hello' } },
    ],
    [
      'a switch after a note',
      [note('a', 'hello'), sw('a', 'enabled')],
      { id: 'a', kind: 'disable', patch: { state: 'disabled' } },
      { a: { description: 'hello', state: 'disabled' } },
    ],
    [
      'a second note after a switch',
      [note('a', 'one'), sw('a', 'enabled'), note('a', 'two')],
      { id: 'a', kind: 'note', patch: { description: 'two' } },
      { a: { description: 'two', state: 'disabled' } },
    ],
    [
      'a second switch',
      [sw('a', 'enabled'), sw('a', 'disabled')],
      { id: 'a', kind: 'enable', patch: { state: 'enabled' } },
      { a: { state: 'enabled' } },
    ],
    [
      'a delete after a note',
      [note('a', 'hello'), del('a', 'enabled', null)],
      { id: 'a', kind: 'delete', patch: { state: 'deleted' } },
      { a: { description: 'hello', state: 'deleted' } },
    ],
    [
      'an undo of a delete still in flight',
      [del('a', 'disabled', null), { type: 'undo', id: 'a' }],
      { id: 'a', kind: 'undo', patch: { state: 'disabled' } },
      { a: { state: 'disabled' } },
    ],
    [
      'a request for another alias',
      [sw('a', 'enabled'), note('b', 'hello')],
      { id: 'b', kind: 'note', patch: { description: 'hello' } },
      { a: { state: 'disabled' }, b: { description: 'hello' } },
    ],
  ])('%s sends only its own patch', (_, events, request, overlay) => {
    const result = run(events);
    expect(result.request).toEqual(request);
    expect(result.state.overlay).toEqual(overlay);
  });
});

describe('settled (R104, R178)', () => {
  /** Applies `events`, then the reply to each send listed in `replies` (by index into `events`). */
  function reply(events: RowsEvent[], replies: number[]): RowsResult {
    const sent: RowsState[] = [];
    let state = initialRows();
    for (const event of events) {
      state = transition(state, event).state;
      sent.push(state);
    }
    let result = idle(state);
    for (const index of replies) {
      result = transition(result.state, {
        type: 'settled',
        id: 'a',
        patch: sent[index]!.overlay['a']!,
      });
    }
    return result;
  }

  it.each<[string, RowsEvent[], number[], RowsState['overlay']]>([
    ['drops the entry on the reply to the newest request', [sw('a', 'enabled')], [0], {}],
    [
      'keeps the merged entry on the reply to an older request',
      [sw('a', 'enabled'), note('a', 'hello')],
      [0],
      { a: { state: 'disabled', description: 'hello' } },
    ],
    [
      'drops the merged entry once the newest reply follows',
      [sw('a', 'enabled'), note('a', 'hello')],
      [0, 1],
      {},
    ],
    [
      'keeps the newer switch on the reply to the older one',
      [sw('a', 'enabled'), sw('a', 'disabled')],
      [0],
      { a: { state: 'enabled' } },
    ],
    [
      'keeps a third switch, equal to the first, on the first one’s reply',
      [sw('a', 'enabled'), sw('a', 'disabled'), sw('a', 'enabled')],
      [0],
      { a: { state: 'disabled' } },
    ],
    [
      'keeps the undo on the reply to the delete it undid',
      [del('a', 'enabled', null), { type: 'undo', id: 'a' }],
      [0],
      { a: { state: 'enabled' } },
    ],
  ])('%s, and keeps the row held', (_, events, replies, overlay) => {
    const { state, request, dismiss } = reply(events, replies);
    expect(state.overlay).toEqual(overlay);
    expect(state.held).toEqual(['a']);
    expect([request, dismiss]).toEqual([null, []]);
  });
});

describe('undo', () => {
  it('removes the bar at once but keeps the row held', () => {
    const { state } = run([del('a', 'enabled', null), { type: 'undo', id: 'a' }]);
    expect(state.undo).toEqual({});
    expect(state.held).toEqual(['a']);
  });
});

describe('undoExpired', () => {
  it('removes the bar and releases the row at once, and keeps the delete still in flight', () => {
    const { state, request } = run([del('a', 'enabled', null), { type: 'undoExpired', id: 'a' }]);
    expect(state.undo).toEqual({});
    expect(state.held).toEqual([]);
    expect(request).toBeNull();
    expect(state.overlay).toEqual({ a: { state: 'deleted' } });
  });

  it('releases only that row', () => {
    const { state } = run([
      sw('b', 'enabled'),
      del('a', 'enabled', null),
      { type: 'undoExpired', id: 'a' },
    ]);
    expect(state.held).toEqual(['b']);
  });
});

describe('saveNote', () => {
  it.each([
    ['only whitespace differs', 'same', '  same '],
    ['the note to clear is already empty', '', '  '],
  ])('sends nothing when %s', (_, current, value) => {
    expect(run([note('a', value, current)]).request).toBeNull();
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
});

describe('recordsChanged', () => {
  const a = alias('a');
  const b = alias('b');

  it('copies and dismisses every new failure at once, and no pending record', () => {
    const records = {
      a: failed('disable', { state: 'disabled' }),
      b: failed('note', { description: 'x' }),
      c: pending('enable', { state: 'enabled' }),
    };
    const result = transition(initialRows(), changed(records, [a, b, alias('c')]));
    expect(result.state.shown).toEqual({ a: records.a, b: records.b });
    expect([result.request, result.dismiss]).toEqual([null, ['a', 'b']]);
  });

  it.each<[string, RowsState]>([
    ['replaces the alias’s copy', withCopies({ a: failed('disable', { state: 'disabled' }, 1) })],
    [
      'copies it after the older copy was dropped',
      transition(withCopies({ a: failed('disable', { state: 'disabled' }, 1) }), {
        type: 'dismissFailure',
        id: 'a',
      }).state,
    ],
  ])('a failure with a new at %s and dismisses it again', (_, from) => {
    const newer = failed('note', { description: 'x' }, 2);
    const { state, dismiss } = transition(from, changed({ a: newer }, [a]));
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
});

describe('viewChanged', () => {
  it('empties undo, confirmId, held and outlined, keeps only the kept copies, and dismisses nothing', () => {
    const busy = run([
      sw('x', 'enabled'),
      del('y', 'enabled', null),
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
});

describe('showRow', () => {
  it('holds only that row, clears undo and confirm, outlines it and sends nothing', () => {
    const busy = run([
      sw('x', 'enabled'),
      del('w', 'enabled', null),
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

describe('an event with nothing to do returns the same state', () => {
  const confirming = run([del('a', 'enabled', RECENT)]).state;
  const copied = withCopies({ a: failed('disable', { state: 'disabled' }) });
  const quiet = {
    ...withCopies({ a: failed('disable', {}) }, run([sw('x', 'enabled')]).state),
    held: [],
  };

  it.each<[string, RowsState, RowsEvent]>([
    ['a switch of a deleted row', initialRows(), sw('a', 'deleted')],
    ['a switch of a pending row', initialRows(), sw('a', 'pending')],
    ['a delete of a deleted row', initialRows(), del('a', 'deleted', null)],
    ['a delete of a pending row', initialRows(), del('a', 'pending', null)],
    ['a delete of the row already being confirmed', confirming, del('a', 'enabled', RECENT)],
    ['cancelDelete without a confirmation', initialRows(), { type: 'cancelDelete' }],
    [
      'deleteAnyway without a confirmation',
      initialRows(),
      { type: 'deleteAnyway', id: 'a', state: 'enabled' },
    ],
    [
      'deleteAnyway for another row than the confirmed one',
      confirming,
      { type: 'deleteAnyway', id: 'b', state: 'enabled' },
    ],
    ['undo without an Undo bar', initialRows(), { type: 'undo', id: 'a' }],
    [
      'undoExpired without an Undo bar',
      run([sw('a', 'enabled')]).state,
      { type: 'undoExpired', id: 'a' },
    ],
    ['saveNote of an unchanged note', initialRows(), note('a', 'same', 'same')],
    ['retry without a copy', copied, { type: 'retry', id: 'b' }],
    ['dismissFailure without a copy', copied, { type: 'dismissFailure', id: 'b' }],
    ['rowUsed without a copy', copied, { type: 'rowUsed', id: 'b' }],
    [
      'settled for an alias with no overlay entry',
      initialRows(),
      { type: 'settled', id: 'a', patch: {} },
    ],
    [
      'recordsChanged with a failure already copied',
      copied,
      changed({ a: { ...copied.shown['a']! } }, [alias('a')]),
    ],
    [
      'recordsChanged with a failure whose alias is not cached',
      initialRows(),
      changed({ a: failed('disable', {}) }, [alias('b')]),
    ],
    ['recordsChanged with nothing to copy or drop', copied, changed({}, [alias('a')])],
    ['recordsChanged with no records and no rows', initialRows(), changed({}, [])],
    ['viewChanged with nothing to release', quiet, { type: 'viewChanged', keep: ['a'] }],
    [
      'released for a row that is not held',
      { ...initialRows(), held: ['b'] },
      { type: 'released', id: 'a' },
    ],
  ])('%s', (_, from, event) => {
    const result = transition(from, event);
    expect(result).toEqual(idle(from));
    expect(result.state).toBe(from);
  });
});

describe('purity', () => {
  it('does not change the state it is given', () => {
    const start = withCopies(
      { c: failed('note', { description: 'x' }) },
      run([sw('a', 'enabled'), del('b', 'enabled', null)]).state,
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
