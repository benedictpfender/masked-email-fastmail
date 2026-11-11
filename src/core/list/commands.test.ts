import { describe, expect, it } from 'vitest';
import { commandKey, commandOptions, isCommandInput } from './commands';
import type { CommandOption } from './commands';
import type { FilterCounts } from './filter';
import { COMMAND_DESCRIPTION } from './wording';

const COUNTS: FilterCounts = { all: 12, active: 9, disabled: 3, deleted: 5 };

const ids = (options: readonly CommandOption[]) => options.map((o) => o.id);

describe('isCommandInput', () => {
  it.each([':', ':act', ':DELETED', ':Active', ':all'])('accepts %j', (input) => {
    expect(isCommandInput(input)).toBe(true);
  });

  it.each(['', 'a', 'a:', ':active ', ': ', ':a1', ':a:b', '::', ' :a', 'active'])(
    'rejects %j',
    (input) => {
      expect(isCommandInput(input)).toBe(false);
    },
  );
});

describe('commandOptions', () => {
  it('lists three with no filter chosen: all is omitted when the filter is all', () => {
    expect(ids(commandOptions(':', 'all', COUNTS))).toEqual(['active', 'disabled', 'deleted']);
  });

  it('lists four with a filter on, all last', () => {
    expect(ids(commandOptions(':', 'active', COUNTS))).toEqual([
      'active',
      'disabled',
      'deleted',
      'all',
    ]);
  });

  it('fills name, description and count for each option', () => {
    expect(commandOptions(':', 'deleted', COUNTS)).toEqual([
      { id: 'active', name: ':active', description: COMMAND_DESCRIPTION.active, count: 9 },
      { id: 'disabled', name: ':disabled', description: COMMAND_DESCRIPTION.disabled, count: 3 },
      { id: 'deleted', name: ':deleted', description: COMMAND_DESCRIPTION.deleted, count: 5 },
      { id: 'all', name: ':all', description: COMMAND_DESCRIPTION.all, count: 12 },
    ]);
  });

  it('narrows by prefix', () => {
    expect(ids(commandOptions(':d', 'all', COUNTS))).toEqual(['disabled', 'deleted']);
    expect(ids(commandOptions(':de', 'all', COUNTS))).toEqual(['deleted']);
    expect(ids(commandOptions(':act', 'all', COUNTS))).toEqual(['active']);
  });

  it('lists none when nothing matches', () => {
    expect(commandOptions(':x', 'active', COUNTS)).toEqual([]);
    expect(commandOptions(':activee', 'active', COUNTS)).toEqual([]);
  });

  it('lists :all only when a filter is on', () => {
    expect(ids(commandOptions(':a', 'all', COUNTS))).toEqual(['active']);
    expect(ids(commandOptions(':a', 'disabled', COUNTS))).toEqual(['active', 'all']);
    expect(commandOptions(':all', 'all', COUNTS)).toEqual([]);
    expect(ids(commandOptions(':all', 'deleted', COUNTS))).toEqual(['all']);
  });

  it('ignores case', () => {
    expect(ids(commandOptions(':DEL', 'all', COUNTS))).toEqual(['deleted']);
    expect(ids(commandOptions(':Dis', 'all', COUNTS))).toEqual(['disabled']);
  });

  it('returns nothing for input that is not command input', () => {
    expect(commandOptions(':active ', 'active', COUNTS)).toEqual([]);
    expect(commandOptions('a:', 'active', COUNTS)).toEqual([]);
    expect(commandOptions('', 'active', COUNTS)).toEqual([]);
    expect(commandOptions('amazon', 'active', COUNTS)).toEqual([]);
  });
});

describe('commandKey', () => {
  const options = commandOptions(':', 'active', COUNTS); // active, disabled, deleted, all

  it('moves down and wraps from the last to the first', () => {
    expect(commandKey('ArrowDown', 0, options)).toEqual({ type: 'move', highlighted: 1 });
    expect(commandKey('ArrowDown', 3, options)).toEqual({ type: 'move', highlighted: 0 });
  });

  it('moves up and wraps from the first to the last', () => {
    expect(commandKey('ArrowUp', 2, options)).toEqual({ type: 'move', highlighted: 1 });
    expect(commandKey('ArrowUp', 0, options)).toEqual({ type: 'move', highlighted: 3 });
  });

  it('stays on the only option when moving', () => {
    const one = options.slice(0, 1);
    expect(commandKey('ArrowDown', 0, one)).toEqual({ type: 'move', highlighted: 0 });
    expect(commandKey('ArrowUp', 0, one)).toEqual({ type: 'move', highlighted: 0 });
  });

  it('accepts the highlighted option on Enter and Tab', () => {
    expect(commandKey('Enter', 1, options)).toEqual({ type: 'accept', id: 'disabled' });
    expect(commandKey('Tab', 3, options)).toEqual({ type: 'accept', id: 'all' });
  });

  it('clamps an out-of-range index on accept', () => {
    expect(commandKey('Enter', -1, options)).toEqual({ type: 'accept', id: 'active' });
    expect(commandKey('Tab', -7, options)).toEqual({ type: 'accept', id: 'active' });
    expect(commandKey('Enter', 4, options)).toEqual({ type: 'accept', id: 'all' });
    expect(commandKey('Tab', 99, options)).toEqual({ type: 'accept', id: 'all' });
  });

  it('closes on Escape', () => {
    expect(commandKey('Escape', 2, options)).toEqual({ type: 'close' });
  });

  it('ignores other keys', () => {
    expect(commandKey('a', 0, options)).toEqual({ type: 'none' });
    expect(commandKey('ArrowLeft', 0, options)).toEqual({ type: 'none' });
    expect(commandKey(' ', 0, options)).toEqual({ type: 'none' });
  });

  it('returns none for every key when the option list is empty', () => {
    for (const key of ['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape', 'x']) {
      expect(commandKey(key, 0, [])).toEqual({ type: 'none' });
    }
  });
});
