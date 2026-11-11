import { describe, expect, it } from 'vitest';
import type { MaskedEmail, MaskedEmailState } from '../types';
import { FILTERS, countByFilter, matchesFilter, type Filter } from './filter';

function alias(state: MaskedEmailState, id: string = state): MaskedEmail {
  return {
    id,
    email: `${id}@fastmail.com`,
    state,
    forDomain: '',
    description: '',
    lastMessageAt: null,
    createdAt: '2025-01-01T00:00:00Z',
    createdBy: 'test',
    url: null,
  };
}

const EXPECTED: Record<Filter, Record<MaskedEmailState, boolean>> = {
  all: { pending: false, enabled: true, disabled: true, deleted: false },
  active: { pending: false, enabled: true, disabled: false, deleted: false },
  disabled: { pending: false, enabled: false, disabled: true, deleted: false },
  deleted: { pending: false, enabled: false, disabled: false, deleted: true },
};

describe('FILTERS', () => {
  it('lists the four filters in order', () => {
    expect(FILTERS).toEqual(['all', 'active', 'disabled', 'deleted']);
  });
});

describe('matchesFilter', () => {
  for (const filter of FILTERS) {
    for (const state of ['pending', 'enabled', 'disabled', 'deleted'] as const) {
      it(`${filter} ${EXPECTED[filter][state] ? 'matches' : 'does not match'} ${state}`, () => {
        expect(matchesFilter(alias(state), filter)).toBe(EXPECTED[filter][state]);
      });
    }
  }
});

describe('countByFilter', () => {
  it('is all zero for an empty list', () => {
    expect(countByFilter([])).toEqual({ all: 0, active: 0, disabled: 0, deleted: 0 });
  });

  it('counts a mixed list, excluding pending, with all = active + disabled', () => {
    const list = [
      alias('enabled', 'a'),
      alias('enabled', 'b'),
      alias('enabled', 'c'),
      alias('disabled', 'd'),
      alias('disabled', 'e'),
      alias('deleted', 'f'),
      alias('pending', 'g'),
      alias('pending', 'h'),
    ];
    expect(countByFilter(list)).toEqual({ all: 5, active: 3, disabled: 2, deleted: 1 });
  });
});
