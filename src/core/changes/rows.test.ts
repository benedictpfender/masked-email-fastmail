import { describe, expect, it } from 'vitest';
import {
  initialRows,
  overlayPatches,
  transition,
  type RowsContext,
  type RowsEvent,
  type RowsState,
} from './rows';
import type { ChangeRecord, ChangeRecords } from './types';

const NOW = Date.parse('2026-11-12T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const RECENT = new Date(NOW - DAY).toISOString();
const OLD = new Date(NOW - 30 * DAY).toISOString();

const none: RowsContext = { records: {} };

function failed(kind: ChangeRecord['kind'], patch: ChangeRecord['patch']): ChangeRecord {
  return { kind, patch, status: 'failed', at: 1 };
}

function ctx(records: ChangeRecords): RowsContext {
  return { records };
}

/** Applies the events in order and returns the final result. */
function run(events: RowsEvent[], context: RowsContext = none, from: RowsState = initialRows()) {
  let state = from;
  let result = transition(state, { type: 'viewChanged', keep: [] }, none);
  for (const event of events) {
    result = transition(state, event, context);
    state = result.state;
  }
  return result;
}

const sw = (id: string, state: 'enabled' | 'disabled' | 'deleted' | 'pending'): RowsEvent => ({
  type: 'switch',
  id,
  state,
});
const del = (
  id: string,
  state: 'enabled' | 'disabled' | 'deleted' | 'pending',
  lastMessageAt: string | null,
): RowsEvent => ({ type: 'delete', id, state, lastMessageAt, now: NOW });

describe('initialRows', () => {
  it('is empty', () => {
    expect(initialRows()).toEqual({
      overlay: {},
      undo: {},
      confirmId: null,
      held: [],
      hidden: [],
      outlined: null,
      showSeq: 0,
      nextToken: 1,
    });
    expect(overlayPatches(initialRows())).toEqual({});
  });
});

describe('switch', () => {
  it('sends disable from an enabled row and shows the new state at once', () => {
    const { state, request, dismiss } = run([sw('a', 'enabled')]);
    expect(request).toEqual({ id: 'a', kind: 'disable', patch: { state: 'disabled' }, token: 1 });
    expect(dismiss).toEqual([]);
    expect(overlayPatches(state)).toEqual({ a: { state: 'disabled' } });
    expect(state.overlay['a']).toEqual({
      kind: 'disable',
      patch: { state: 'disabled' },
      token: 1,
    });
  });

  it('sends enable from a disabled row', () => {
    const { request, state } = run([sw('a', 'disabled')]);
    expect(request).toEqual({ id: 'a', kind: 'enable', patch: { state: 'enabled' }, token: 1 });
    expect(overlayPatches(state)).toEqual({ a: { state: 'enabled' } });
  });

  it('holds the row', () => {
    expect(run([sw('a', 'enabled')]).state.held).toEqual(['a']);
  });

  it('is ignored on a deleted row', () => {
    const start = initialRows();
    const result = transition(start, sw('a', 'deleted'), none);
    expect(result).toEqual({ state: start, request: null, dismiss: [] });
    expect(result.state).toBe(start);
  });

  it('is ignored on a pending row', () => {
    const start = initialRows();
    const result = transition(start, sw('a', 'pending'), none);
    expect(result.state).toBe(start);
    expect(result.request).toBeNull();
  });

  it('gives the overlay a new token on a second switch of the same alias', () => {
    const { state, request } = run([sw('a', 'enabled'), sw('a', 'disabled')]);
    expect(request).toEqual({ id: 'a', kind: 'enable', patch: { state: 'enabled' }, token: 2 });
    expect(state.overlay['a']).toEqual({
      kind: 'enable',
      patch: { state: 'enabled' },
      token: 2,
    });
    expect(state.held).toEqual(['a']);
  });

  it('gives different aliases their own overlay entries', () => {
    const { state } = run([sw('a', 'enabled'), sw('b', 'disabled')]);
    expect(overlayPatches(state)).toEqual({ a: { state: 'disabled' }, b: { state: 'enabled' } });
    expect(state.held).toEqual(['a', 'b']);
  });

  it('shows a new failure for an alias whose strip was dismissed', () => {
    const records = ctx({ a: failed('disable', { state: 'disabled' }) });
    const dismissed = run([{ type: 'dismissFailure', id: 'a' }], records).state;
    expect(dismissed.hidden).toEqual(['a']);
    expect(run([sw('a', 'enabled')], records, dismissed).state.hidden).toEqual([]);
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

  it('asks for an alias whose mail date does not parse or lies in the future', () => {
    expect(run([del('a', 'enabled', 'garbage')]).state.confirmId).toBe('a');
    expect(run([del('a', 'enabled', new Date(NOW + DAY).toISOString())]).state.confirmId).toBe('a');
  });

  it('deletes a quiet alias at once: request, overlay, undo state and hold', () => {
    const { state, request } = run([del('a', 'enabled', OLD)]);
    expect(request).toEqual({ id: 'a', kind: 'delete', patch: { state: 'deleted' }, token: 1 });
    expect(overlayPatches(state)).toEqual({ a: { state: 'deleted' } });
    expect(state.undo).toEqual({ a: 'enabled' });
    expect(state.held).toEqual(['a']);
    expect(state.confirmId).toBeNull();
  });

  it('treats an alias with no mail as quiet', () => {
    expect(run([del('a', 'enabled', null)]).request?.kind).toBe('delete');
  });

  it('records disabled as the state to restore for a disabled alias', () => {
    const { state } = run([del('a', 'disabled', null)]);
    expect(state.undo).toEqual({ a: 'disabled' });
  });

  it('is ignored on a deleted or pending row', () => {
    for (const row of ['deleted', 'pending'] as const) {
      const start = initialRows();
      const result = transition(start, del('a', row, null), none);
      expect(result.state).toBe(start);
      expect(result.request).toBeNull();
    }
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

  it('cancelDelete without a confirmation changes nothing', () => {
    const start = initialRows();
    expect(transition(start, { type: 'cancelDelete' }, none).state).toBe(start);
  });

  it('deleteAnyway sends delete, records the previous state, holds the row and closes the confirmation', () => {
    const { state, request } = run([
      del('a', 'disabled', RECENT),
      { type: 'deleteAnyway', id: 'a', state: 'disabled' },
    ]);
    expect(request).toEqual({ id: 'a', kind: 'delete', patch: { state: 'deleted' }, token: 1 });
    expect(state.undo).toEqual({ a: 'disabled' });
    expect(state.held).toEqual(['a']);
    expect(state.confirmId).toBeNull();
    expect(overlayPatches(state)).toEqual({ a: { state: 'deleted' } });
  });

  it('deleteAnyway is ignored when that alias is not the one being confirmed', () => {
    const start = initialRows();
    const result = transition(start, { type: 'deleteAnyway', id: 'a', state: 'enabled' }, none);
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

describe('the overlay while an older request for the alias is in flight (R104)', () => {
  const note = (id: string, value: string): RowsEvent => ({
    type: 'saveNote',
    id,
    current: '',
    value,
  });

  it('keeps the switch when a note is saved after it', () => {
    const { state, request } = run([sw('a', 'enabled'), note('a', 'hello')]);
    expect(request).toEqual({ id: 'a', kind: 'note', patch: { description: 'hello' }, token: 2 });
    expect(overlayPatches(state)).toEqual({ a: { state: 'disabled', description: 'hello' } });
    expect(state.overlay['a']).toEqual({
      kind: 'note',
      patch: { state: 'disabled', description: 'hello' },
      token: 2,
    });
  });

  it('keeps the note when the switch is flipped after it', () => {
    const { state, request } = run([note('a', 'hello'), sw('a', 'enabled')]);
    expect(request).toEqual({ id: 'a', kind: 'disable', patch: { state: 'disabled' }, token: 2 });
    expect(overlayPatches(state)).toEqual({ a: { description: 'hello', state: 'disabled' } });
  });

  it('lets the newer value win per field', () => {
    const { state } = run([note('a', 'one'), sw('a', 'enabled'), note('a', 'two')]);
    expect(overlayPatches(state)).toEqual({ a: { description: 'two', state: 'disabled' } });
    expect(state.overlay['a']?.token).toBe(3);
  });

  it('keeps the merged entry when the reply to the older token arrives', () => {
    const { state } = run([
      sw('a', 'enabled'),
      note('a', 'hello'),
      { type: 'replied', id: 'a', token: 1 },
    ]);
    expect(state.overlay['a']).toEqual({
      kind: 'note',
      patch: { state: 'disabled', description: 'hello' },
      token: 2,
    });
  });

  it('drops the merged entry when the reply to the newest token arrives', () => {
    const { state } = run([
      sw('a', 'enabled'),
      note('a', 'hello'),
      { type: 'replied', id: 'a', token: 1 },
      { type: 'replied', id: 'a', token: 2 },
    ]);
    expect(state.overlay).toEqual({});
  });

  it('does not carry another alias’s patch over', () => {
    const { state } = run([sw('a', 'enabled'), note('b', 'hello')]);
    expect(overlayPatches(state)).toEqual({
      a: { state: 'disabled' },
      b: { description: 'hello' },
    });
  });

  it('shows the undone state, not the deleted one, after an undo of a delete in flight', () => {
    const { state } = run([
      del('a', 'enabled', OLD),
      { type: 'undo', id: 'a' },
      { type: 'replied', id: 'a', token: 1 },
    ]);
    expect(overlayPatches(state)).toEqual({ a: { state: 'enabled' } });
  });

  it('keeps a note saved before a delete and shows the row deleted', () => {
    const { state } = run([note('a', 'hello'), del('a', 'enabled', OLD)]);
    expect(overlayPatches(state)).toEqual({ a: { description: 'hello', state: 'deleted' } });
  });
});

describe('undo', () => {
  it('sends undo with the remembered state even while the delete is still queued', () => {
    const deleted = run([del('a', 'disabled', OLD)]).state;
    const { state, request } = transition(deleted, { type: 'undo', id: 'a' }, none);
    expect(request).toEqual({ id: 'a', kind: 'undo', patch: { state: 'disabled' }, token: 2 });
    expect(overlayPatches(state)).toEqual({ a: { state: 'disabled' } });
    expect(state.overlay['a']?.token).toBe(2);
  });

  it('removes the bar at once but keeps the row held', () => {
    const { state } = run([del('a', 'enabled', OLD), { type: 'undo', id: 'a' }]);
    expect(state.undo).toEqual({});
    expect(state.held).toEqual(['a']);
  });

  it('is ignored for an alias with no bar', () => {
    const start = initialRows();
    const result = transition(start, { type: 'undo', id: 'a' }, none);
    expect(result.state).toBe(start);
    expect(result.request).toBeNull();
  });

  it('leaves the old delete reply from clearing the undo overlay', () => {
    const { state } = run([
      del('a', 'enabled', OLD),
      { type: 'undo', id: 'a' },
      { type: 'replied', id: 'a', token: 1 },
    ]);
    expect(state.overlay['a']).toEqual({
      kind: 'undo',
      patch: { state: 'enabled' },
      token: 2,
    });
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
    expect(overlayPatches(state)).toEqual({ a: { state: 'deleted' } });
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
    expect(transition(held, { type: 'undoExpired', id: 'a' }, none).state).toBe(held);
  });
});

describe('restore', () => {
  it('sends restore (enabled), shows it at once and holds the row', () => {
    const { state, request } = run([{ type: 'restore', id: 'a' }]);
    expect(request).toEqual({ id: 'a', kind: 'restore', patch: { state: 'enabled' }, token: 1 });
    expect(overlayPatches(state)).toEqual({ a: { state: 'enabled' } });
    expect(state.held).toEqual(['a']);
  });
});

describe('saveNote', () => {
  const save = (current: string, value: string): RowsEvent => ({
    type: 'saveNote',
    id: 'a',
    current,
    value,
  });

  it('trims the value and sends it', () => {
    const { state, request } = run([save('old', '  new note  ')]);
    expect(request).toEqual({
      id: 'a',
      kind: 'note',
      patch: { description: 'new note' },
      token: 1,
    });
    expect(overlayPatches(state)).toEqual({ a: { description: 'new note' } });
    expect(state.held).toEqual(['a']);
  });

  it('sends nothing for an unchanged note', () => {
    const start = initialRows();
    const result = transition(start, save('same', 'same'), none);
    expect(result).toEqual({ state: start, request: null, dismiss: [] });
    expect(result.state).toBe(start);
  });

  it('sends nothing when only whitespace differs', () => {
    expect(run([save('same', '  same ')]).request).toBeNull();
  });

  it('sends an empty note to clear it', () => {
    const { request } = run([save('old', '   ')]);
    expect(request).toEqual({ id: 'a', kind: 'note', patch: { description: '' }, token: 1 });
  });

  it('sends nothing to clear a note that is already empty', () => {
    expect(run([save('', '  ')]).request).toBeNull();
  });
});

describe('retry', () => {
  it('resends the record kind and patch as a new request and holds the row', () => {
    const records = ctx({ a: failed('note', { description: 'x' }) });
    const { state, request } = run([{ type: 'retry', id: 'a' }], records);
    expect(request).toEqual({ id: 'a', kind: 'note', patch: { description: 'x' }, token: 1 });
    expect(overlayPatches(state)).toEqual({ a: { description: 'x' } });
    expect(state.held).toEqual(['a']);
  });

  it('resends a failed delete without touching the Undo bar state', () => {
    const records = ctx({ a: failed('delete', { state: 'deleted' }) });
    const { request, state } = run([{ type: 'retry', id: 'a' }], records);
    expect(request).toEqual({ id: 'a', kind: 'delete', patch: { state: 'deleted' }, token: 1 });
    expect(state.undo).toEqual({});
  });

  it('is ignored without a failed record, also for a pending record', () => {
    const start = initialRows();
    expect(transition(start, { type: 'retry', id: 'a' }, none).state).toBe(start);
    const pending = ctx({ a: { ...failed('note', { description: 'x' }), status: 'pending' } });
    const result = transition(start, { type: 'retry', id: 'a' }, pending);
    expect(result.request).toBeNull();
    expect(result.state).toBe(start);
  });

  it('shows the strip again if it had been dismissed', () => {
    const records = ctx({ a: failed('disable', { state: 'disabled' }) });
    const dismissed = run([{ type: 'dismissFailure', id: 'a' }], records).state;
    expect(run([{ type: 'retry', id: 'a' }], records, dismissed).state.hidden).toEqual([]);
  });
});

describe('dismissFailure and rowUsed', () => {
  const records = ctx({
    a: failed('disable', { state: 'disabled' }),
    b: { kind: 'note', patch: { description: 'x' }, status: 'pending', at: 1 },
  });

  it('dismissFailure hides the strip and dismisses the failed record', () => {
    const { state, request, dismiss } = run([{ type: 'dismissFailure', id: 'a' }], records);
    expect(state.hidden).toEqual(['a']);
    expect(dismiss).toEqual(['a']);
    expect(request).toBeNull();
  });

  it('rowUsed does the same for a row with a failed record', () => {
    const { state, dismiss } = run([{ type: 'rowUsed', id: 'a' }], records);
    expect(state.hidden).toEqual(['a']);
    expect(dismiss).toEqual(['a']);
  });

  it('rowUsed on a row without a failed record changes nothing and dismisses nothing', () => {
    for (const id of ['b', 'zzz']) {
      const start = initialRows();
      const result = transition(start, { type: 'rowUsed', id }, records);
      expect(result).toEqual({ state: start, request: null, dismiss: [] });
      expect(result.state).toBe(start);
    }
  });

  it('dismissFailure on a row without a failed record changes nothing', () => {
    const start = initialRows();
    const result = transition(start, { type: 'dismissFailure', id: 'b' }, records);
    expect(result.state).toBe(start);
    expect(result.dismiss).toEqual([]);
  });

  it('does not dismiss a strip that is already hidden twice', () => {
    const hidden = run([{ type: 'rowUsed', id: 'a' }], records).state;
    const again = transition(hidden, { type: 'rowUsed', id: 'a' }, records);
    expect(again.state).toBe(hidden);
    expect(again.dismiss).toEqual([]);
  });
});

describe('replied', () => {
  it('drops the overlay entry when the token matches', () => {
    const { state } = run([sw('a', 'enabled'), { type: 'replied', id: 'a', token: 1 }]);
    expect(state.overlay).toEqual({});
    expect(overlayPatches(state)).toEqual({});
  });

  it('keeps the row held after the reply', () => {
    const { state } = run([sw('a', 'enabled'), { type: 'replied', id: 'a', token: 1 }]);
    expect(state.held).toEqual(['a']);
  });

  it('leaves the new entry when an old token arrives after a second switch', () => {
    const { state } = run([
      sw('a', 'enabled'),
      sw('a', 'disabled'),
      { type: 'replied', id: 'a', token: 1 },
    ]);
    expect(state.overlay['a']?.token).toBe(2);
    expect(overlayPatches(state)).toEqual({ a: { state: 'enabled' } });
  });

  it('drops the second entry on its own token', () => {
    const { state } = run([
      sw('a', 'enabled'),
      sw('a', 'disabled'),
      { type: 'replied', id: 'a', token: 1 },
      { type: 'replied', id: 'a', token: 2 },
    ]);
    expect(state.overlay).toEqual({});
  });

  it('changes nothing for an alias with no entry', () => {
    const start = initialRows();
    expect(transition(start, { type: 'replied', id: 'a', token: 1 }, none).state).toBe(start);
  });
});

describe('viewChanged', () => {
  it('empties undo, confirmId, held and hidden and returns the failed ids that are not hidden yet', () => {
    const records = ctx({
      a: failed('disable', { state: 'disabled' }),
      b: { kind: 'note', patch: { description: 'x' }, status: 'pending', at: 1 },
      c: failed('delete', { state: 'deleted' }),
    });
    const busy = run(
      [
        sw('x', 'enabled'),
        del('y', 'enabled', OLD),
        del('z', 'enabled', RECENT),
        { type: 'dismissFailure', id: 'a' },
      ],
      records,
    ).state;
    expect(busy.held).toEqual(['x', 'y']);
    const { state, request, dismiss } = transition(
      busy,
      { type: 'viewChanged', keep: [] },
      records,
    );
    expect(state.undo).toEqual({});
    expect(state.confirmId).toBeNull();
    expect(state.held).toEqual([]);
    expect(state.hidden).toEqual([]);
    expect(request).toBeNull();
    expect(dismiss).toEqual(['c']);
  });

  it('keeps the overlay and the token counter', () => {
    const busy = run([sw('x', 'enabled')]).state;
    const { state } = transition(busy, { type: 'viewChanged', keep: [] }, none);
    expect(state.overlay).toEqual(busy.overlay);
    expect(state.nextToken).toBe(busy.nextToken);
  });

  it('returns no ids when no record failed', () => {
    expect(transition(initialRows(), { type: 'viewChanged', keep: [] }, none).dismiss).toEqual([]);
  });

  it('leaves a kept id alone', () => {
    const records = ctx({
      a: { ...failed('disable', { state: 'disabled' }), seen: true },
      b: failed('delete', { state: 'deleted' }),
    });
    const { dismiss } = transition(initialRows(), { type: 'viewChanged', keep: ['b'] }, records);
    expect(dismiss).toEqual(['a']);
  });

  it('dismisses an unseen failed record that is not kept', () => {
    const records = ctx({ a: failed('disable', { state: 'disabled' }) });
    const { dismiss } = transition(initialRows(), { type: 'viewChanged', keep: [] }, records);
    expect(dismiss).toEqual(['a']);
  });

  it('does not return an id that is already hidden', () => {
    const records = ctx({ a: failed('disable', { state: 'disabled' }) });
    const hiddenA = { ...initialRows(), hidden: ['a'] };
    const { dismiss } = transition(hiddenA, { type: 'viewChanged', keep: [] }, records);
    expect(dismiss).toEqual([]);
  });

  it('clears the outline', () => {
    const outlined = { ...initialRows(), outlined: 'a' };
    const { state } = transition(outlined, { type: 'viewChanged', keep: [] }, none);
    expect(state.outlined).toBeNull();
  });
});

describe('popupOpened', () => {
  it('hides and dismisses every failed record that was seen', () => {
    const records = ctx({
      a: { ...failed('disable', { state: 'disabled' }), seen: true },
      b: { ...failed('note', { description: 'x' }), seen: true },
      c: failed('delete', { state: 'deleted' }),
      d: { kind: 'enable', patch: { state: 'enabled' }, status: 'pending', at: 1 },
    });
    const start = { ...initialRows(), hidden: ['z'] };
    const { state, request, dismiss } = transition(start, { type: 'popupOpened' }, records);
    expect(dismiss).toEqual(['a', 'b']);
    expect(state.hidden).toEqual(['z', 'a', 'b']);
    expect(request).toBeNull();
    expect({ ...state, hidden: [] }).toEqual({ ...start, hidden: [] });
  });

  it('merges into hidden without repeating an id', () => {
    const records = ctx({ a: { ...failed('disable', { state: 'disabled' }), seen: true } });
    const start = { ...initialRows(), hidden: ['a'] };
    const { state } = transition(start, { type: 'popupOpened' }, records);
    expect(state.hidden).toEqual(['a']);
  });

  it('leaves an unseen failed record alone', () => {
    const start = initialRows();
    const records = ctx({ a: failed('disable', { state: 'disabled' }) });
    const result = transition(start, { type: 'popupOpened' }, records);
    expect(result.state).toBe(start);
    expect(result.dismiss).toEqual([]);
  });

  it('returns the same state object when there is nothing', () => {
    const start = initialRows();
    const result = transition(start, { type: 'popupOpened' }, none);
    expect(result.state).toBe(start);
    expect(result.request).toBeNull();
    expect(result.dismiss).toEqual([]);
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
    const hiddenBusy = { ...busy, hidden: ['q'] };
    const { state, request, dismiss } = transition(hiddenBusy, { type: 'showRow', id: 'a' }, none);
    expect(state.held).toEqual(['a']);
    expect(state.undo).toEqual({});
    expect(state.confirmId).toBeNull();
    expect(state.outlined).toBe('a');
    expect(state.hidden).toEqual(['q']);
    expect(state.overlay).toEqual(busy.overlay);
    expect(state.nextToken).toBe(busy.nextToken);
    expect(request).toBeNull();
    expect(dismiss).toEqual([]);
  });
});

describe('showRow repeated', () => {
  it('counts every Show, also for the row that is already outlined', () => {
    const first = transition(initialRows(), { type: 'showRow', id: 'a' }, none).state;
    const again = transition(first, { type: 'showRow', id: 'a' }, none).state;
    const other = transition(again, { type: 'showRow', id: 'b' }, none).state;
    expect([first.showSeq, again.showSeq, other.showSeq]).toEqual([1, 2, 3]);
    expect(again.outlined).toBe('a');
  });
});

describe('released', () => {
  it('removes the id from held', () => {
    const { state, request, dismiss } = transition(
      { ...initialRows(), held: ['a', 'b'] },
      { type: 'released', id: 'a' },
      none,
    );
    expect(state.held).toEqual(['b']);
    expect(request).toBeNull();
    expect(dismiss).toEqual([]);
  });

  it('returns the same state object when the id is not held', () => {
    const start = { ...initialRows(), held: ['b'] };
    expect(transition(start, { type: 'released', id: 'a' }, none).state).toBe(start);
  });
});

describe('outlined', () => {
  const outlinedA = { ...initialRows(), outlined: 'a' };
  const records = ctx({ a: failed('disable', { state: 'disabled' }) });

  it('is cleared when the row is used', () => {
    expect(transition(outlinedA, { type: 'rowUsed', id: 'a' }, records).state.outlined).toBeNull();
  });

  it('is cleared when the row is used and has no failed record', () => {
    const { state, dismiss } = transition(outlinedA, { type: 'rowUsed', id: 'a' }, none);
    expect(state.outlined).toBeNull();
    expect(dismiss).toEqual([]);
  });

  it('is cleared when the strip is dismissed', () => {
    expect(
      transition(outlinedA, { type: 'dismissFailure', id: 'a' }, records).state.outlined,
    ).toBeNull();
  });

  it('is cleared when a request is sent for the row', () => {
    expect(transition(outlinedA, sw('a', 'enabled'), none).state.outlined).toBeNull();
    expect(transition(outlinedA, { type: 'retry', id: 'a' }, records).state.outlined).toBeNull();
  });

  it('stays when another row is used or sent', () => {
    expect(transition(outlinedA, { type: 'rowUsed', id: 'b' }, records).state.outlined).toBe('a');
    expect(transition(outlinedA, sw('b', 'enabled'), none).state.outlined).toBe('a');
  });
});

describe('tokens', () => {
  it('count up across requests and are never reused', () => {
    const { state } = run([sw('a', 'enabled'), sw('b', 'enabled'), { type: 'restore', id: 'c' }]);
    expect(state.overlay['a']?.token).toBe(1);
    expect(state.overlay['b']?.token).toBe(2);
    expect(state.overlay['c']?.token).toBe(3);
    expect(state.nextToken).toBe(4);
  });

  it('holds a row once however often it is acted on', () => {
    expect(run([sw('a', 'enabled'), sw('a', 'disabled'), sw('a', 'enabled')]).state.held).toEqual([
      'a',
    ]);
  });
});

describe('purity', () => {
  it('does not change the state it is given', () => {
    const start = run([sw('a', 'enabled'), del('b', 'enabled', OLD)]).state;
    const frozen = structuredClone(start);
    transition(start, sw('c', 'enabled'), none);
    transition(start, { type: 'undo', id: 'b' }, none);
    transition(start, { type: 'viewChanged', keep: [] }, none);
    expect(start).toEqual(frozen);
  });
});
