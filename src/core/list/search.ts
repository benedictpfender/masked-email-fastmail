import { siteHost } from '../site';
import type { MaskedEmail } from '../types';

/** Trimmed and lower-cased. */
export function normaliseQuery(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * q must already be normalised. '' matches everything. Substring match on the email, the display
 * host (siteHost, so the "https://" of the stored origin never matches) and the note (R25).
 */
export function matchesQuery(alias: MaskedEmail, q: string): boolean {
  if (q === '') return true;
  if (alias.email.toLowerCase().includes(q)) return true;
  const host = siteHost(alias.forDomain);
  if (host !== null && host.includes(q)) return true;
  return alias.description.toLowerCase().includes(q);
}

export interface Segment {
  text: string;
  match: boolean;
}

/**
 * Splits text into segments, marking every non-overlapping case-insensitive occurrence of q.
 * q '' → one unmatched segment; text '' → []. If lower-casing changes the text's length
 * (for example "İ"), returns one unmatched segment (R48).
 */
export function highlight(text: string, q: string): Segment[] {
  if (text === '') return [];
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  if (needle === '' || lower.length !== text.length) return [{ text, match: false }];
  const segments: Segment[] = [];
  let cursor = 0;
  for (;;) {
    const found = lower.indexOf(needle, cursor);
    if (found === -1) break;
    if (found > cursor) segments.push({ text: text.slice(cursor, found), match: false });
    segments.push({ text: text.slice(found, found + needle.length), match: true });
    cursor = found + needle.length;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), match: false });
  return segments;
}
