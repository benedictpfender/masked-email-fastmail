import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  failureNotices,
  SEEN_AFTER_MS,
  type FailureBar,
  type FailureNotices,
} from '../../core/changes/notice';
import type { ChangeRecords } from '../../core/changes/types';
import type { ListView } from '../../core/list/view';
import type { MaskedEmail } from '../../core/types';
import type { RowState } from '../components/AliasRow';
import { usePlatform } from '../platform';

interface UseFailureNoticesInput {
  /** The cached rows. */
  aliases: readonly MaskedEmail[];
  /** The background's records. */
  records: ChangeRecords;
  /** Ids never owed: strip hidden here or a request in flight. */
  suppressed: ReadonlySet<string>;
  /** The list as rendered: a row with a strip is in the DOM. */
  view: ListView;
  rowState: (id: string) => RowState;
  /** The list's IntersectionObserver answers; an absent id has not been answered. */
  visible: ReadonlyMap<string, boolean>;
  /** False in Settings: no bar, no dwell timers. */
  active: boolean;
  /** Receives the ids the bar owes, for a view change to keep (R128). */
  keepRef: RefObject<readonly string[]>;
  /** The dwell before an on-screen strip counts as seen; shortened by tests. */
  seenAfterMs?: number | undefined;
}

export interface FailureNoticesModel {
  bar: FailureBar | null;
  /** The bar was dismissed or its fade finished: its ids are seen and it is gone (R123). */
  onBarClose: () => void;
}

const NO_NOTICES: FailureNotices = { bar: null, onScreen: [] };

/**
 * The failure bar and the seen handshake (O43, R121 to R123). A failure whose strip is on screen
 * counts as seen after `seenAfterMs`; one that is not on screen is owed to the bar, which counts
 * as seen when it ends or is closed.
 */
export function useFailureNotices({
  aliases,
  records,
  suppressed,
  view,
  rowState,
  visible,
  active,
  keepRef,
  seenAfterMs = SEEN_AFTER_MS,
}: UseFailureNoticesInput): FailureNoticesModel {
  const { changes } = usePlatform();
  const markSeen = useCallback(
    (ids: readonly string[]) => {
      // Nobody to tell if it fails: the record then stays unseen and the next open shows it again.
      void (async () => {
        try {
          await changes.markSeen(ids);
        } catch {
          // See above.
        }
      })();
    },
    [changes],
  );

  const notices = useMemo(() => {
    if (!active) return NO_NOTICES;
    // The common case has no failed record and costs no pass over the rows.
    if (!Object.values(records).some((record) => record.status === 'failed')) return NO_NOTICES;
    const rendered = new Set<string>();
    for (const group of view.groups) {
      for (const alias of group.rows) {
        if (rowState(alias.id).failure !== null) rendered.add(alias.id);
      }
    }
    return failureNotices({ records, aliases, ignore: suppressed, rendered, visible });
  }, [active, records, aliases, suppressed, view, rowState, visible]);

  // The key of the bar the user closed; a different key is a different set of failures.
  const [closedKey, setClosedKey] = useState<string | null>(null);
  const bar = notices.bar !== null && notices.bar.key !== closedKey ? notices.bar : null;

  useEffect(() => {
    keepRef.current = bar?.ids ?? [];
  }, [bar, keepRef]);

  const onBarClose = useCallback(() => {
    if (bar === null) return;
    markSeen(bar.ids);
    setClosedKey(bar.key);
  }, [bar, markSeen]);

  // One dwell timer per on-screen unseen failure. It starts when the id enters `onScreen`, is
  // cancelled when the id leaves or the popup unmounts, and does not restart while the record
  // (`id@at`) is the same one.
  const timers = useRef(new Map<string, { stamp: string; timer: ReturnType<typeof setTimeout> }>());
  useEffect(() => {
    const running = timers.current;
    const wanted = new Map<string, string>();
    for (const id of notices.onScreen) wanted.set(id, `${id}@${records[id]?.at ?? 0}`);
    for (const [id, entry] of running) {
      if (wanted.get(id) === entry.stamp) continue;
      clearTimeout(entry.timer);
      running.delete(id);
    }
    for (const [id, stamp] of wanted) {
      if (running.has(id)) continue;
      running.set(id, { stamp, timer: setTimeout(() => markSeen([id]), seenAfterMs) });
    }
  }, [notices, records, seenAfterMs, markSeen]);
  useEffect(() => {
    const running = timers.current;
    return () => {
      for (const entry of running.values()) clearTimeout(entry.timer);
      running.clear();
    };
  }, []);

  return { bar, onBarClose };
}
