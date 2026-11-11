import { describe, expect, it } from 'vitest';
import { siteHost, siteKey, tileLetter, tileLetterFromKey } from './site';

describe('siteHost', () => {
  it.each([
    ['https://www.github.com', 'github.com'],
    ['https://github.com', 'github.com'],
    ['github.com', 'github.com'],
    ['https://login.github.com/path?q=1', 'login.github.com'],
    ['http://localhost:8080', 'localhost'],
    ['', null],
    ['   ', null],
    ['https://', null],
  ])('%s → %s', (input, expected) => {
    expect(siteHost(input)).toBe(expected);
  });
});

describe('siteKey', () => {
  it.each([
    ['https://login.github.com', 'github.com'],
    ['github.com', 'github.com'],
    ['https://www.example.co.uk', 'example.co.uk'],
    ['https://news.bbc.co.uk', 'bbc.co.uk'],
    ['https://a.github.io', 'github.io'],
    ['https://b.github.io', 'github.io'],
    ['http://127.0.0.1:8080', '127.0.0.1'],
    ['http://[::1]:3000', '[::1]'],
    ['http://localhost:3000', 'localhost'],
    ['co.uk', 'co.uk'],
    ['HTTPS://GitHub.COM', 'github.com'],
    ['', null],
    ['   ', null],
    ['not a url %%%', null],
  ])('%s → %s', (input, expected) => {
    expect(siteKey(input)).toBe(expected);
  });
});

describe('tileLetter', () => {
  it('uses the first letter of the host', () => {
    expect(tileLetter('https://www.github.com')).toBe('G');
    expect(tileLetter('https://9gag.com')).toBe('9');
  });

  it('uses the registrable domain, not a subdomain (R40)', () => {
    expect(tileLetter('https://login.github.com')).toBe('G');
  });

  it('shows @ when there is no site', () => {
    expect(tileLetter('')).toBe('@');
  });
});

describe('tileLetterFromKey', () => {
  it('uses the first letter or digit of the key, upper case', () => {
    expect(tileLetterFromKey('github.com')).toBe('G');
    expect(tileLetterFromKey('9gag.com')).toBe('9');
  });

  it('skips leading punctuation', () => {
    expect(tileLetterFromKey('-x.com')).toBe('X');
  });

  it('shows @ for no site or a key with no letter or digit', () => {
    expect(tileLetterFromKey(null)).toBe('@');
    expect(tileLetterFromKey('--')).toBe('@');
  });
});
