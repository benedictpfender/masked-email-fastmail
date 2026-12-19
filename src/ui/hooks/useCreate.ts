import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ConnectionStatus } from '../../core/connection/state';
import {
  initialMachine,
  transition,
  type CreateField,
  type CreatePhase,
  type MachineEvent,
  type MachineState,
} from '../../core/create/machine';
import {
  buildCreateArgs,
  createView,
  type CreateOptions,
  type CreateViewState,
} from '../../core/create/options';
import type { CreateResult } from '../../core/create/service';
import { siteHost } from '../../core/site';
import type { CreateArgs, MaskedEmail } from '../../core/types';

/** How long the button keeps "Copied" / "Created" before it returns to Create (docs/features.md, Creating an alias). */
const DONE_MS = 1_500;

interface UseCreateInput {
  /** The current tab's origin, or null when there is no site. */
  origin: string | null;
  status: ConnectionStatus;
  /** The display domain after `.xxxxx@` (O2). */
  addressDomain: string;
  createAlias: (args: CreateArgs) => Promise<CreateResult>;
  /** Pins and copies the new alias. Resolves true when the address reached the clipboard (R83). */
  onCreated: (alias: MaskedEmail) => Promise<boolean>;
}

export interface CreateModel {
  options: CreateOptions;
  view: CreateViewState;
  open: boolean;
  editing: CreateField | null;
  phase: CreatePhase;
  error: boolean;
  trimmed: boolean;
  domainFlagged: boolean;
  onTypePrefix: (value: string) => void;
  onTypeNote: (value: string) => void;
  onTypeDomain: (value: string) => void;
  onCommitDomain: () => void;
  onClearDomain: () => void;
  onToggleOpen: () => void;
  onEditing: (next: CreateField | null) => void;
  onCreate: () => void;
  onErrorEnd: () => void;
}

/**
 * The state behind the Create bar: the create state machine (`core/create/machine`) plus its effects,
 * per docs/features.md, Creating an alias, and R72-R88. Requests go through `createAlias`, which the platform runs in the
 * background (R81).
 */
export function useCreate({
  origin,
  status,
  addressDomain,
  createAlias,
  onCreated,
}: UseCreateInput): CreateModel {
  const tabHost = origin === null ? null : siteHost(origin);

  // The ref follows every transition synchronously, so two events in one tick see the same state.
  const [state, setState] = useState(() => initialMachine(origin));
  const ref = useRef(state);
  // The async tail of onCreate dispatches from the press-time dispatch, whose status/addressDomain/tabHost may be stale; harmless, as createSucceeded, createFailed and doneElapsed do not read the context.
  const dispatch = useCallback(
    (event: MachineEvent): MachineState => {
      const { disabledReason, chevronDisabled } = createView(
        ref.current.options,
        status,
        addressDomain,
        tabHost,
      );
      const next = transition(ref.current, event, { disabledReason, chevronDisabled });
      ref.current = next;
      setState(next);
      return next;
    },
    [status, addressDomain, tabHost],
  );

  // The tab is read asynchronously, so while the options are untouched they follow `origin` once it
  // arrives (R72, O24). The machine ignores an origin it has already seen, so a re-run changes nothing.
  // oxlint-disable-next-line react/refs -- setState during render is allowed; the ref write is only safe because transition returns the same state for a seen origin, so a re-run changes nothing
  if (state.seenOrigin !== origin) dispatch({ type: 'originChanged', origin });

  const view = useMemo(
    () => createView(state.options, status, addressDomain, tabHost),
    [state.options, status, addressDomain, tabHost],
  );

  const mounted = useRef(false);
  const doneTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (doneTimer.current !== null) clearTimeout(doneTimer.current);
    };
  }, []);

  const onCreate = useCallback(() => {
    const before = ref.current;
    const next = dispatch({ type: 'press' });
    // A request starts exactly when this press moved the button from idle to creating.
    if (before.phase !== 'idle' || next.phase !== 'creating') return;
    void (async () => {
      let result: CreateResult;
      try {
        result = await createAlias(buildCreateArgs(next.options));
      } catch {
        result = { ok: false };
      }
      if (!mounted.current) return;
      if (!result.ok) {
        dispatch({ type: 'createFailed' });
        return;
      }
      let copied: boolean;
      try {
        copied = await onCreated(result.alias);
      } catch {
        copied = false;
      }
      if (!mounted.current) return;
      dispatch({ type: 'createSucceeded', copied });
      doneTimer.current = setTimeout(() => {
        doneTimer.current = null;
        dispatch({ type: 'doneElapsed' });
      }, DONE_MS);
    })();
  }, [dispatch, createAlias, onCreated]);

  return {
    options: state.options,
    view,
    open: state.open,
    editing: state.editing,
    phase: state.phase,
    error: state.error,
    trimmed: state.trimmed,
    domainFlagged: state.domainFlagged,
    onTypePrefix: useCallback((value) => dispatch({ type: 'typePrefix', value }), [dispatch]),
    onTypeNote: useCallback((value) => dispatch({ type: 'typeNote', value }), [dispatch]),
    onTypeDomain: useCallback((value) => dispatch({ type: 'typeDomain', value }), [dispatch]),
    onCommitDomain: useCallback(() => dispatch({ type: 'commitDomain' }), [dispatch]),
    onClearDomain: useCallback(() => dispatch({ type: 'clearDomain' }), [dispatch]),
    onToggleOpen: useCallback(() => dispatch({ type: 'toggleOpen' }), [dispatch]),
    onEditing: useCallback((next) => dispatch({ type: 'editing', next }), [dispatch]),
    onCreate,
    onErrorEnd: useCallback(() => dispatch({ type: 'errorEnded' }), [dispatch]),
  };
}
