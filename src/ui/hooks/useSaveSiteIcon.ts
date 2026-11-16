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
}

/**
 * Asks the background to save the tab's icon (R140), at most once per open and fire and forget.
 * After the first paint, when the user has a non-pending alias for the tab's site (O47); or after
 * a create on that site, when none was sent yet. Only a `data:` icon is sent (O52).
 */
export function useSaveSiteIcon({ ready, origin, favIconUrl, aliases }: SaveSiteIconInput): {
  afterCreate: (alias: MaskedEmail) => void;
} {
  const { icons } = usePlatform();
  const sent = useRef(false);
  const checked = useRef(false);

  const send = useCallback(
    (key: string, source: string) => {
      sent.current = true;
      icons.save(key, source).catch(() => {
        // Fire and forget: the next open tries again.
      });
    },
    [icons],
  );

  // The cached list is checked once, after the first paint, and stops at the first matching alias.
  useEffect(() => {
    if (!ready || checked.current) return;
    checked.current = true;
    const key = shouldSaveIcon({ origin, favIconUrl, aliases });
    if (key !== null && favIconUrl !== null) send(key, favIconUrl);
  }, [ready, origin, favIconUrl, aliases, send]);

  const afterCreate = useCallback(
    (alias: MaskedEmail) => {
      if (sent.current || origin === null || favIconUrl === null) return;
      if (!favIconUrl.startsWith('data:') || !createdOnSite(origin, alias)) return;
      // The key is the tab's, never the create's edited domain (R140); createdOnSite made them equal.
      const key = siteKey(origin);
      if (key !== null) send(key, favIconUrl);
    },
    [origin, favIconUrl, send],
  );

  return { afterCreate };
}
