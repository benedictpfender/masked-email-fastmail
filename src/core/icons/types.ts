/** Saved site icons: one stored object, only the background writes it. */
export interface SiteIcons {
  /** The account (session.username) the icons belong to. */
  account: string;
  /** Site key (from siteKey) to a `data:image/png;base64,…` URL. */
  sites: Record<string, string>;
}

/** Longest `favIconUrl` the background will look at. */
export const MAX_SOURCE_CHARS = 262_144;
/** Longest stored icon, as a data URL. */
export const MAX_ICON_CHARS = 16_384;
/** Largest side of a stored icon in px. */
export const MAX_ICON_PX = 64;
/** How long a decode may take before the icon is dropped. */
export const DECODE_TIMEOUT_MS = 2_000;
/** Every stored icon starts with this. */
export const PNG_PREFIX = 'data:image/png;base64,';
