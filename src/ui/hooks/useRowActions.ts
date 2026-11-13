import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { effectiveAliases } from '../../core/changes/display';
import {
  initialRows,
  overlayPatches,
  transition,
  type RowsEvent,
  type RowsRequest,
  type RowsState,
} from '../../core/changes/rows';
import type { ChangeRecords } from '../../core/changes/types';
import { failureText } from '../../core/changes/wording';
import type { MaskedEmail } from '../../core/types';
import { usePlatform } from '../platform';
import type { RowActions, RowState } from '../components/AliasRow';

interface UseRowActionsInput {
  /** The cached rows (confirmed values only). */
  aliases: readonly MaskedEmail[];
  /** The background's records of changes in flight or failed (R103). */
  records: ChangeRecords;
  /** True once `records` holds what storage has, not the empty fallback. */
  recordsLoaded: boolean;
}

export interface RowActionsModel {
  /** What the popup shows: the cache with the overlay and pending records applied (R104). */
  aliases: readonly MaskedEmail[];
  /** Ids of the rows that stay in the list although they no longer match the view (R108). */
  held: ReadonlySet<string>;
  /** What a row shows beyond its alias; the same object for as long as its content is unchanged. */
  rowState: (id: string) => RowState;
  /** False when no record is failed, so no row can show a strip and the list can skip looking. */
  hasFailures: boolean;
  /** The rows' handlers, one stable object. */
  actions: RowActions;
  /**
   * Ids whose strip is hidden here or whose request is in flight: never owed to the failure bar
   * (R123).
   */
  suppressed: ReadonlySet<string>;
  /** The ids the failure bar owes, kept by a view change instead of dismissed (R128). */
  keepRef: { current: readonly string[] };
  /** The failure bar's Show: holds and outlines only this row, closes undo bars and the question (R124). */
  showRow: (id: string) => void;
  /** The filter, sort or search changed: release the held rows, the bars and the strips (R36). */
  onViewChange: () => void;
}

const NO_OPTIMISTIC_STATE = initialRows();

// A row state has few possible contents, so each is made once and shared: a memoised row then
// skips rendering while its content is unchanged, whatever else happened in the list.
const interned = new Map<string, RowState>();

function rowStateOf(
  undo: boolean,
  confirming: boolean,
  failure: string | null,
  outlined: boolean,
  showSeq: number,
): RowState {
  const key = `${undo}|${confirming}|${outlined}|${showSeq}|${failure ?? ''}`;
  let state = interned.get(key);
  if (state === undefined) {
    state = { undo, confirming, failure, outlined, showSeq };
    interned.set(key, state);
  }
  return state;
}

function ignore(): void {
  // A failed send or dismiss has no one to tell: the outcome is read from storage.
}

/**
 * The popup's row actions (O32, R102, R104): the pure reducer from `core/changes/rows` plus its
 * effects. The state sits in `useState` and in a ref that follows every transition synchronously,
 * so two events in one tick see each other (R100). Events are dispatched from handlers only.
 */
export function useRowActions({
  aliases,
  records,
  recordsLoaded,
}: UseRowActionsInput): RowActionsModel {
  const { changes } = usePlatform();
  const [state, setState] = useState<RowsState>(initialRows);
  const ref = useRef(state);

  // The reducer reads the records when an event happens, so it needs the latest ones. A layout
  // effect, declared before the one that opens the popup, so that one reads the loaded records.
  const latestRecords = useRef(records);
  useLayoutEffect(() => {
    latestRecords.current = records;
  }, [records]);

  const dispatch = useCallback(
    function run(event: RowsEvent): void {
      const result = transition(ref.current, event, { records: latestRecords.current });
      ref.current = result.state;
      setState(result.state);
      if (result.dismiss.length > 0) {
        const ids = result.dismiss;
        void (async () => {
          try {
            await changes.dismiss(ids);
          } catch {
            ignore();
          }
        })();
      }
      if (result.request !== null) {
        // The token tells this request's reply from an older one's; the message guard rejects it.
        const { token, ...request }: RowsRequest = result.request;
        void (async () => {
          try {
            await changes.apply(request);
          } catch {
            // The row then simply reverts, with no strip (R104).
            ignore();
          }
          run({ type: 'replied', id: request.id, token });
        })();
      }
    },
    [changes],
  );

  // Once per open, in the commit where the records first load: hide and dismiss the failures a
  // popup has already shown for their time (R121). A layout effect, so a seen strip never paints.
  const opened = useRef(false);
  useLayoutEffect(() => {
    if (!recordsLoaded || opened.current) return;
    opened.current = true;
    dispatch({ type: 'popupOpened' });
  }, [recordsLoaded, dispatch]);

  const { overlay, held, undo } = state;
  const patches = useMemo(() => overlayPatches({ ...NO_OPTIMISTIC_STATE, overlay }), [overlay]);
  const effective = useMemo(
    () => effectiveAliases(aliases, records, patches),
    [aliases, records, patches],
  );
  const heldIds = useMemo(() => new Set(held), [held]);
  const { hidden } = state;
  const suppressed = useMemo(
    () => new Set([...hidden, ...Object.keys(overlay)]),
    [hidden, overlay],
  );
  // Written by the failure bar's hook; read when the view changes.
  const keepRef = useRef<readonly string[]>([]);

  // The Undo bar belongs to a row that shows as deleted. The reducer keeps its entry after a
  // failed delete (it cannot see the records), and the row is then a normal card again.
  const barIds = useMemo(() => {
    const ids = new Set<string>();
    for (const id of Object.keys(undo)) {
      if (effective.some((alias) => alias.id === id && alias.state === 'deleted')) ids.add(id);
    }
    return ids;
  }, [undo, effective]);

  const hasFailures = useMemo(
    () => Object.values(records).some((record) => record.status === 'failed'),
    [records],
  );
  const { confirmId, outlined, showSeq } = state;
  const rowState = useCallback(
    (id: string): RowState => {
      const record = records[id];
      // A request in flight replaces the strip: Retry or a new switch gives feedback at once.
      const failure =
        record?.status === 'failed' && !(id in overlay) && !hidden.includes(id)
          ? failureText(record.kind)
          : null;
      const shown = outlined === id;
      return rowStateOf(barIds.has(id), confirmId === id, failure, shown, shown ? showSeq : 0);
    },
    [records, overlay, hidden, barIds, confirmId, outlined, showSeq],
  );

  const actions = useMemo<RowActions>(() => {
    // Anything done to a row other than answering the question closes an open one. The reducer
    // keeps `confirmId` through a switch or an edit, and the confirm row is shown expanded.
    const closeConfirm = (): void => {
      if (ref.current.confirmId !== null) dispatch({ type: 'cancelDelete' });
    };
    return {
      onSwitch(alias) {
        closeConfirm();
        dispatch({ type: 'switch', id: alias.id, state: alias.state });
      },
      onDelete(alias) {
        dispatch({
          type: 'delete',
          id: alias.id,
          state: alias.state,
          lastMessageAt: alias.lastMessageAt,
          now: Date.now(),
        });
      },
      onDeleteAnyway(alias) {
        dispatch({ type: 'deleteAnyway', id: alias.id, state: alias.state });
      },
      onCancelDelete() {
        dispatch({ type: 'cancelDelete' });
      },
      onUndo(id) {
        dispatch({ type: 'undo', id });
      },
      onUndoExpired(id) {
        dispatch({ type: 'undoExpired', id });
      },
      onRestore(alias) {
        closeConfirm();
        dispatch({ type: 'restore', id: alias.id });
      },
      onSaveNote(alias, text) {
        closeConfirm();
        dispatch({ type: 'saveNote', id: alias.id, current: alias.description, value: text });
      },
      onRetry(id) {
        closeConfirm();
        dispatch({ type: 'retry', id });
      },
      onDismissFailure(id) {
        dispatch({ type: 'dismissFailure', id });
      },
      onFadeEnd(id) {
        dispatch({ type: 'released', id });
      },
      onUse(id) {
        closeConfirm();
        dispatch({ type: 'rowUsed', id });
      },
    };
  }, [dispatch]);

  const onViewChange = useCallback(() => {
    const current = ref.current;
    const nothingToRelease =
      current.held.length === 0 &&
      current.hidden.length === 0 &&
      current.confirmId === null &&
      current.outlined === null &&
      Object.keys(current.undo).length === 0 &&
      !Object.values(latestRecords.current).some((record) => record.status === 'failed');
    if (nothingToRelease) return;
    dispatch({ type: 'viewChanged', keep: keepRef.current });
  }, [dispatch]);

  const showRow = useCallback(
    (id: string) => {
      dispatch({ type: 'showRow', id });
    },
    [dispatch],
  );

  return {
    aliases: effective,
    held: heldIds,
    rowState,
    hasFailures,
    actions,
    suppressed,
    keepRef,
    showRow,
    onViewChange,
  };
}
