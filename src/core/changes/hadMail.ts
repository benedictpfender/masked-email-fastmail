import type { MaskedEmail } from '../types';

/**
 * Whether the alias has ever received mail, which makes Delete ask first (O67). A last-mail date
 * that does not parse still counts as mail, the safe side for the delete question.
 */
export function hasHadMail(alias: Pick<MaskedEmail, 'lastMessageAt'>): boolean {
  return alias.lastMessageAt !== null;
}
