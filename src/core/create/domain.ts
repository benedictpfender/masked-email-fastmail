import { siteHost, siteKey } from '../site';
import { isBracketedIpv6, isIpLiteral, isLegalHost, urlHostname } from './host';
import { MAX_PREFIX } from './wording';

/**
 * Domain helpers for the Create panel: normalising typed input (R73), validating it (R73), the
 * default from the active tab (O24) and the automatic prefix (R72).
 */

const BRACKETED_IPV6_WITH_PORT = /^(\[[0-9a-f:.]*:[0-9a-f:.]*\])(:\d+)?$/;
const URL_CHARACTERS = /[/:?#@]/;
const NON_ASCII = /[\u0080-\uffff]/;
const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//;

/**
 * Normalises the text of the domain line (R73): trimmed, lower-cased, a leading "www." removed.
 * Text containing `/ : ? # @` is parsed as a URL and reduced to its hostname (`trimmed: true`
 * for the "Trimmed to the site's domain" line). If that fails the text comes back as typed.
 */
export function normaliseDomain(raw: string): { host: string; trimmed: boolean } {
  const text = raw.trim().toLowerCase();
  if (text === '') return { host: '', trimmed: false };

  const ipv6 = BRACKETED_IPV6_WITH_PORT.exec(text);
  if (ipv6) {
    const hostname = urlHostname(text);
    // An unparsable literal (`[dead]`) falls through and comes back as typed below.
    if (hostname !== null && isBracketedIpv6(hostname)) {
      return { host: hostname, trimmed: ipv6[2] !== undefined };
    }
  }

  // Non-ASCII text goes through the URL parser too, which converts it to punycode. That alone is
  // not "trimmed": only dropping a scheme, path, query, port or credentials is.
  const hasUrlParts = URL_CHARACTERS.test(text);
  if (!hasUrlParts && !NON_ASCII.test(text)) {
    return { host: text.replace(/^www\./, ''), trimmed: false };
  }

  try {
    const hostname = new URL(SCHEME.test(text) ? text : `https://${text}`).hostname;
    if (hostname === '') return { host: text, trimmed: false };
    return { host: hostname.replace(/^www\./, ''), trimmed: hasUrlParts };
  } catch {
    return { host: text, trimmed: false };
  }
}

/**
 * R73: empty is valid (no site). The tab's own host is always valid, whatever its shape, because
 * the default from the tab must never be invalid. Otherwise a legal host that has a dot, is
 * `localhost` or is an IP literal.
 */
export function isValidDomain(host: string, tabHost: string | null): boolean {
  if (host === '' || host === tabHost) return true;
  if (!isLegalHost(host)) return false;
  return host.includes('.') || host === 'localhost' || isIpLiteral(host);
}

/** O24: the tab's full host with a leading "www." stripped, or '' for no site. */
export function defaultDomain(origin: string | null): string {
  if (origin === null) return '';
  return siteHost(origin) ?? '';
}

/**
 * R72: the first label of the site key, keeping only `a-z`, `0-9` and `_`, cut to 64 characters.
 * IP addresses and hosts with no site key give ''.
 */
export function autoPrefix(host: string): string {
  const key = siteKey(host);
  if (key === null || isIpLiteral(key)) return '';
  const label = key.split('.')[0] ?? '';
  return label
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, MAX_PREFIX);
}
