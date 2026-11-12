import type { MaskedEmail } from '../types';
import type { ChangePatch, ChangeRecords } from './types';

/** Whether the alias already holds every value in the patch. */
export function satisfies(alias: MaskedEmail, patch: ChangePatch): boolean {
  return (
    (patch.state === undefined || alias.state === patch.state) &&
    (patch.description === undefined || alias.description === patch.description)
  );
}

/** A new row with the patch applied; the input is not changed. */
export function applyPatch(alias: MaskedEmail, patch: ChangePatch): MaskedEmail {
  return {
    ...alias,
    ...(patch.state !== undefined && { state: patch.state }),
    ...(patch.description !== undefined && { description: patch.description }),
  };
}

/**
 * What the popup shows (R104): per alias the overlay patch, else the patch of a `pending`
 * record, else the cached row. A `failed` record changes nothing. Untouched rows keep their
 * identity, and the input array is returned when nothing applies.
 */
export function effectiveAliases(
  aliases: readonly MaskedEmail[],
  records: ChangeRecords,
  overlay: Record<string, ChangePatch>,
): readonly MaskedEmail[] {
  let changed = false;
  const result = aliases.map((alias) => {
    const record = records[alias.id];
    const patch = overlay[alias.id] ?? (record?.status === 'pending' ? record.patch : undefined);
    if (patch === undefined) return alias;
    changed = true;
    return applyPatch(alias, patch);
  });
  return changed ? result : aliases;
}
