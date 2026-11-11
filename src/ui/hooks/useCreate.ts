import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ConnectionStatus } from '../../core/connection/state';
import {
  buildCreateArgs,
  clearDomain as clearDomainOption,
  commitDomain as commitDomainOption,
  createView,
  initialOptions,
  typeDomain as typeDomainOption,
  typeNote as typeNoteOption,
  typePrefix as typePrefixOption,
  type CreateOptions,
  type CreateViewState,
} from '../../core/create/options';
import type { CreateResult } from '../../core/create/service';
import { REASON_DOMAIN } from '../../core/create/wording';
import { siteHost } from '../../core/site';
import type { CreateArgs, MaskedEmail } from '../../core/types';
import type { CreatePhase } from '../components/CreateBar';

/** How long the button keeps "Copied" / "Created" before it returns to Create (§5.2). */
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
  editing: 'prefix' | 'note' | 'domain' | null;
  phase: CreatePhase;
  error: { seq: number } | null;
  trimmed: boolean;
  domainFlagged: boolean;
  onTypePrefix: (value: string) => void;
  onTypeNote: (value: string) => void;
  onTypeDomain: (value: string) => void;
  onCommitDomain: () => void;
  onClearDomain: () => void;
  onToggleOpen: () => void;
  onEditing: (next: 'prefix' | 'note' | 'domain' | null) => void;
  onCreate: () => void;
  onErrorEnd: () => void;
}

/**
 * The state behind the Create bar: its options, panel and the create state machine
 * (idle, creating, copied or created, then idle again), per handoff §5.2 and R72-R88.
 * Requests go through `createAlias`, which the platform runs in the background (R81).
 */
export function useCreate({
  origin,
  status,
  addressDomain,
  createAlias,
  onCreated,
}: UseCreateInput): CreateModel {
  const [options, setOptionsState] = useState(() => initialOptions(origin));
  // True until the user changes an option. The tab is read asynchronously, so while the options are
  // untouched they follow `origin` once it arrives (R72, O24).
  const [pristine, setPristine] = useState(true);
  const [seenOrigin, setSeenOrigin] = useState(origin);
  if (seenOrigin !== origin) {
    setSeenOrigin(origin);
    if (pristine) setOptionsState(initialOptions(origin));
  }
  const setOptions = useCallback(
    (next: CreateOptions | ((current: CreateOptions) => CreateOptions)) => {
      setPristine(false);
      setOptionsState(next);
    },
    [],
  );
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<CreateModel['editing']>(null);
  const [phase, setPhaseState] = useState<CreatePhase>('idle');
  const [error, setError] = useState<{ seq: number } | null>(null);
  const [trimmed, setTrimmed] = useState(false);
  const [domainFlagged, setDomainFlagged] = useState(false);

  const tabHost = origin === null ? null : siteHost(origin);
  const view = useMemo(
    () => createView(options, status, addressDomain, tabHost),
    [options, status, addressDomain, tabHost],
  );

  // The phase also lives in a ref, so two presses in one tick see the same in-flight state.
  const phaseRef = useRef<CreatePhase>('idle');
  const setPhase = useCallback((next: CreatePhase) => {
    phaseRef.current = next;
    setPhaseState(next);
  }, []);
  const mounted = useRef(false);
  const doneTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const errorSeq = useRef(0);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (doneTimer.current !== null) clearTimeout(doneTimer.current);
    };
  }, []);

  // Editing is blocked while a create runs (R84): the handlers below are a second line of defence
  // behind the disabled lines, and read the ref so a press in the same tick is also blocked.
  const onTypePrefix = useCallback(
    (value: string) => {
      if (phaseRef.current === 'creating') return;
      setOptions((current) => typePrefixOption(current, value));
    },
    [setOptions],
  );
  const onTypeNote = useCallback(
    (value: string) => {
      if (phaseRef.current === 'creating') return;
      setOptions((current) => typeNoteOption(current, value));
    },
    [setOptions],
  );
  const onTypeDomain = useCallback(
    (value: string) => {
      if (phaseRef.current === 'creating') return;
      setOptions((current) => typeDomainOption(current, value));
      // The grey "Trimmed" line described the committed text; typing makes it stale.
      setTrimmed(false);
    },
    [setOptions],
  );

  const onCommitDomain = useCallback(() => {
    if (phaseRef.current === 'creating') return;
    const result = commitDomainOption(options);
    setOptions(result.options);
    setTrimmed(result.trimmed);
    setDomainFlagged(result.options.domain !== '');
  }, [options, setOptions]);

  const onClearDomain = useCallback(() => {
    if (phaseRef.current === 'creating') return;
    setOptions((current) => clearDomainOption(current));
    setTrimmed(false);
    setDomainFlagged(false);
  }, [setOptions]);

  const onToggleOpen = useCallback(() => {
    if (view.chevronDisabled || phaseRef.current === 'creating') return;
    if (open) setEditing(null);
    setOpen(!open);
  }, [view.chevronDisabled, open]);

  const onEditing = useCallback((next: CreateModel['editing']) => {
    // Closing a field is always allowed (the press on Create blurs it); opening one is not while creating.
    if (next !== null && phaseRef.current === 'creating') return;
    setEditing(next);
  }, []);

  const onCreate = useCallback(() => {
    if (phaseRef.current !== 'idle') return;
    if (view.disabledReason !== null) {
      // Pressing a greyed button reveals a domain problem; nothing is sent either way.
      if (view.disabledReason === REASON_DOMAIN) setDomainFlagged(true);
      return;
    }
    setPhase('creating');
    setError(null);
    void (async () => {
      let result: CreateResult;
      try {
        result = await createAlias(buildCreateArgs(options));
      } catch {
        result = { ok: false };
      }
      if (!mounted.current) return;
      if (!result.ok) {
        setPhase('idle');
        errorSeq.current += 1;
        setError({ seq: errorSeq.current });
        return;
      }
      let copied: boolean;
      try {
        copied = await onCreated(result.alias);
      } catch {
        copied = false;
      }
      if (!mounted.current) return;
      setPhase(copied ? 'copied' : 'created');
      setOptionsState(initialOptions(origin));
      setPristine(true);
      setTrimmed(false);
      setDomainFlagged(false);
      setOpen(false);
      setEditing(null);
      doneTimer.current = setTimeout(() => {
        doneTimer.current = null;
        setPhase('idle');
      }, DONE_MS);
    })();
  }, [view.disabledReason, options, origin, createAlias, onCreated, setPhase]);

  const onErrorEnd = useCallback(() => {
    setError(null);
  }, []);

  return {
    options,
    view,
    open,
    editing,
    phase,
    error,
    trimmed,
    domainFlagged,
    onTypePrefix,
    onTypeNote,
    onTypeDomain,
    onCommitDomain,
    onClearDomain,
    onToggleOpen,
    onEditing,
    onCreate,
    onErrorEnd,
  };
}
