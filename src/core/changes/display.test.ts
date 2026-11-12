import { describe, expect, it } from 'vitest';
import type { MaskedEmail } from '../types';
import { applyPatch, effectiveAliases, satisfies } from './display';
import type { ChangePatch, ChangeRecord, ChangeRecords } from './types';

function alias(id: string, overrides: Partial<MaskedEmail> = {}): MaskedEmail {
  return {
    id,
    email: `${id}@fastmail.com`,
    state: 'enabled',
    forDomain: '',
    description: 'note',
    lastMessageAt: null,
    createdAt: '2025-01-01T00:00:00Z',
    createdBy: 'test',
    url: null,
    ...overrides,
  };
}

function record(patch: ChangePatch, status: ChangeRecord['status'] = 'pending'): ChangeRecord {
  return { kind: 'note', patch, status, at: 1 };
}

describe('satisfies', () => {
  it('is true when every key in the patch equals the alias field', () => {
    expect(satisfies(alias('a'), { state: 'enabled', description: 'note' })).toBe(true);
  });

  it('is false when one key differs', () => {
    expect(satisfies(alias('a'), { state: 'enabled', description: 'other' })).toBe(false);
    expect(satisfies(alias('a'), { state: 'disabled' })).toBe(false);
  });

  it('is true for an empty patch', () => {
    expect(satisfies(alias('a'), {})).toBe(true);
  });

  it('compares an empty description', () => {
    expect(satisfies(alias('a', { description: '' }), { description: '' })).toBe(true);
  });
});

describe('applyPatch', () => {
  it('returns a new row with the patched fields', () => {
    const original = alias('a');
    const patched = applyPatch(original, { state: 'disabled' });
    expect(patched).not.toBe(original);
    expect(patched).toEqual({ ...original, state: 'disabled' });
  });

  it('leaves the original untouched', () => {
    const original = alias('a');
    applyPatch(original, { state: 'deleted', description: 'x' });
    expect(original).toEqual(alias('a'));
  });

  it('applies a description, including an empty one', () => {
    expect(applyPatch(alias('a'), { description: '' }).description).toBe('');
  });
});

describe('effectiveAliases (R104)', () => {
  it('returns the input array when nothing applies', () => {
    const aliases = [alias('a'), alias('b')];
    expect(effectiveAliases(aliases, {}, {})).toBe(aliases);
  });

  it('keeps the identity of untouched rows', () => {
    const aliases = [alias('a'), alias('b'), alias('c')];
    const result = effectiveAliases(aliases, {}, { b: { state: 'disabled' } });
    expect(result).not.toBe(aliases);
    expect(result[0]).toBe(aliases[0]);
    expect(result[1]).not.toBe(aliases[1]);
    expect(result[1]?.state).toBe('disabled');
    expect(result[2]).toBe(aliases[2]);
  });

  it('applies the patch of a pending record', () => {
    const aliases = [alias('a')];
    const records: ChangeRecords = { a: record({ description: 'new' }) };
    expect(effectiveAliases(aliases, records, {})[0]?.description).toBe('new');
  });

  it('lets the overlay win over a record', () => {
    const aliases = [alias('a')];
    const records: ChangeRecords = { a: record({ state: 'disabled' }) };
    const result = effectiveAliases(aliases, records, { a: { state: 'deleted' } });
    expect(result[0]?.state).toBe('deleted');
  });

  it('does not mix the record into an overlay row', () => {
    const aliases = [alias('a')];
    const records: ChangeRecords = { a: record({ description: 'from record' }) };
    const result = effectiveAliases(aliases, records, { a: { state: 'disabled' } });
    expect(result[0]).toEqual({ ...aliases[0], state: 'disabled' });
  });

  it('ignores a failed record', () => {
    const aliases = [alias('a')];
    const records: ChangeRecords = { a: record({ state: 'disabled' }, 'failed') };
    expect(effectiveAliases(aliases, records, {})).toBe(aliases);
  });

  it('ignores an id that is not in the list', () => {
    const aliases = [alias('a')];
    const records: ChangeRecords = { gone: record({ state: 'disabled' }) };
    expect(effectiveAliases(aliases, records, { other: { state: 'deleted' } })).toBe(aliases);
  });
});
