import { describe, expect, it } from 'vitest';
import type { MaskedEmail } from '../types';
import { hasRecentMail } from './recent';

const NOW = Date.parse('2026-11-12T12:00:00Z');
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function aliasWith(lastMessageAt: string | null): MaskedEmail {
  return {
    id: 'a1',
    email: 'a1@fastmail.com',
    state: 'enabled',
    forDomain: '',
    description: '',
    lastMessageAt,
    createdAt: '2025-01-01T00:00:00Z',
    createdBy: 'test',
    url: null,
  };
}

const ago = (ms: number): string => new Date(NOW - ms).toISOString();

describe('hasRecentMail (R110)', () => {
  it('is quiet when no mail ever arrived', () => {
    expect(hasRecentMail(aliasWith(null), NOW)).toBe(false);
  });

  it('is recent for mail a minute ago', () => {
    expect(hasRecentMail(aliasWith(ago(60_000)), NOW)).toBe(true);
  });

  it('is recent at exactly 7 days', () => {
    expect(hasRecentMail(aliasWith(ago(WEEK_MS)), NOW)).toBe(true);
  });

  it('is quiet 1 ms past 7 days', () => {
    expect(hasRecentMail(aliasWith(ago(WEEK_MS + 1)), NOW)).toBe(false);
  });

  it('is quiet for old mail', () => {
    expect(hasRecentMail(aliasWith('2024-01-01T00:00:00Z'), NOW)).toBe(false);
  });

  it('is recent for a date in the future', () => {
    expect(hasRecentMail(aliasWith(new Date(NOW + 86_400_000).toISOString()), NOW)).toBe(true);
  });

  it('is recent for a string that does not parse', () => {
    expect(hasRecentMail(aliasWith('not a date'), NOW)).toBe(true);
    expect(hasRecentMail(aliasWith(''), NOW)).toBe(true);
  });
});
