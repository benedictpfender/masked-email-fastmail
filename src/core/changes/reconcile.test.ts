import { describe, expect, it } from 'vitest';
import type { MaskedEmail } from '../types';
import { reconcileRecords } from './reconcile';
import type { ChangeRecord, ChangeRecords } from './types';

function alias(id: string, fields: Partial<MaskedEmail> = {}): MaskedEmail {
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
    ...fields,
  };
}

const failed = (patch: ChangeRecord['patch'], at = 5): ChangeRecord => ({
  kind: 'disable',
  patch,
  status: 'failed',
  at,
});
const pending = (patch: ChangeRecord['patch'], at = 5): ChangeRecord => ({
  kind: 'disable',
  patch,
  status: 'pending',
  at,
});

describe('reconcileRecords (R106)', () => {
  it('keeps the seen flag of a failed record that stays', () => {
    const records: ChangeRecords = { a: { ...failed({ state: 'disabled' }), seen: true } };
    const result = reconcileRecords(records, [alias('a')], { deadPage: false });
    expect(result).toBe(records);
    expect(result['a']?.seen).toBe(true);
  });

  it('gives a dead page pending record that becomes failed no seen flag', () => {
    const records: ChangeRecords = { a: pending({ state: 'disabled' }) };
    const result = reconcileRecords(records, [alias('a')], { deadPage: true });
    expect(result['a']?.status).toBe('failed');
    expect(result['a']).not.toHaveProperty('seen');
  });

  it('removes a failed record whose patch the cache already holds', () => {
    const records: ChangeRecords = { a: failed({ state: 'disabled' }) };
    expect(
      reconcileRecords(records, [alias('a', { state: 'disabled' })], { deadPage: false }),
    ).toEqual({});
  });

  it('keeps a failed record whose patch the cache does not hold, and returns the same object', () => {
    const records: ChangeRecords = { a: failed({ state: 'disabled' }) };
    expect(reconcileRecords(records, [alias('a')], { deadPage: false })).toBe(records);
  });

  it('compares every field of the patch', () => {
    const records: ChangeRecords = { a: failed({ state: 'disabled', description: 'x' }) };
    const aliases = [alias('a', { state: 'disabled', description: 'y' })];
    expect(reconcileRecords(records, aliases, { deadPage: false })).toBe(records);
  });

  it('leaves a pending record alone without deadPage, landed or not', () => {
    const records: ChangeRecords = {
      a: pending({ state: 'disabled' }),
      b: pending({ state: 'disabled' }),
    };
    const aliases = [alias('a', { state: 'disabled' }), alias('b')];
    expect(reconcileRecords(records, aliases, { deadPage: false })).toBe(records);
  });

  it('removes a pending record that landed when the page is dead', () => {
    const records: ChangeRecords = { a: pending({ state: 'disabled' }) };
    expect(
      reconcileRecords(records, [alias('a', { state: 'disabled' })], { deadPage: true }),
    ).toEqual({});
  });

  it('fails a pending record that did not land when the page is dead, keeping its time', () => {
    const records: ChangeRecords = { a: pending({ state: 'disabled' }, 42) };
    expect(reconcileRecords(records, [alias('a')], { deadPage: true })).toEqual({
      a: { kind: 'disable', patch: { state: 'disabled' }, status: 'failed', at: 42 },
    });
  });

  it('removes a record, of either status, for an alias that is not in the cache', () => {
    const records: ChangeRecords = {
      gone1: failed({ state: 'disabled' }),
      gone2: pending({ state: 'disabled' }),
    };
    expect(reconcileRecords(records, [alias('a')], { deadPage: false })).toEqual({});
  });

  it('changes only the records that need it and does not change its input', () => {
    const records: ChangeRecords = {
      landed: failed({ state: 'disabled' }),
      open: failed({ state: 'deleted' }),
      live: pending({ state: 'disabled' }),
    };
    const copy = structuredClone(records);
    const aliases = [alias('landed', { state: 'disabled' }), alias('open'), alias('live')];
    const result = reconcileRecords(records, aliases, { deadPage: false });
    expect(Object.keys(result).toSorted()).toEqual(['live', 'open']);
    expect(result.open).toBe(records.open);
    expect(records).toEqual(copy);
  });

  it('returns the same object for no records', () => {
    const records: ChangeRecords = {};
    expect(reconcileRecords(records, [alias('a')], { deadPage: true })).toBe(records);
  });
});
