import { useCallback, useEffect, useRef, useState } from 'react';
import { KEYS } from '../../core/connection/state';
import type { MaskedEmail } from '../../core/types';
import { usePlatform } from '../platform';
import { useStored } from './useStored';

export interface UnseenCreate {
  /** The marker has been read. */
  loaded: boolean;
  /** The marker names a cached alias that is being pinned: the first paint waits for it. */
  pending: boolean;
  /**
   * Removes the marker if it still names `id`. For the popup that started the create: it pins and
   * copies from the reply, so nothing may be left for the next popup (R96). Never throws.
   */
  drop: (id: string) => Promise<void>;
}

/**
 * Pins an alias that was created while no popup was waiting for it (O27, R96). The background
 * writes `unseenCreateId` together with the new row; this pins the alias under Just created, without
 * copying (the clipboard needs the popup's own user gesture), and removes the marker. If the row is
 * not cached yet, it waits for it. It works for a marker that is already stored at open and for one
 * that arrives while the popup is open.
 */
export function useUnseenCreate(
  aliases: readonly MaskedEmail[],
  showCreated: (alias: MaskedEmail) => void,
): UnseenCreate {
  const { storage } = usePlatform();
  const { value: markerId, loaded } = useStored<string | null>(KEYS.unseenCreateId, null);
  // The marker whose removal has settled; `inFlight` is the one being removed, so the pin runs once.
  const [handledId, setHandledId] = useState<string | null>(null);
  const inFlight = useRef<string | null>(null);

  const target =
    loaded && markerId !== null && markerId !== handledId
      ? aliases.find((alias) => alias.id === markerId)
      : undefined;

  useEffect(() => {
    if (target === undefined || inFlight.current === target.id) return;
    const { id } = target;
    inFlight.current = id;
    showCreated(target);
    storage
      .remove([KEYS.unseenCreateId])
      .catch(() => {
        // Left behind, the marker only pins the same alias on the next open.
      })
      .finally(() => {
        setHandledId(id);
      });
  }, [target, showCreated, storage]);

  const drop = useCallback(
    async (id: string): Promise<void> => {
      try {
        if ((await storage.get<string>(KEYS.unseenCreateId)) === id) {
          await storage.remove([KEYS.unseenCreateId]);
        }
      } catch {
        // Best effort, as above.
      }
    },
    [storage],
  );

  return { loaded, pending: target !== undefined, drop };
}
