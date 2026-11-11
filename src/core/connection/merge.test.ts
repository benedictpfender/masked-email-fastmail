import { describe, expect, it } from 'vitest';
import type { MaskedEmail } from '../types';
import { mergeSyncResult } from './merge';

function alias(id: string): MaskedEmail {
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
  };
}

const ids = (list: readonly MaskedEmail[]): string[] => list.map((item) => item.id);

describe('mergeSyncResult', () => {
  it('keeps an alias added to the cache during the sync', () => {
    const merged = mergeSyncResult([alias('a')], [alias('a')], [alias('a'), alias('new')]);
    expect(ids(merged)).toEqual(['a', 'new']);
  });

  it('drops an alias the server no longer has', () => {
    const merged = mergeSyncResult(
      [alias('a')],
      [alias('a'), alias('gone')],
      [alias('a'), alias('gone')],
    );
    expect(ids(merged)).toEqual(['a']);
  });

  it('does not duplicate an added alias the fetched list already contains', () => {
    const merged = mergeSyncResult(
      [alias('a'), alias('new')],
      [alias('a')],
      [alias('a'), alias('new')],
    );
    expect(ids(merged)).toEqual(['a', 'new']);
  });

  it('prefers the fetched row over the cached row with the same id', () => {
    const fetched = { ...alias('new'), description: 'server' };
    const cached = { ...alias('new'), description: 'local' };
    expect(mergeSyncResult([fetched], [], [cached])).toEqual([fetched]);
  });

  it('returns an empty list for empty inputs', () => {
    expect(mergeSyncResult([], [], [])).toEqual([]);
  });

  it('returns the added aliases when the fetch is empty', () => {
    expect(ids(mergeSyncResult([], [], [alias('x')]))).toEqual(['x']);
  });

  it('keeps the fetched order, then the added aliases in cache order', () => {
    const merged = mergeSyncResult(
      [alias('c'), alias('a'), alias('b')],
      [alias('a')],
      [alias('n2'), alias('a'), alias('n1')],
    );
    expect(ids(merged)).toEqual(['c', 'a', 'b', 'n2', 'n1']);
  });
});
