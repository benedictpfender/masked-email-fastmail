/**
 * Site helpers for `forDomain`, which Fastmail stores as an origin ("https://www.example.com").
 *
 * TEMPORARY: siteHost strips only a leading "www.". Grouping by registrable domain
 * (login.github.com with github.com, example.co.uk) needs the Public Suffix List
 * via tldts, which arrives with the list milestone (handoff §20).
 */

/** Hostname for display, or null for "no site". Accepts an origin, a URL or a bare host. */
export function siteHost(forDomain: string): string | null {
  const trimmed = forDomain.trim();
  if (trimmed === '') return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let host: string;
  try {
    host = new URL(withScheme).hostname;
  } catch {
    return null;
  }
  if (host === '') return null;
  return host.replace(/^www\./, '');
}

/** The tile letter: first letter or digit of the host, upper case; "@" for no site. */
export function tileLetter(forDomain: string): string {
  const host = siteHost(forDomain);
  const match = host?.match(/[a-z0-9]/i);
  return match ? match[0].toUpperCase() : '@';
}
