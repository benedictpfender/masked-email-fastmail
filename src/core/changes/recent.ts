import type { MaskedEmail } from '../types';

const RECENT_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Whether mail arrived in the last 7 days (handoff §8, R110). No mail is quiet; a date in
 * the future or one that does not parse counts as recent, the safe side for a delete confirm.
 */
export function hasRecentMail(alias: Pick<MaskedEmail, 'lastMessageAt'>, now: number): boolean {
  if (alias.lastMessageAt === null) return false;
  const at = Date.parse(alias.lastMessageAt);
  if (Number.isNaN(at)) return true;
  return now - at <= RECENT_MS;
}
