import { siteHost, siteKey } from '../site';

/**
 * Domain helpers for the Create panel: normalising typed input (R73), validating it (R73), the
 * default from the active tab (O24) and the automatic prefix (R72).
 */

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const BRACKETED_IPV6 = /^\[[0-9a-f:.]+\]$/;
const BRACKETED_IPV6_WITH_PORT = /^(\[[0-9a-f:.]+\])(:\d+)?$/;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const URL_CHARACTERS = /[/:?#@]/;
const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//;

const MAX_HOST_LENGTH = 253;
const MAX_PREFIX_LENGTH = 64;

function isIpLiteral(host: string): boolean {
  return IPV4.test(host) || BRACKETED_IPV6.test(host);
}

/**
 * Normalises the text of the domain line (R73): trimmed, lower-cased, a leading "www." removed.
 * Text containing `/ : ? # @` is parsed as a URL and reduced to its hostname (`trimmed: true`
 * for the "Trimmed to the site's domain" line). If that fails the text comes back as typed.
 */
export function normaliseDomain(raw: string): { host: string; trimmed: boolean } {
  const text = raw.trim().toLowerCase();
  if (text === '') return { host: '', trimmed: false };

  const ipv6 = BRACKETED_IPV6_WITH_PORT.exec(text);
  if (ipv6) return { host: ipv6[1] ?? text, trimmed: ipv6[2] !== undefined };

  if (!URL_CHARACTERS.test(text)) {
    return { host: text.replace(/^www\./, ''), trimmed: false };
  }

  try {
    const hostname = new URL(SCHEME.test(text) ? text : `https://${text}`).hostname;
    if (hostname === '') return { host: text, trimmed: false };
    return { host: hostname.replace(/^www\./, ''), trimmed: true };
  } catch {
    return { host: text, trimmed: false };
  }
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

/**
 * R73: empty is valid (no site). Otherwise a legal host that has a dot, is `localhost` or an IP
 * literal, or equals the tab's own host.
 */
export function isValidDomain(host: string, tabHost: string | null): boolean {
  if (host === '') return true;
  if (!isLegalHost(host)) return false;
  return host.includes('.') || host === 'localhost' || isIpLiteral(host) || host === tabHost;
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
    .slice(0, MAX_PREFIX_LENGTH);
}
