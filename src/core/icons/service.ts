import { KEYS, type ConnectionState } from '../connection/state';
import type { Lock } from '../lock';
import type { KeyValueStore } from '../platform';
import type { SiteIcons } from './types';
import { isIconSource, isSiteKeyShape, isStoredIcon, parseSiteIcons } from './validate';

/** Re-encodes a `data:` source as a small PNG data URL; null when it cannot be decoded within the decode timeout (a stuck image must not hold the event page open). */
export type Rasterise = (source: string) => Promise<string | null>;

export interface IconService {
  /** Stores the rasterised icon of a site. Never throws; a bad input or a failure stores nothing. */
  save(key: string, source: string): Promise<void>;
}

export function createIconService(deps: {
  store: KeyValueStore;
  /** Guards the read-modify-write of `icons`, shared with `aliases`, `changes` and `clearToken`. */
  lock: Lock;
  rasterise: Rasterise;
}): IconService {
  const { store, lock, rasterise } = deps;

  /** Locked: no request and no rasterise in it. Writes only a site with no usable icon yet. */
  function write(key: string, png: string): Promise<void> {
    return lock.run(async () => {
      const connection = await store.get<ConnectionState>(KEYS.connection);
      const account = connection?.account;
      if (typeof account !== 'string' || account === '') return;
      const stored = parseSiteIcons(await store.get<unknown>(KEYS.icons));
      const sites = stored?.account === account ? stored.sites : {};
      // First seen wins: a site that already has a usable icon keeps it.
      if (isStoredIcon(sites[key])) return;
      await store.set({
        [KEYS.icons]: { account, sites: { ...sites, [key]: png } } satisfies SiteIcons,
      });
    });
  }

  async function save(key: string, source: string): Promise<void> {
    if (!isSiteKeyShape(key) || !isIconSource(source)) return;
    const png = await rasterise(source);
    if (!isStoredIcon(png)) return;
    await write(key, png);
  }

  return {
    async save(key, source) {
      try {
        await save(key, source);
      } catch {
        // A failed save leaves the stored icons as they were.
      }
    },
  };
}
