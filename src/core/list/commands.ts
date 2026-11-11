import type { Filter, FilterCounts } from './filter';
import { COMMAND_DESCRIPTION } from './wording';

export type CommandId = Filter;

export interface CommandOption {
  id: CommandId;
  /** ':active' */
  name: string;
  description: string;
  count: number;
}

const COMMAND_INPUT = /^:[a-z]*$/i;

/** True for ':' followed by letters only (case-insensitive): ':', ':act', ':DELETED'. */
export function isCommandInput(input: string): boolean {
  return COMMAND_INPUT.test(input);
}

const ORDER: readonly CommandId[] = ['active', 'disabled', 'deleted', 'all'];

/**
 * Options whose name starts with the typed text, in the order active, disabled, deleted, then all
 * (all only when filter !== 'all'). Empty when the input is not command input.
 */
export function commandOptions(
  input: string,
  filter: Filter,
  counts: FilterCounts,
): CommandOption[] {
  if (!isCommandInput(input)) return [];
  const typed = input.slice(1).toLowerCase();
  return ORDER.filter((id) => (id !== 'all' || filter !== 'all') && id.startsWith(typed)).map(
    (id) => ({
      id,
      name: `:${id}`,
      description: COMMAND_DESCRIPTION[id],
      count: counts[id],
    }),
  );
}

export type CommandKeyResult =
  | { type: 'move'; highlighted: number }
  | { type: 'accept'; id: CommandId }
  | { type: 'close' }
  | { type: 'none' };

/**
 * ArrowDown/ArrowUp move with wrap-around; Enter or Tab accept the highlighted option (an
 * out-of-range index is clamped); Escape closes; anything else, or an empty option list, is 'none'.
 */
export function commandKey(
  key: string,
  highlighted: number,
  options: readonly CommandOption[],
): CommandKeyResult {
  const n = options.length;
  if (n === 0) return { type: 'none' };
  switch (key) {
    case 'ArrowDown':
      return { type: 'move', highlighted: (((highlighted + 1) % n) + n) % n };
    case 'ArrowUp':
      return { type: 'move', highlighted: (((highlighted - 1) % n) + n) % n };
    case 'Enter':
    case 'Tab': {
      const index = Math.min(Math.max(highlighted, 0), n - 1);
      const option = options[index];
      return option ? { type: 'accept', id: option.id } : { type: 'none' };
    }
    case 'Escape':
      return { type: 'close' };
    default:
      return { type: 'none' };
  }
}
