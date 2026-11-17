import type { MaskedEmail } from '../types';
import { hasRecentMail } from './recent';
import type { ChangeKind, ChangePatch, ChangeRecords, ChangeRequest } from './types';

/** The state a deleted row returns to on Undo. */
export type RestoreState = 'enabled' | 'disabled';

/** What the popup shows for an alias until the background has replied (R104). */
export interface OverlayEntry {
  kind: ChangeKind;
  patch: ChangePatch;
  /** Tells the reply to this request from the reply to an older one for the same alias. */
  token: number;
}

/**
 * Everything the rows remember between events (R102). It is plain data, so a UI shell can keep it
 * in any state container.
 */
export interface RowsState {
  /** Per alias id: the patches of the requests still waiting for their reply, merged per field, with the newest request's token. */
  overlay: Readonly<Record<string, OverlayEntry>>;
  /** Per alias id: the state to restore, while the Undo bar is up (R107). */
  undo: Readonly<Record<string, RestoreState>>;
  /** The alias whose "Still getting mail. Delete anyway?" confirmation is open. */
  confirmId: string | null;
  /** Alias ids the user acted on; they stay in the list until the view changes (R108). */
  held: readonly string[];
  /** Alias ids whose failure strip was dismissed here, before the record is gone. */
  hidden: readonly string[];
  /** The alias the failure bar's Show brought into view; its card is outlined until it is used or the view changes. */
  outlined: string | null;
  /** Counts the failure bar's Show events, so a repeated Show for the same row is a new event. */
  showSeq: number;
  /** The token of the next request. */
  nextToken: number;
}

/** What the reducer reads from outside its own state: the background's records. */
export interface RowsContext {
  records: ChangeRecords;
}

/** The request the shell sends; `token` comes back in `replied` and is stripped before sending. */
export type RowsRequest = ChangeRequest & { token: number };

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
  /** The background answered the request with this token (or it could not be delivered). */
  | { type: 'replied'; id: string; token: number }
  /** The popup opened: failures it showed before are now hidden and dismissed (R121). */
  | { type: 'popupOpened' }
  /** The failure bar's Show: only this row is held, and it is outlined. */
  | { type: 'showRow'; id: string }
  /** The row's held state ends, for instance when its failure strip fades out. */
  | { type: 'released'; id: string }
  /** `keep` holds the ids the failure bar still owes, which are not dismissed. */
  | { type: 'viewChanged'; keep: readonly string[] };

export interface RowsResult {
  state: RowsState;
  /** Send this to the background when set. */
  request: RowsRequest | null;
  /** Send these ids to `changes/dismiss` when not empty. */
  dismiss: readonly string[];
}

export function initialRows(): RowsState {
  return {
    overlay: {},
    undo: {},
    confirmId: null,
    held: [],
    hidden: [],
    outlined: null,
    showSeq: 0,
    nextToken: 1,
  };
}

/** The overlay as per-alias patches, for `effectiveAliases`. */
export function overlayPatches(state: RowsState): Record<string, ChangePatch> {
  return Object.fromEntries(Object.entries(state.overlay).map(([id, entry]) => [id, entry.patch]));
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

/**
 * Sends a request for the row: it gets a token and an overlay entry that merges into any older
 * one per field, the newest value winning, so the row keeps showing what the user chose while an
 * older request is still in flight (R104). The row is held, and shows a new failure strip again
 * if the last one was dismissed.
 */
function send(
  state: RowsState,
  request: ChangeRequest,
  extra: Partial<RowsState> = {},
): RowsResult {
  const token = state.nextToken;
  return {
    state: {
      ...state,
      ...extra,
      overlay: {
        ...state.overlay,
        [request.id]: {
          kind: request.kind,
          patch: { ...state.overlay[request.id]?.patch, ...request.patch },
          token,
        },
      },
      held: state.held.includes(request.id) ? state.held : [...state.held, request.id],
      hidden: without(state.hidden, request.id),
      outlined: state.outlined === request.id ? null : state.outlined,
      nextToken: token + 1,
    },
    request: { ...request, token },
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

/** Hides the strip and asks for its record to go; only a row with a visible failed record. */
function dismissOne(state: RowsState, id: string, context: RowsContext): RowsResult {
  const next = state.outlined === id ? { ...state, outlined: null } : state;
  if (context.records[id]?.status !== 'failed' || state.hidden.includes(id)) return idle(next);
  return { state: { ...next, hidden: [...state.hidden, id] }, request: null, dismiss: [id] };
}

/**
 * The next state. Pure: no clock (events carry `now`), no timers, no promises, no effects. The shell
 * sends `request` and `dismiss` when they are set, dispatches `replied` when the background answers
 * (or the message fails), and dispatches only from handlers, never in render.
 */
export function transition(state: RowsState, event: RowsEvent, context: RowsContext): RowsResult {
  switch (event.type) {
    case 'switch': {
      if (event.state === 'enabled') {
        return send(state, { id: event.id, kind: 'disable', patch: { state: 'disabled' } });
      }
      if (event.state === 'disabled') {
        return send(state, { id: event.id, kind: 'enable', patch: { state: 'enabled' } });
      }
      return idle(state);
    }
    case 'delete': {
      if (!isDeletable(event.state)) return idle(state);
      if (hasRecentMail({ lastMessageAt: event.lastMessageAt }, event.now)) {
        return idle(state.confirmId === event.id ? state : { ...state, confirmId: event.id });
      }
      return deleteNow(state, event.id, event.state);
    }
    case 'cancelDelete':
      return idle(state.confirmId === null ? state : { ...state, confirmId: null });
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
      return send(state, { id: event.id, kind: 'restore', patch: { state: 'enabled' } });
    case 'saveNote': {
      const description = event.value.trim();
      if (description === event.current.trim()) return idle(state);
      return send(state, { id: event.id, kind: 'note', patch: { description } });
    }
    case 'retry': {
      const record = context.records[event.id];
      if (record?.status !== 'failed') return idle(state);
      return send(state, { id: event.id, kind: record.kind, patch: record.patch });
    }
    case 'dismissFailure':
    case 'rowUsed':
      return dismissOne(state, event.id, context);
    case 'replied':
      if (state.overlay[event.id]?.token !== event.token) return idle(state);
      return idle({ ...state, overlay: omit(state.overlay, event.id) });
    case 'popupOpened': {
      const seenIds = Object.entries(context.records)
        .filter(([, record]) => record.status === 'failed' && record.seen === true)
        .map(([id]) => id);
      if (seenIds.length === 0) return idle(state);
      const hidden = [...state.hidden, ...seenIds.filter((id) => !state.hidden.includes(id))];
      return { state: { ...state, hidden }, request: null, dismiss: seenIds };
    }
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
    case 'viewChanged': {
      const failedIds = Object.entries(context.records)
        .filter(
          ([id, record]) =>
            record.status === 'failed' && !state.hidden.includes(id) && !event.keep.includes(id),
        )
        .map(([id]) => id);
      const next: RowsState = {
        ...state,
        undo: {},
        confirmId: null,
        held: [],
        hidden: [],
        outlined: null,
      };
      return { state: next, request: null, dismiss: failedIds };
    }
  }
}
