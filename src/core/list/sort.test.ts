import { describe, expect, it } from 'vitest';
import type { MaskedEmail } from '../types';
import {
  DEFAULT_SORT,
  chooseSort,
  compareAliases,
  parseSortPrefs,
  reverseSort,
  type SortPrefs,
} from './sort';

function alias(id: string, overrides: Partial<MaskedEmail> = {}): MaskedEmail {
  return {
    id,
    email: `${id}@fastmail.com`,
    state: 'enabled',
    forDomain: '',
    description: '',
    lastMessageAt: null,
    createdAt: '2025-01-01T00:00:00Z',
    createdBy: 'test',
    url: null,
    ...overrides,
  };
}

function order(list: MaskedEmail[], prefs: SortPrefs): string[] {
  return list.toSorted(compareAliases(prefs)).map((a) => a.id);
}

const LAST = (reversed = false): SortPrefs => ({ key: 'last-mail', reversed });
const CREATED = (reversed = false): SortPrefs => ({ key: 'created', reversed });
const ADDRESS = (reversed = false): SortPrefs => ({ key: 'address', reversed });

describe('compareAliases: last mail', () => {
  const list = [
    alias('mid', { lastMessageAt: '2025-03-01T00:00:00Z' }),
    alias('old', { lastMessageAt: '2025-01-01T00:00:00Z' }),
    alias('new', { lastMessageAt: '2025-05-01T00:00:00Z' }),
  ];

  it('puts the newest mail first by default', () => {
    expect(order(list, LAST())).toEqual(['new', 'mid', 'old']);
  });

  it('puts the oldest mail first when reversed', () => {
    expect(order(list, LAST(true))).toEqual(['old', 'mid', 'new']);
  });

  it('sorts never-mailed aliases after mailed ones in both directions', () => {
    const mixed = [
      alias('never', { lastMessageAt: null }),
      alias('old', { lastMessageAt: '2025-01-01T00:00:00Z' }),
      alias('new', { lastMessageAt: '2025-05-01T00:00:00Z' }),
    ];
    expect(order(mixed, LAST())).toEqual(['new', 'old', 'never']);
    expect(order(mixed, LAST(true))).toEqual(['old', 'new', 'never']);
  });

  it('treats an unparseable date as never mailed', () => {
    const mixed = [
      alias('bad', { lastMessageAt: 'not a date' }),
      alias('ok', { lastMessageAt: '2025-01-01T00:00:00Z' }),
    ];
    expect(order(mixed, LAST())).toEqual(['ok', 'bad']);
    expect(order(mixed, LAST(true))).toEqual(['ok', 'bad']);
  });

  it('breaks equal last-mail times by newest created, then address, in both directions', () => {
    const same = '2025-04-01T00:00:00Z';
    const ties = [
      alias('b', { lastMessageAt: same, createdAt: '2025-02-01T00:00:00Z' }),
      alias('a', { lastMessageAt: same, createdAt: '2025-02-01T00:00:00Z' }),
      alias('c', { lastMessageAt: same, createdAt: '2025-03-01T00:00:00Z' }),
    ];
    expect(order(ties, LAST())).toEqual(['c', 'a', 'b']);
    expect(order(ties, LAST(true))).toEqual(['c', 'a', 'b']);
  });

  it('breaks ties among never-mailed aliases by newest created, then address', () => {
    const never = [
      alias('b', { createdAt: '2025-02-01T00:00:00Z' }),
      alias('a', { createdAt: '2025-02-01T00:00:00Z' }),
      alias('c', { createdAt: '2025-03-01T00:00:00Z' }),
    ];
    expect(order(never, LAST())).toEqual(['c', 'a', 'b']);
    expect(order(never, LAST(true))).toEqual(['c', 'a', 'b']);
  });
});

describe('compareAliases: created', () => {
  const list = [
    alias('mid', { createdAt: '2025-03-01T00:00:00Z' }),
    alias('old', { createdAt: '2025-01-01T00:00:00Z' }),
    alias('new', { createdAt: '2025-05-01T00:00:00Z' }),
  ];

  it('puts the newest first by default and the oldest first when reversed', () => {
    expect(order(list, CREATED())).toEqual(['new', 'mid', 'old']);
    expect(order(list, CREATED(true))).toEqual(['old', 'mid', 'new']);
  });

  it('breaks ties by address A–Z in both directions', () => {
    const ties = [alias('b'), alias('c'), alias('a')];
    expect(order(ties, CREATED())).toEqual(['a', 'b', 'c']);
    expect(order(ties, CREATED(true))).toEqual(['a', 'b', 'c']);
  });
});

describe('compareAliases: address', () => {
  it('sorts A–Z by default and Z–A when reversed', () => {
    const list = [alias('b'), alias('c'), alias('a')];
    expect(order(list, ADDRESS())).toEqual(['a', 'b', 'c']);
    expect(order(list, ADDRESS(true))).toEqual(['c', 'b', 'a']);
  });

  it('collates numerically so a2 comes before a10', () => {
    const list = [alias('a10'), alias('a2'), alias('a1')];
    expect(order(list, ADDRESS())).toEqual(['a1', 'a2', 'a10']);
    expect(order(list, ADDRESS(true))).toEqual(['a10', 'a2', 'a1']);
  });

  it('ignores case and accents when comparing, and breaks ties by id in both directions', () => {
    const list = [
      alias('2', { email: 'Same@fastmail.com' }),
      alias('1', { email: 'same@fastmail.com' }),
      alias('3', { email: 'SAME@fastmail.com' }),
    ];
    expect(order(list, ADDRESS())).toEqual(['1', '2', '3']);
    expect(order(list, ADDRESS(true))).toEqual(['1', '2', '3']);
  });
});

describe('parseSortPrefs', () => {
  it.each([
    ['undefined', undefined],
    ['null', null],
    ['a string', 'created'],
    ['an unknown key', { key: 'size', reversed: false }],
    ['a non-boolean reversed', { key: 'created', reversed: 'yes' }],
    ['a missing reversed', { key: 'created' }],
  ])('falls back to the default for %s', (_name, value) => {
    expect(parseSortPrefs(value)).toEqual(DEFAULT_SORT);
  });

  it('accepts a valid value', () => {
    expect(parseSortPrefs({ key: 'address', reversed: true })).toEqual({
      key: 'address',
      reversed: true,
    });
  });

  it('drops extra fields', () => {
    expect(parseSortPrefs({ key: 'created', reversed: false, extra: 1 })).toEqual({
      key: 'created',
      reversed: false,
    });
  });
});

describe('chooseSort and reverseSort', () => {
  it('chooseSort resets the direction', () => {
    expect(chooseSort('address')).toEqual({ key: 'address', reversed: false });
  });

  it('reverseSort flips only the direction', () => {
    expect(reverseSort({ key: 'created', reversed: false })).toEqual({
      key: 'created',
      reversed: true,
    });
    expect(reverseSort({ key: 'created', reversed: true })).toEqual({
      key: 'created',
      reversed: false,
    });
  });
});
