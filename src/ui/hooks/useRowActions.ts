import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { effectiveAliases, rowView, type RowState } from '../../core/changes/display';
import { initialRows, transition, type RowsEvent, type RowsState } from '../../core/changes/rows';
import type { ChangeRecords } from '../../core/changes/types';
import type { MaskedEmail } from '../../core/types';
import { usePlatform } from '../platform';
import type { RowActions } from '../components/AliasRow';

interface UseRowActionsInput {
  /** The cached rows (confirmed values only). */
  aliases: readonly MaskedEmail[];
  /** The background's records of changes in flight or failed (R103). */
  records: ChangeRecords;
  /** True once `records` holds what storage has, not the empty fallback. */
  recordsLoaded: boolean;
  /** The list is up: only then is a failed record shown, so only then is it copied (O60). */
  active: boolean;
}

export interface RowActionsModel {
  /** What the popup shows: the cache with the overlay and pending records applied (R104). */
  aliases: readonly MaskedEmail[];
  /** Ids of the rows that stay in the list although they no longer match the view (R108). */
  held: ReadonlySet<string>;
  /** What a row shows beyond its alias. */
  rowState: (id: string) => RowState;
  /** The rows' handlers, one stable object. */
  actions: RowActions;
  /** The ids the failure bar shows, kept by a view change (R177). */
  keepRef: { current: readonly string[] };
  /** The failure bar's Show: holds and outlines only this row, closes undo bars and the question (R124). */
  showRow: (id: string) => void;
  /** The filter, sort or search changed: release the held rows, the bars and the strips (R36). */
  onViewChange: () => void;
  /** The reducer's state, for the failure bar. */
  state: RowsState;
}

const IDLE_ROW: RowState = {
  undo: false,
  confirming: false,
  failure: null,
  outlined: false,
  showSeq: 0,
};

function ignore(): void {
  // A failed send or dismiss has no one to tell: the outcome is read from storage.
}

/**
 * The popup's row actions (O32, R102, R104): the pure reducer from `core/changes/rows` plus its
 * effects. The state sits in `useState` and in a ref that follows every transition synchronously,
 * so two events in one tick see each other (R100). Events are dispatched from handlers and
 * effects, never in render.
 */
export function useRowActions({
  aliases,
  records,
  recordsLoaded,
  active,
}: UseRowActionsInput): RowActionsModel {
  const { changes } = usePlatform();
  const [state, setState] = useState<RowsState>(initialRows);
  const ref = useRef(state);

  const dispatch = useCallback(
    function run(event: RowsEvent): void {
      const result = transition(ref.current, event);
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
      const { request } = result;
      if (request !== null) {
        // The overlay entry this send left: its reply settles only this object, not a newer one.
        const patch = result.state.overlay[request.id];
        void (async () => {
          try {
            await changes.apply(request);
          } catch {
            // The row reverts, and a strip it had comes back (R104, O63).
            ignore();
          }
          if (patch !== undefined) run({ type: 'settled', id: request.id, patch });
        })();
      }
    },
    [changes],
  );

  // While the list is up, a failed record is copied and dismissed in the commit that brings it
  // (O60), or, while its alias has an overlay entry, in the commit that clears the entry. A layout
  // effect, so the copy is there before the paint and before a view change reads the bar. A second
  // run with the same records finds nothing new, so StrictMode dismisses once.
  const { overlay } = state;
  useLayoutEffect(() => {
    if (!active || !recordsLoaded) return;
    dispatch({ type: 'recordsChanged', records, aliases });
  }, [active, recordsLoaded, records, aliases, overlay, dispatch]);

  const effective = useMemo(
    () => effectiveAliases(aliases, records, overlay),
    [aliases, records, overlay],
  );
  const { held } = state;
  const heldIds = useMemo(() => new Set(held), [held]);
  const byId = useMemo(() => new Map(effective.map((alias) => [alias.id, alias])), [effective]);
  // Written by App from the failure bar; read when the view changes.
  const keepRef = useRef<readonly string[]>([]);

  const rowState = useCallback(
    (id: string): RowState => {
      const alias = byId.get(id);
      return alias === undefined ? IDLE_ROW : rowView(state, alias, records);
    },
    [byId, state, records],
  );

  const actions = useMemo<RowActions>(
    () => ({
      onSwitch(alias) {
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
        dispatch({ type: 'restore', id: alias.id });
      },
      onSaveNote(alias, text) {
        dispatch({ type: 'saveNote', id: alias.id, current: alias.description, value: text });
      },
      onRetry(id) {
        dispatch({ type: 'retry', id });
      },
      onDismissFailure(id) {
        dispatch({ type: 'dismissFailure', id });
      },
      onFadeEnd(id) {
        dispatch({ type: 'released', id });
      },
      onUse(id) {
        dispatch({ type: 'rowUsed', id });
      },
    }),
    [dispatch],
  );

  const onViewChange = useCallback(() => {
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
    actions,
    keepRef,
    showRow,
    onViewChange,
    state,
  };
}
