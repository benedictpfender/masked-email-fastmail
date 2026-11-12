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
  describe('rows changed during the sync (R79, O37)', () => {
    it('keeps the cached row when its state changed during the sync and the fetch is stale', () => {
      const start = alias('a');
      const changed = { ...start, state: 'disabled' as const };
      expect(mergeSyncResult([start], [start], [changed])).toEqual([changed]);
    });

    it('takes the fetched value for a row that did not change during the sync', () => {
      const start = alias('a');
      const fetched = { ...start, description: 'from the server' };
      expect(mergeSyncResult([fetched], [start], [start])).toEqual([fetched]);
    });

    it('drops a row that changed during the sync but is gone from the server', () => {
      const start = alias('a');
      const changed = { ...start, state: 'deleted' as const };
      expect(mergeSyncResult([], [start], [changed])).toEqual([]);
    });

    it.each([
      ['email', { email: 'other@fastmail.com' }],
      ['state', { state: 'disabled' }],
      ['forDomain', { forDomain: 'https://example.com' }],
      ['description', { description: 'note' }],
      ['lastMessageAt', { lastMessageAt: '2026-01-01T00:00:00Z' }],
      ['createdAt', { createdAt: '2026-01-01T00:00:00Z' }],
      ['createdBy', { createdBy: 'someone else' }],
      ['url', { url: 'https://app.fastmail.com/masked/a' }],
    ] satisfies [string, Partial<MaskedEmail>][])(
      'treats a changed %s as a change',
      (_name, patch) => {
        const start = alias('a');
        const changed = { ...start, ...patch };
        const stale = { ...start, description: 'stale server value' };
        expect(mergeSyncResult([stale], [start], [changed])).toEqual([changed]);
      },
    );

    it('keeps a changed row at its fetched position', () => {
      const [a, b, c] = [alias('a'), alias('b'), alias('c')];
      const changed = { ...b, state: 'disabled' as const };
      const merged = mergeSyncResult([c, b, a], [a, b, c], [a, changed, c]);
      expect(merged).toEqual([c, changed, a]);
    });

    it('uses the fetched row for an alias that was not cached at the start', () => {
      const added = alias('new');
      const fetched = { ...added, description: 'server' };
      const cachedNow = { ...added, state: 'disabled' as const };
      expect(mergeSyncResult([fetched], [], [cachedNow])).toEqual([fetched]);
    });

    it('still keeps an alias added after the start next to a changed row', () => {
      const a = alias('a');
      const changed = { ...a, state: 'disabled' as const };
      const added = alias('new');
      expect(ids(mergeSyncResult([a], [a], [changed, added]))).toEqual(['a', 'new']);
    });
  });
});
