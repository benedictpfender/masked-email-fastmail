import { MAX_PREFIX } from './limits';

/** Visible and accessible strings of the Create panel, the add-on's visible wording, described in docs/features.md. */

export const NEW_ALIAS = 'New alias';
export const CREATING = 'Creating…';
export const COPIED = 'Copied';
export const CREATED = 'Created';
export const ADDRESS_SUFFIX = '.xxxxx@';

export const PREFIX_PROBLEM = `Letters, numbers and _ only (max ${MAX_PREFIX})`;
export const DOMAIN_PROBLEM = 'Enter a domain like example.com';
export const TRIMMED = 'Trimmed to the site’s domain';
export const PREFIX_EMPTY = 'Fastmail picks the address';
export const NOTE_PLACEHOLDER = 'Add a note';
export const DOMAIN_PLACEHOLDER = 'No site · type a domain';
export const CREATE_FAILED = 'Couldn’t create the alias. Try again.';
export const CREATING_ANNOUNCE = 'Creating alias…';

export const REASON_TOKEN = 'Fix the Fastmail token in settings to create aliases';
export const REASON_NOT_SET_UP = 'Add a Fastmail token in settings to create aliases';
export const REASON_CHECKING = 'Checking the Fastmail token…';
export const REASON_PREFIX = 'Fix the address prefix to create';
export const REASON_DOMAIN = 'Enter a valid domain to create';

export const LABEL_OPTIONS = 'Alias options';
export const LABEL_EDIT_PREFIX = 'Edit address prefix';
export const LABEL_EDIT_NOTE = 'Edit note';
export const LABEL_EDIT_DOMAIN = 'Edit linked domain';
export const LABEL_CLEAR_DOMAIN = 'Clear domain (no site)';

export const LABEL_PREFIX_FIELD = 'Address prefix';
export const LABEL_NOTE_FIELD = 'Note';
export const LABEL_DOMAIN_FIELD = 'Linked domain';

export const CREATE_VERB = 'Create';

/**
 * Accessible name of a text-line button: the action, then the visible text verbatim, so the name
 * contains what is shown (WCAG 2.5.3) and assistive technology still hears the value.
 */
export function lineButtonName(action: string, visibleText: string): string {
  return `${action}: ${visibleText}`;
}
