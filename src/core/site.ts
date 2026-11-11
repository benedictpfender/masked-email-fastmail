import { parse } from 'tldts';

/**
 * Site helpers for `forDomain`, which Fastmail stores as an origin ("https://www.example.com").
 * siteHost is the display host (only a leading "www." is stripped); siteKey is the grouping key
 * (the registrable domain, via the Public Suffix List).
 */

/** Parses an origin, a URL or a bare host to its lower-cased hostname, or null. */
function parseHostname(forDomain: string): string | null {
  const trimmed = forDomain.trim();
  if (trimmed === '') return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let host: string;
  try {
    host = new URL(withScheme).hostname;
  } catch {
    return null;
  }
  return host === '' ? null : host.toLowerCase();
}

/** Hostname for display, or null for "no site". Accepts an origin, a URL or a bare host. */
export function siteHost(forDomain: string): string | null {
  const host = parseHostname(forDomain);
  return host === null ? null : host.replace(/^www\./, '');
}

/**
 * Grouping key (O17): the registrable domain, so login.github.com and github.com share a key.
 * Private Public Suffix List entries are ignored (tldts default), so a.github.io and b.github.io
 * both give "github.io". IP addresses and "localhost" key on the full host. When tldts finds no
 * registrable domain (for example a bare public suffix such as "co.uk"), the lower-cased host is
 * the key (R40). Null for no site.
 */
export function siteKey(forDomain: string): string | null {
  const host = parseHostname(forDomain);
  if (host === null) return null;
  const parsed = parse(host);
  if (parsed.isIp || host === 'localhost') return host;
  return parsed.domain ?? host;
}

/** The tile letter for a site key: its first letter or digit (R40), upper case; "@" for none. */
export function tileLetterFromKey(key: string | null): string {
  const match = key?.match(/[a-z0-9]/i);
  return match ? match[0].toUpperCase() : '@';
}

/** The tile letter for a `forDomain`: the first letter or digit of its site key. */
export function tileLetter(forDomain: string): string {
  return tileLetterFromKey(siteKey(forDomain));
}
