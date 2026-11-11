import { useEffect, useState } from 'react';
import { usePlatform } from '../platform';

/** How long to wait for the tab query before treating the page as having no site. */
const SITE_TIMEOUT_MS = 500;

/**
 * The current tab's origin, read once on mount (R50). A rejection, or no answer within
 * SITE_TIMEOUT_MS, counts as no site; a result that arrives later is ignored.
 * `loaded` turns true after the read settles, so the list never paints "All aliases" and then
 * switches to the site groups.
 */
export function useCurrentSite(): { origin: string | null; loaded: boolean } {
  const { currentSite } = usePlatform();
  const [state, setState] = useState<{ origin: string | null; loaded: boolean }>({
    origin: null,
    loaded: false,
  });

  useEffect(() => {
    let active = true;
    // Whichever of the answer and the timeout comes first settles it; the other is ignored.
    function settle(origin: string | null) {
      if (!active) return;
      active = false;
      clearTimeout(timer);
      setState({ origin, loaded: true });
    }
    const timer = setTimeout(() => {
      settle(null);
    }, SITE_TIMEOUT_MS);
    void (async () => {
      let origin: string | null;
      try {
        origin = (await currentSite.get())?.origin ?? null;
      } catch {
        origin = null;
      }
      settle(origin);
    })();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [currentSite]);

  return state;
}
