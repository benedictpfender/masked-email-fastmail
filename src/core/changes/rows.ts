import type { MaskedEmail } from '../types';
import { satisfies } from './display';
import { hasRecentMail } from './recent';
import type { ChangePatch, ChangeRecord, ChangeRecords, ChangeRequest } from './types';

/** The state a deleted row returns to on Undo. */
export type RestoreState = 'enabled' | 'disabled';

/**
 * Everything the rows remember between events (R102). It is plain data, so a UI shell can keep it
 * in any state container.
 */
export interface RowsState {
  /**
   * Per alias id: the patches of its requests still waiting for their reply, merged per field, the
   * newest value winning (R104, O63). Each send makes a new object, which `settled` compares by
   * identity to tell the newest request's reply from an older one's.
   */
  overlay: Readonly<Record<string, ChangePatch>>;
  /** Per alias id: the copy of the failed record the popup shows; its stored record is dismissed (O60). */
  shown: Readonly<Record<string, ChangeRecord>>;
  /** The `id@at` of every failure copied in this popup: none is copied twice, even once dropped. */
  handled: readonly string[];
  /** Per alias id: the state to restore, while the Undo bar is up (R107). */
  undo: Readonly<Record<string, RestoreState>>;
  /** The alias whose "Still getting mail. Delete anyway?" confirmation is open. */
  confirmId: string | null;
  /** Alias ids the user acted on; they stay in the list until the view changes (R108). */
  held: readonly string[];
  /** The alias the failure bar's Show brought into view; its card is outlined until it is used or the view changes. */
  outlined: string | null;
  /** Counts the failure bar's Show events, so a repeated Show for the same row is a new event. */
  showSeq: number;
}

export type RowsEvent =
  /** The switch; `state` is the displayed state of the row. */
  | { type: 'switch'; id: string; state: MaskedEmail['state'] }
  /** Delete on a row; `now` is epoch ms and decides whether the alias had mail in the last 7 days. */
  | {
      type: 'delete';
      id: string;
      state: MaskedEmail['state'];
      lastMessageAt: string | null;
      now: number;
    }
  | { type: 'cancelDelete' }
  | { type: 'deleteAnyway'; id: string; state: MaskedEmail['state'] }
  | { type: 'undo'; id: string }
  | { type: 'undoExpired'; id: string }
  | { type: 'restore'; id: string }
  /** `current` is the displayed note; `value` is what the editor holds. */
  | { type: 'saveNote'; id: string; current: string; value: string }
  | { type: 'retry'; id: string }
  | { type: 'dismissFailure'; id: string }
  | { type: 'rowUsed'; id: string }
  /** The background answered the request whose overlay patch was `patch` (or it could not be delivered). */
  | { type: 'settled'; id: string; patch: ChangePatch }
  /** The stored records or the cached rows changed while the list is up (O60). */
  | { type: 'recordsChanged'; records: ChangeRecords; aliases: readonly MaskedEmail[] }
  /** The failure bar's Show: only this row is held, and it is outlined. */
  | { type: 'showRow'; id: string }
  /** The row's held state ends, for instance when its failure strip fades out. */
  | { type: 'released'; id: string }
  /** `keep` holds the ids the failure bar shows; their copies stay (R177). */
  | { type: 'viewChanged'; keep: readonly string[] };

export interface RowsResult {
  state: RowsState;
  /** Send this to the background when set. */
  request: ChangeRequest | null;
  /** Send these ids to `changes/dismiss` when not empty. */
  dismiss: readonly string[];
}

export function initialRows(): RowsState {
  return {
    overlay: {},
    shown: {},
    handled: [],
    undo: {},
    confirmId: null,
    held: [],
    outlined: null,
    showSeq: 0,
  };
}

const NO_IDS: readonly string[] = [];

function idle(state: RowsState): RowsResult {
  return { state, request: null, dismiss: NO_IDS };
}

function without(ids: readonly string[], id: string): readonly string[] {
  return ids.includes(id) ? ids.filter((other) => other !== id) : ids;
}

function omit<T>(record: Readonly<Record<string, T>>, id: string): Readonly<Record<string, T>> {
  if (!(id in record)) return record;
  const { [id]: _removed, ...rest } = record;
  return rest;
}

function closeConfirm(state: RowsState): RowsState {
  return state.confirmId === null ? state : { ...state, confirmId: null };
}

/**
 * Sends a request for the row. Its patch merges into the alias's overlay entry per field as a new
 * object, so the row keeps showing what the user chose while an older request is in flight (R104).
 * The row is held and loses its outline.
 */
function send(
  state: RowsState,
  request: ChangeRequest,
  extra: Partial<RowsState> = {},
): RowsResult {
  return {
    state: {
      ...state,
      ...extra,
      overlay: {
        ...state.overlay,
        [request.id]: { ...state.overlay[request.id], ...request.patch },
      },
      held: state.held.includes(request.id) ? state.held : [...state.held, request.id],
      outlined: state.outlined === request.id ? null : state.outlined,
    },
    request,
    dismiss: NO_IDS,
  };
}

function isDeletable(state: MaskedEmail['state']): state is RestoreState {
  return state === 'enabled' || state === 'disabled';
}

function deleteNow(state: RowsState, id: string, previous: RestoreState): RowsResult {
  return send(
    state,
    { id, kind: 'delete', patch: { state: 'deleted' } },
    { undo: { ...state.undo, [id]: previous }, confirmId: null },
  );
}

/** Drops the row's failure copy and its outline. */
function dropCopy(state: RowsState, id: string): RowsState {
  if (!(id in state.shown) && state.outlined !== id) return state;
  return {
    ...state,
    shown: omit(state.shown, id),
    outlined: state.outlined === id ? null : state.outlined,
  };
}

/**
 * Copies each failed record of a cached alias whose `id@at` this popup has never copied, and
 * dismisses it at once: it counts as seen once shown (O60). An alias with an overlay entry shows no
 * strip or bar, so its record waits until the entry clears. Drops a copy whose alias left the
 * cache, whose alias has a newer change pending, or whose change landed (the cache holds its patch).
 */
function recordsChanged(
  state: RowsState,
  records: ChangeRecords,
  aliases: readonly MaskedEmail[],
): RowsResult {
  const cached = (id: string): MaskedEmail | undefined => aliases.find((alias) => alias.id === id);
  const shown: Record<string, ChangeRecord> = { ...state.shown };
  let changed = false;
  const dismiss: string[] = [];
  const handled: string[] = [];
  for (const [id, record] of Object.entries(records)) {
    const key = `${id}@${record.at}`;
    if (
      record.status !== 'failed' ||
      cached(id) === undefined ||
      id in state.overlay ||
      state.handled.includes(key)
    ) {
      continue;
    }
    shown[id] = record;
    changed = true;
    dismiss.push(id);
    handled.push(key);
  }
  for (const [id, copy] of Object.entries(shown)) {
    const alias = cached(id);
    if (alias === undefined || records[id]?.status === 'pending' || satisfies(alias, copy.patch)) {
      delete shown[id];
      changed = true;
    }
  }
  if (!changed) return idle(state);
  return {
    state: {
      ...state,
      shown,
      handled: handled.length > 0 ? [...state.handled, ...handled] : state.handled,
    },
    request: null,
    dismiss: dismiss.length > 0 ? dismiss : NO_IDS,
  };
}

function viewChanged(state: RowsState, keep: readonly string[]): RowsState {
  const shown = Object.keys(state.shown).every((id) => keep.includes(id))
    ? state.shown
    : Object.fromEntries(Object.entries(state.shown).filter(([id]) => keep.includes(id)));
  const nothingToRelease =
    shown === state.shown &&
    Object.keys(state.undo).length === 0 &&
    state.confirmId === null &&
    state.held.length === 0 &&
    state.outlined === null;
  if (nothingToRelease) return state;
  return { ...state, shown, undo: {}, confirmId: null, held: [], outlined: null };
}

/**
 * The next state. Pure: no clock (events carry `now`), no timers, no promises, no effects. The shell
 * sends `request` and `dismiss` when they are set, dispatches `settled` with the overlay patch the
 * send left once the background answers (or the message fails), and dispatches only from handlers
 * and effects, never in render.
 */
export function transition(state: RowsState, event: RowsEvent): RowsResult {
  switch (event.type) {
    case 'switch': {
      const open = closeConfirm(state);
      if (event.state === 'enabled') {
        return send(open, { id: event.id, kind: 'disable', patch: { state: 'disabled' } });
      }
      if (event.state === 'disabled') {
        return send(open, { id: event.id, kind: 'enable', patch: { state: 'enabled' } });
      }
      return idle(open);
    }
    case 'delete': {
      if (!isDeletable(event.state)) return idle(state);
      if (hasRecentMail({ lastMessageAt: event.lastMessageAt }, event.now)) {
        return idle(state.confirmId === event.id ? state : { ...state, confirmId: event.id });
      }
      return deleteNow(state, event.id, event.state);
    }
    case 'cancelDelete':
      return idle(closeConfirm(state));
    case 'deleteAnyway':
      if (state.confirmId !== event.id || !isDeletable(event.state)) return idle(state);
      return deleteNow(state, event.id, event.state);
    case 'undo': {
      const previous = state.undo[event.id];
      if (previous === undefined) return idle(state);
      return send(
        state,
        { id: event.id, kind: 'undo', patch: { state: previous } },
        { undo: omit(state.undo, event.id) },
      );
    }
    case 'undoExpired':
      if (!(event.id in state.undo)) return idle(state);
      return idle({
        ...state,
        undo: omit(state.undo, event.id),
        held: without(state.held, event.id),
      });
    case 'restore':
      return send(closeConfirm(state), {
        id: event.id,
        kind: 'restore',
        patch: { state: 'enabled' },
      });
    case 'saveNote': {
      const open = closeConfirm(state);
      const description = event.value.trim();
      if (description === event.current.trim()) return idle(open);
      return send(open, { id: event.id, kind: 'note', patch: { description } });
    }
    case 'retry': {
      const open = closeConfirm(state);
      const copy = state.shown[event.id];
      if (copy === undefined) return idle(open);
      return send(open, { id: event.id, kind: copy.kind, patch: copy.patch });
    }
    case 'dismissFailure':
      return idle(dropCopy(state, event.id));
    case 'rowUsed':
      return idle(dropCopy(closeConfirm(state), event.id));
    case 'settled':
      if (state.overlay[event.id] !== event.patch) return idle(state);
      return idle({ ...state, overlay: omit(state.overlay, event.id) });
    case 'recordsChanged':
      return recordsChanged(state, event.records, event.aliases);
    case 'showRow':
      return idle({
        ...state,
        held: [event.id],
        undo: {},
        confirmId: null,
        outlined: event.id,
        showSeq: state.showSeq + 1,
      });
    case 'released':
      return idle(
        state.held.includes(event.id) ? { ...state, held: without(state.held, event.id) } : state,
      );
    case 'viewChanged':
      return idle(viewChanged(state, event.keep));
  }
}
