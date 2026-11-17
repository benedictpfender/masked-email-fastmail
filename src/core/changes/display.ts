import type { ListView } from '../list/view';
import type { MaskedEmail } from '../types';
import type { RowsState } from './rows';
import type { ChangePatch, ChangeRecords } from './types';
import { failureText } from './wording';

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

/** What a row shows beyond the alias itself (R104, R107, R113). */
export interface RowState {
  /** The Undo bar replaces the card. */
  undo: boolean;
  /** The "Still getting mail" confirmation is open. */
  confirming: boolean;
  /** The strip's wording, or null for no strip. */
  failure: string | null;
  /** The failure bar's Show brought this row into view: ring it until it is used (R124). */
  outlined: boolean;
  /** Counts the Shows of this row while it is outlined, so a repeated Show scrolls and focuses again. */
  showSeq: number;
}

/** A request for the alias is in flight: an overlay entry or a pending record. */
function inFlight(state: RowsState, records: ChangeRecords, id: string): boolean {
  return id in state.overlay || records[id]?.status === 'pending';
}

/**
 * What the row of `alias`, the displayed alias, shows. The Undo bar shows only while the row is
 * deleted, so a failed delete brings the card back. The strip reads the failure copy (O60) and
 * gives way to a request in flight, so Retry or a new switch gives feedback at once.
 */
export function rowView(state: RowsState, alias: MaskedEmail, records: ChangeRecords): RowState {
  const { id } = alias;
  const copy = state.shown[id];
  const outlined = state.outlined === id;
  return {
    undo: id in state.undo && alias.state === 'deleted',
    confirming: state.confirmId === id,
    failure: copy !== undefined && !inFlight(state, records, id) ? failureText(copy.kind) : null,
    outlined,
    showSeq: outlined ? state.showSeq : 0,
  };
}

export interface FailureBar {
  /** The ids it lists, oldest `at` first. */
  ids: readonly string[];
  text: string;
  /** The `id@at` of each listed failure, in the order of `ids`; closing the bar keeps them out of it (R177). */
  keys: readonly string[];
  /** The ordered `id@at` list: a changed set of failures shows the bar again (R123). */
  key: string;
}

/**
 * The failure bar (R123, O60, R177): the failure copies whose alias is cached, with no request in
 * flight, that were in no closed bar, and whose row is not rendered: a row the filter or search
 * leaves out, or one in a collapsed group. A rendered row scrolled out of sight shows its strip,
 * so it is not listed.
 */
export function failureBar(input: {
  state: RowsState;
  records: ChangeRecords;
  /** The cached rows. */
  aliases: readonly MaskedEmail[];
  view: ListView;
  collapsed: { site: boolean; other: boolean };
  /** The `id@at` keys of the failures in every bar the user closed or that ran out. */
  closed: readonly string[];
}): FailureBar | null {
  const { state, records, aliases, view, collapsed, closed } = input;
  const ids = Object.keys(state.shown);
  if (ids.length === 0) return null;
  const rendered = new Set<string>();
  for (const group of view.groups) {
    const folded =
      group.collapsible && (group.id === 'site' || group.id === 'other') && collapsed[group.id];
    if (!folded) for (const row of group.rows) rendered.add(row.id);
  }
  const listed: { id: string; at: number; text: string }[] = [];
  for (const id of ids) {
    const copy = state.shown[id]!;
    const alias = aliases.find((candidate) => candidate.id === id);
    if (
      alias === undefined ||
      inFlight(state, records, id) ||
      rendered.has(id) ||
      closed.includes(`${id}@${copy.at}`)
    ) {
      continue;
    }
    const address = alias.email.split('@')[0] ?? alias.email;
    listed.push({ id, at: copy.at, text: `${failureText(copy.kind)} ${address}` });
  }
  if (listed.length === 0) return null;
  listed.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const keys = listed.map((entry) => `${entry.id}@${entry.at}`);
  return {
    ids: listed.map((entry) => entry.id),
    text: listed.length === 1 ? listed[0]!.text : `${listed.length} changes didn’t save`,
    keys,
    key: keys.join('|'),
  };
}
