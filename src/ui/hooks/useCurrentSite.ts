import { useEffect, useState } from 'react';
import { usePlatform } from '../platform';

/**
 * The current tab's origin, read once on mount (R50). A rejection counts as no site.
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
    void (async () => {
      let origin: string | null;
      try {
        origin = (await currentSite.get())?.origin ?? null;
      } catch {
        origin = null;
      }
      if (active) setState({ origin, loaded: true });
    })();
    return () => {
      active = false;
    };
  }, [currentSite]);

  return state;
}
