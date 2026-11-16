import { useCallback, useEffect, useRef } from 'react';
import { createdOnSite, shouldSaveIcon } from '../../core/icons/trigger';
import { siteKey } from '../../core/site';
import type { MaskedEmail } from '../../core/types';
import { usePlatform } from '../platform';

interface SaveSiteIconInput {
  /** The first paint is done: the tab and the cached list are read. */
  ready: boolean;
  origin: string | null;
  favIconUrl: string | null;
  aliases: readonly MaskedEmail[];
  /** The saved icons by site key: a site that has one is never sent again (O53). */
  stored: ReadonlyMap<string, string>;
}

/**
 * Asks the background to save the tab's icon (R140), at most once per open and fire and forget.
 * After the first paint, when the user has a non-pending alias for the tab's site (O47); or after
 * a create on that site, when none was sent yet. Only a `data:` icon is sent (O52), and only for a
 * site with no saved icon: the first one seen stays (O53).
 */
export function useSaveSiteIcon({
  ready,
  origin,
  favIconUrl,
  aliases,
  stored,
}: SaveSiteIconInput): {
  afterCreate: (alias: MaskedEmail) => void;
} {
  const { icons } = usePlatform();
  const sent = useRef(false);

  const send = useCallback(
    (key: string, source: string) => {
      sent.current = true;
      icons.save(key, source).catch(() => {
        // Fire and forget: the next open tries again.
      });
    },
    [icons],
  );

  // After the first paint, until something is sent: the cached list is checked again when it (or
  // the tab) changes, so an alias that arrives with a sync still saves the icon. It stops at the
  // first matching alias, and nothing is sent twice in one mount.
  useEffect(() => {
    if (!ready || sent.current) return;
    const key = shouldSaveIcon({ origin, favIconUrl, stored, aliases });
    if (key !== null && favIconUrl !== null) send(key, favIconUrl);
  }, [ready, origin, favIconUrl, aliases, stored, send]);

  const afterCreate = useCallback(
    (alias: MaskedEmail) => {
      if (sent.current || origin === null || favIconUrl === null) return;
      if (!favIconUrl.startsWith('data:') || !createdOnSite(origin, alias)) return;
      // The key is the tab's, never the create's edited domain (R140); createdOnSite made them equal.
      const key = siteKey(origin);
      if (key !== null && !stored.has(key)) send(key, favIconUrl);
    },
    [origin, favIconUrl, stored, send],
  );

  return { afterCreate };
}
