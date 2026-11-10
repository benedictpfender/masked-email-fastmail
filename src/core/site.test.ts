import { describe, expect, it } from 'vitest';
import { siteHost, tileLetter } from './site';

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

describe('tileLetter', () => {
  it('uses the first letter of the host', () => {
    expect(tileLetter('https://www.github.com')).toBe('G');
    expect(tileLetter('https://9gag.com')).toBe('9');
  });

  it('shows @ when there is no site', () => {
    expect(tileLetter('')).toBe('@');
  });
});
