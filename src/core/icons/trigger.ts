import { siteKey } from '../site';
import type { MaskedEmail } from '../types';

/**
 * Which site key the tab's icon should be saved under, or null (O47, O52, R140). The tab needs a
 * site key and a `data:` icon, and the cached list a non-`pending` alias with the same site key
 * (a deleted or disabled alias counts: the user has had an alias there). The scan stops at the
 * first match, and site keys are cached by `forDomain`, as in the list view. Imports `site.ts`,
 * so the popup only (R94).
 */
export function shouldSaveIcon(input: {
  origin: string | null;
  favIconUrl: string | null;
  aliases: readonly MaskedEmail[];
}): string | null {
  const { origin, favIconUrl, aliases } = input;
  if (origin === null || favIconUrl === null || !favIconUrl.startsWith('data:')) return null;
  const key = siteKey(origin);
  if (key === null) return null;
  const keyCache = new Map<string, string | null>();
  for (const alias of aliases) {
    if (alias.state === 'pending') continue;
    let aliasKey = keyCache.get(alias.forDomain);
    if (aliasKey === undefined) {
      aliasKey = siteKey(alias.forDomain);
      keyCache.set(alias.forDomain, aliasKey);
    }
    if (aliasKey === key) return key;
  }
  return null;
}

/** The alias just created is for the tab's site: the site keys are equal (R140). */
export function createdOnSite(origin: string | null, alias: MaskedEmail): boolean {
  if (origin === null) return false;
  const key = siteKey(origin);
  return key !== null && key === siteKey(alias.forDomain);
}
