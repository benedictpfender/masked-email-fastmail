/**
 * Host-shape helpers shared by the Create panel's domain logic and the background's create
 * message check (O62). This module must not import `tldts` or `../site`: the background reaches it, and the
 * public-suffix list is far too big to ship there (R94, enforced by background-imports.test.ts).
 */

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const BRACKETED_IPV6 = /^\[[0-9a-f:.]*:[0-9a-f:.]*\]$/;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

const MAX_HOST_LENGTH = 253;

/** The hostname the URL parser gives for `https://<authority>`, or null when it refuses. */
export function urlHostname(authority: string): string | null {
  try {
    return new URL(`https://${authority}`).hostname;
  } catch {
    return null;
  }
}

/** A bracketed IPv6 literal the URL parser accepts unchanged, so `[dead]`, `[:::]` and `[1]` fail. */
export function isBracketedIpv6(host: string): boolean {
  return BRACKETED_IPV6.test(host) && urlHostname(host) === host;
}

export function isIpLiteral(host: string): boolean {
  return IPV4.test(host) || isBracketedIpv6(host);
}

/**
 * Label shape only (no "must have a dot" rule): 1-253 characters, dot-separated labels of 1-63
 * `a-z0-9-` characters that neither start nor end with "-". Also accepts IPv4 and bracketed IPv6.
 */
export function isLegalHost(host: string): boolean {
  if (host === '' || host.length > MAX_HOST_LENGTH) return false;
  if (isIpLiteral(host)) return true;
  return host.split('.').every((label) => LABEL.test(label));
}
