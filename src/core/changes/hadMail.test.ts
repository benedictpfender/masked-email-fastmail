import { describe, expect, it } from 'vitest';
import type { MaskedEmail } from '../types';
import { hasHadMail } from './hadMail';
import { alias } from '../testing/fixtures';

const NOW = Date.parse('2026-11-12T12:00:00Z');

const aliasWith = (lastMessageAt: string | null): MaskedEmail => alias('a1', { lastMessageAt });

describe('hasHadMail (O67)', () => {
  it('is false when no mail ever arrived', () => {
    expect(hasHadMail(aliasWith(null))).toBe(false);
  });

  it('is true for mail a minute ago', () => {
    expect(hasHadMail(aliasWith(new Date(NOW - 60_000).toISOString()))).toBe(true);
  });

  it('is true for mail years ago', () => {
    expect(hasHadMail(aliasWith('2019-01-01T00:00:00Z'))).toBe(true);
  });

  it('is true for a date in the future', () => {
    expect(hasHadMail(aliasWith(new Date(NOW + 86_400_000).toISOString()))).toBe(true);
  });

  it('is true for a string that does not parse, the safe side for the delete question', () => {
    expect(hasHadMail(aliasWith('not a date'))).toBe(true);
    expect(hasHadMail(aliasWith(''))).toBe(true);
  });
});
