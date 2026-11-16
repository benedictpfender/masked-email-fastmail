import { useEffect, useState } from 'react';
import { usePlatform } from '../platform';

/** How long to wait for the tab query before treating the page as having no site. */
const SITE_TIMEOUT_MS = 500;

interface CurrentSiteState {
  origin: string | null;
  /** The tab's icon as the browser reports it; any string, so the caller checks it is a `data:` URL. */
  favIconUrl: string | null;
  loaded: boolean;
}

/**
 * The current tab's origin and icon, read once on mount (R50). A rejection, or no answer within
 * SITE_TIMEOUT_MS, counts as no site; a result that arrives later is ignored.
 * `loaded` turns true after the read settles, so the list never paints "All aliases" and then
 * switches to the site groups.
 */
export function useCurrentSite(): CurrentSiteState {
  const { currentSite } = usePlatform();
  const [state, setState] = useState<CurrentSiteState>({
    origin: null,
    favIconUrl: null,
    loaded: false,
  });

  useEffect(() => {
    let active = true;
    // Whichever of the answer and the timeout comes first settles it; the other is ignored.
    function settle(site: { origin: string; favIconUrl: string | null } | null) {
      if (!active) return;
      active = false;
      clearTimeout(timer);
      setState({
        origin: site?.origin ?? null,
        favIconUrl: site?.favIconUrl ?? null,
        loaded: true,
      });
    }
    const timer = setTimeout(() => {
      settle(null);
    }, SITE_TIMEOUT_MS);
    void (async () => {
      let site: { origin: string; favIconUrl: string | null } | null;
      try {
        site = await currentSite.get();
      } catch {
        site = null;
      }
      settle(site);
    })();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [currentSite]);

  return state;
}
