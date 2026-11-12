import {
  clearDomain,
  commitDomain,
  initialOptions,
  typeDomain,
  typeNote,
  typePrefix,
  type CreateOptions,
} from './options';
import { REASON_DOMAIN } from './wording';

/** The Create button: idle, a request in flight, then "Copied" or "Created" until the timer ends (§5.2). */
export type CreatePhase = 'idle' | 'creating' | 'copied' | 'created';

/** The text line being edited in the Create panel. */
export type CreateField = 'prefix' | 'note' | 'domain';

/**
 * Everything the Create bar remembers between events. It is plain data, so a UI shell can keep it in
 * any state container.
 */
export interface MachineState {
  options: CreateOptions;
  /** True until the user changes an option. While true the options follow `origin` (R72, O24). */
  pristine: boolean;
  /** The last origin the machine was told about. */
  seenOrigin: string | null;
  /** The origin when the last press started a request; the reset after success uses it. */
  pressOrigin: string | null;
  open: boolean;
  editing: CreateField | null;
  phase: CreatePhase;
  error: { seq: number } | null;
  /** How many failures have happened; `error.seq` is its value at the last failure. */
  errorSeq: number;
  /** The grey "Trimmed" line: the committed domain text was shortened. */
  trimmed: boolean;
  /** The domain problem is shown once the user committed a domain or pressed a greyed Create. */
  domainFlagged: boolean;
}

/** What the shell derives from the current options (`createView`) and the machine only reads. */
export interface MachineContext {
  disabledReason: string | null;
  chevronDisabled: boolean;
}

export type MachineEvent =
  | { type: 'originChanged'; origin: string | null }
  | { type: 'typePrefix'; value: string }
  | { type: 'typeNote'; value: string }
  | { type: 'typeDomain'; value: string }
  | { type: 'commitDomain' }
  | { type: 'clearDomain' }
  | { type: 'toggleOpen' }
  | { type: 'editing'; next: CreateField | null }
  /** The Create button. A request starts exactly when this moves `phase` from `idle` to `creating`. */
  | { type: 'press' }
  | { type: 'createSucceeded'; copied: boolean }
  | { type: 'createFailed' }
  | { type: 'doneElapsed' }
  | { type: 'errorEnded' };

export function initialMachine(origin: string | null): MachineState {
  return {
    options: initialOptions(origin),
    pristine: true,
    seenOrigin: origin,
    pressOrigin: origin,
    open: false,
    editing: null,
    phase: 'idle',
    error: null,
    errorSeq: 0,
    trimmed: false,
    domainFlagged: false,
  };
}

/** Any option edit: the options stop following the tab (R72). */
function edited(state: MachineState, options: CreateOptions): MachineState {
  return { ...state, options, pristine: false };
}

/**
 * The next state. Pure: no clock, no timers, no promises, no effects. The shell sends the request when
 * a `press` moved `phase` from `idle` to `creating`, and sends `createSucceeded`, `createFailed` and
 * `doneElapsed` when the request, the copy and the timer finish.
 *
 * While a create runs (R84) edits, the domain commit and clear, the panel toggle and starting an edit
 * are ignored; ending an edit stays allowed because the press on Create blurs the field.
 */
export function transition(
  state: MachineState,
  event: MachineEvent,
  context: MachineContext,
): MachineState {
  const creating = state.phase === 'creating';
  switch (event.type) {
    case 'originChanged':
      if (event.origin === state.seenOrigin) return state;
      return {
        ...state,
        seenOrigin: event.origin,
        options: state.pristine ? initialOptions(event.origin) : state.options,
      };
    case 'typePrefix':
      return creating ? state : edited(state, typePrefix(state.options, event.value));
    case 'typeNote':
      return creating ? state : edited(state, typeNote(state.options, event.value));
    case 'typeDomain':
      // The grey "Trimmed" line described the committed text; typing makes it stale.
      return creating
        ? state
        : { ...edited(state, typeDomain(state.options, event.value)), trimmed: false };
    case 'commitDomain': {
      if (creating) return state;
      const result = commitDomain(state.options);
      return {
        ...edited(state, result.options),
        trimmed: result.trimmed,
        domainFlagged: result.options.domain !== '',
      };
    }
    case 'clearDomain':
      return creating
        ? state
        : { ...edited(state, clearDomain(state.options)), trimmed: false, domainFlagged: false };
    case 'toggleOpen':
      if (context.chevronDisabled || creating) return state;
      return state.open ? { ...state, open: false, editing: null } : { ...state, open: true };
    case 'editing':
      if (event.next !== null && creating) return state;
      return { ...state, editing: event.next };
    case 'press':
      if (state.phase !== 'idle') return state;
      if (context.disabledReason !== null) {
        // Pressing a greyed button reveals a domain problem; nothing is sent either way.
        return context.disabledReason === REASON_DOMAIN ? { ...state, domainFlagged: true } : state;
      }
      return { ...state, phase: 'creating', error: null, pressOrigin: state.seenOrigin };
    case 'createSucceeded':
      if (!creating) return state;
      return {
        ...state,
        phase: event.copied ? 'copied' : 'created',
        options: initialOptions(state.pressOrigin),
        pristine: true,
        trimmed: false,
        domainFlagged: false,
        open: false,
        editing: null,
      };
    case 'createFailed': {
      if (!creating) return state;
      const errorSeq = state.errorSeq + 1;
      return { ...state, phase: 'idle', errorSeq, error: { seq: errorSeq } };
    }
    case 'doneElapsed':
      return state.phase === 'copied' || state.phase === 'created'
        ? { ...state, phase: 'idle' }
        : state;
    case 'errorEnded':
      return state.error === null ? state : { ...state, error: null };
  }
}
