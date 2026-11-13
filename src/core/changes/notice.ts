import type { MaskedEmail } from '../types';
import type { ChangeRecords } from './types';
import { failureText } from './wording';

/** How long an on-screen failure strip must stay on screen before it counts as seen (O43, R121). */
export const SEEN_AFTER_MS = 9_000;

export interface FailureBar {
  /** The owed ids, oldest `at` first. */
  ids: readonly string[];
  text: string;
  /** The ordered `id@at` list: a changed set of failures shows the bar again (R123). */
  key: string;
}

export interface FailureNotices {
  bar: FailureBar | null;
  /** Unseen failures whose strip is on screen: each starts its dwell timer (O43). */
  onScreen: readonly string[];
}

/**
 * Which failed records go to the failure bar and which are on screen and still unseen
 * (R121 to R123). A record is considered when it is `failed`, has no `seen` field, its alias is
 * cached and it is not in `ignore`. A rendered strip whose visibility is not yet answered is in
 * neither result, so a visible failure never flashes a bar. Only the records are iterated; the
 * alias list is searched once per failed id.
 */
export function failureNotices(input: {
  records: ChangeRecords;
  aliases: readonly MaskedEmail[];
  /** Strip hidden locally or a request in flight (rows hook): never owed. */
  ignore: ReadonlySet<string>;
  /** Ids whose strip is in the list's DOM (in a rendered row of the view). */
  rendered: ReadonlySet<string>;
  /** IntersectionObserver answers; an id that is absent has not been answered. */
  visible: ReadonlyMap<string, boolean>;
}): FailureNotices {
  const { records, aliases, ignore, rendered, visible } = input;
  const owed: { id: string; at: number; text: string }[] = [];
  const onScreen: { id: string; at: number }[] = [];
  for (const [id, record] of Object.entries(records)) {
    if (record.status !== 'failed' || record.seen === true || ignore.has(id)) continue;
    const alias = aliases.find((candidate) => candidate.id === id);
    if (alias === undefined) continue;
    if (rendered.has(id)) {
      const answer = visible.get(id);
      if (answer === undefined) continue;
      if (answer) {
        onScreen.push({ id, at: record.at });
        continue;
      }
    }
    const address = alias.email.split('@')[0] ?? alias.email;
    owed.push({ id, at: record.at, text: `${failureText(record.kind)} ${address}` });
  }
  owed.sort(byAtThenId);
  onScreen.sort(byAtThenId);
  const bar: FailureBar | null =
    owed.length === 0
      ? null
      : {
          ids: owed.map((entry) => entry.id),
          text: owed.length === 1 ? owed[0]!.text : `${owed.length} changes didn’t save`,
          key: owed.map((entry) => `${entry.id}@${entry.at}`).join('|'),
        };
  return { bar, onScreen: onScreen.map((entry) => entry.id) };
}

function byAtThenId(a: { id: string; at: number }, b: { id: string; at: number }): number {
  return a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
