import { describe, expect, it } from 'vitest';
import type { MaskedEmail } from '../types';
import { highlight, matchesQuery, normaliseQuery } from './search';

function alias(overrides: Partial<MaskedEmail> = {}): MaskedEmail {
  return {
    id: 'x',
    email: 'abc.def@fastmail.com',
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

describe('normaliseQuery', () => {
  it('trims and lower-cases', () => {
    expect(normaliseQuery('  GitHub \t')).toBe('github');
  });
});

describe('matchesQuery', () => {
  it('matches everything for the empty query', () => {
    expect(matchesQuery(alias(), '')).toBe(true);
  });

  it('matches a substring of the email', () => {
    expect(matchesQuery(alias(), 'c.de')).toBe(true);
    expect(matchesQuery(alias(), 'zzz')).toBe(false);
  });

  it('matches the display host', () => {
    expect(matchesQuery(alias({ forDomain: 'https://www.example.com' }), 'example')).toBe(true);
  });

  it('matches a subdomain of the origin', () => {
    expect(matchesQuery(alias({ forDomain: 'https://login.github.com' }), 'login')).toBe(true);
  });

  it('does not match the leading www. that siteHost strips', () => {
    expect(matchesQuery(alias({ forDomain: 'https://www.example.com' }), 'www')).toBe(false);
  });

  it('matches the note', () => {
    expect(matchesQuery(alias({ description: 'Shared Netflix account' }), 'netflix')).toBe(true);
  });

  it('does not match the scheme of the stored origin', () => {
    expect(matchesQuery(alias({ forDomain: 'https://example.com' }), 'https')).toBe(false);
  });

  it('matches https when the note or address contains it', () => {
    expect(matchesQuery(alias({ description: 'see https docs' }), 'https')).toBe(true);
    expect(matchesQuery(alias({ email: 'https.shop@fastmail.com' }), 'https')).toBe(true);
    expect(matchesQuery(alias({ forDomain: 'https://https.example' }), 'https')).toBe(true);
  });

  it('is case-insensitive for a normalised query', () => {
    expect(matchesQuery(alias({ email: 'Abc@fastmail.com' }), 'abc')).toBe(true);
    expect(matchesQuery(alias({ description: 'NOTE' }), 'note')).toBe(true);
    expect(matchesQuery(alias({ forDomain: 'https://Example.COM' }), 'example')).toBe(true);
  });
});

describe('highlight', () => {
  it('returns one unmatched segment when there is no occurrence', () => {
    expect(highlight('hello', 'xyz')).toEqual([{ text: 'hello', match: false }]);
  });

  it('marks a single occurrence in the middle', () => {
    expect(highlight('hello world', 'o w')).toEqual([
      { text: 'hell', match: false },
      { text: 'o w', match: true },
      { text: 'orld', match: false },
    ]);
  });

  it('marks an occurrence at the start', () => {
    expect(highlight('hello', 'he')).toEqual([
      { text: 'he', match: true },
      { text: 'llo', match: false },
    ]);
  });

  it('marks an occurrence at the end', () => {
    expect(highlight('hello', 'llo')).toEqual([
      { text: 'he', match: false },
      { text: 'llo', match: true },
    ]);
  });

  it('marks several occurrences', () => {
    expect(highlight('a-b-a', 'a')).toEqual([
      { text: 'a', match: true },
      { text: '-b-', match: false },
      { text: 'a', match: true },
    ]);
  });

  it('marks adjacent occurrences as separate segments', () => {
    expect(highlight('abab', 'ab')).toEqual([
      { text: 'ab', match: true },
      { text: 'ab', match: true },
    ]);
  });

  it('does not overlap occurrences', () => {
    expect(highlight('aaa', 'aa')).toEqual([
      { text: 'aa', match: true },
      { text: 'a', match: false },
    ]);
  });

  it('matches case-insensitively and keeps the original casing', () => {
    expect(highlight('GitHub', 'git')).toEqual([
      { text: 'Git', match: true },
      { text: 'Hub', match: false },
    ]);
  });

  it('marks the whole text when it equals the query', () => {
    expect(highlight('abc', 'abc')).toEqual([{ text: 'abc', match: true }]);
  });

  it('falls back to one unmatched segment when lower-casing changes the length', () => {
    expect(highlight('İstanbul', 'stan')).toEqual([{ text: 'İstanbul', match: false }]);
  });

  it('handles empty inputs', () => {
    expect(highlight('hello', '')).toEqual([{ text: 'hello', match: false }]);
    expect(highlight('', 'a')).toEqual([]);
    expect(highlight('', '')).toEqual([]);
  });
});
