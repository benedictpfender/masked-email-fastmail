import { MAX_ICON_CHARS, MAX_SOURCE_CHARS, PNG_PREFIX, type SiteIcons } from './types';

/** MIME types a saved icon's source may have (R136). */
const SOURCE_MIMES: ReadonlySet<string> = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/bmp',
  'image/x-icon',
  'image/vnd.microsoft.icon',
  'image/svg+xml',
]);

const MAX_KEY_CHARS = 253;
const SITE_KEY = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/;
const DATA_MIME = /^data:([^;,]+)[;,]/i;

/** The lower-cased MIME type of a `data:` URL, or null when the source has none. */
export function iconMime(source: string): string | null {
  const match = DATA_MIME.exec(source);
  return match?.[1] === undefined ? null : match[1].toLowerCase();
}

/** R136 source rule: a `data:` URL of an allowed image type, at most MAX_SOURCE_CHARS long. */
export function isIconSource(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > MAX_SOURCE_CHARS) return false;
  const mime = iconMime(value);
  return mime !== null && SOURCE_MIMES.has(mime);
}

/** R136 key rule: a lower-case host made of letters, digits and inner hyphens, at most 253 characters. */
export function isSiteKeyShape(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_KEY_CHARS && SITE_KEY.test(value);
}

/** A saved icon: the background's own PNG output, within the size cap (R137). */
export function isStoredIcon(value: unknown): value is string {
  return (
    typeof value === 'string' && value.length <= MAX_ICON_CHARS && value.startsWith(PNG_PREFIX)
  );
}

const NO_ICONS: ReadonlyMap<string, string> = new Map();

/** The sites of a stored `icons` value with bad entries dropped; empty when the value is not a SiteIcons. */
export function usableIcons(value: unknown): ReadonlyMap<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return NO_ICONS;
  const { account, sites } = value as { account?: unknown; sites?: unknown };
  if (typeof account !== 'string') return NO_ICONS;
  if (typeof sites !== 'object' || sites === null || Array.isArray(sites)) return NO_ICONS;
  const usable = new Map<string, string>();
  for (const [key, icon] of Object.entries(sites)) {
    if (isSiteKeyShape(key) && isStoredIcon(icon)) usable.set(key, icon);
  }
  return usable;
}

/** A stored `icons` value that has the SiteIcons shape (a non-empty string account, an object of sites), else null. Entries of `sites` are not checked; see usableIcons. */
export function parseSiteIcons(value: unknown): SiteIcons | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const { account, sites } = value as { account?: unknown; sites?: unknown };
  if (typeof account !== 'string' || account === '') return null;
  if (typeof sites !== 'object' || sites === null || Array.isArray(sites)) return null;
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- storage boundary: the entries are checked where they are used (usableIcons, isStoredIcon)
  return { account, sites: sites as Record<string, string> };
}
