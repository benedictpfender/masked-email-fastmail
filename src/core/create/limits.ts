/**
 * The limits on the alias prefix and note, shared by the Create panel, the option builders and the
 * popup-to-background message guard. Imports nothing, so the background can use it.
 */

export const MAX_NOTE = 200;
export const MAX_PREFIX = 64;

/** A valid address prefix: 1 to MAX_PREFIX characters of `a-z`, `0-9` and `_`. */
export const PREFIX_PATTERN = new RegExp(`^[a-z0-9_]{1,${MAX_PREFIX}}$`);

/** Removes every character outside `a-z`, `0-9` and `_`, then cuts to MAX_PREFIX characters. */
export function stripToPrefix(text: string): string {
  return text.replace(/[^a-z0-9_]/g, '').slice(0, MAX_PREFIX);
}
