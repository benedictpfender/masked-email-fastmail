/**
 * Fastmail Masked Email object, as returned by MaskedEmail/get.
 * Source: https://www.fastmail.com/dev/ ("Masked Email API").
 */
export type MaskedEmailState = 'pending' | 'enabled' | 'disabled' | 'deleted';

export interface MaskedEmail {
  id: string;
  /** Server-set, immutable. */
  email: string;
  state: MaskedEmailState;
  /** An origin such as "https://www.example.com" (not a bare domain), or "" for no site. */
  forDomain: string;
  /** Empty string when the user gave no note. */
  description: string;
  /** Server-set. UTC date-time string, or null if no mail has arrived. */
  lastMessageAt: string | null;
  /** Server-set, immutable. UTC date-time string. */
  createdAt: string;
  /** Server-set, immutable. Name of the client that created the alias. */
  createdBy: string;
  url: string | null;
}

/** Arguments of MaskedEmail/set create (R74). Every field is optional and is omitted when empty. */
export interface CreateArgs {
  forDomain?: string;
  description?: string;
  emailPrefix?: string;
}
