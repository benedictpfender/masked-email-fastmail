import { describe, expect, it } from 'vitest';
import { autoPrefix, defaultDomain, isLegalHost, isValidDomain, normaliseDomain } from './domain';

describe('normaliseDomain (R73)', () => {
  it.each([
    ['GitHub.com', 'github.com', false],
    ['  github.com  ', 'github.com', false],
    ['www.github.com', 'github.com', false],
    ['WWW.GitHub.com', 'github.com', false],
    ['https://www.github.com/a/b?x=1#y', 'github.com', true],
    ['github.com:8080/x', 'github.com', true],
    ['github.com/', 'github.com', true],
    ['github.com?x=1', 'github.com', true],
    ['github.com#frag', 'github.com', true],
    ['user@github.com', 'github.com', true],
    ['https://user:pw@www.github.com:8443/x', 'github.com', true],
    ['http://localhost:3000/app', 'localhost', true],
    ['https://login.github.com', 'login.github.com', true],
    ['[::1]', '[::1]', false],
    ['[::1]:3000', '[::1]', true],
    ['https://[::1]:3000/x', '[::1]', true],
    ['', '', false],
    ['   ', '', false],
  ])('%j → %j (trimmed %s)', (raw, host, trimmed) => {
    expect(normaliseDomain(raw)).toEqual({ host, trimmed });
  });

  it('returns the lower-cased trimmed text unchanged when URL parsing fails', () => {
    expect(normaliseDomain('  Not A URL / %%%  ')).toEqual({
      host: 'not a url / %%%',
      trimmed: false,
    });
    expect(normaliseDomain('https://')).toEqual({ host: 'https://', trimmed: false });
  });
});

describe('isLegalHost', () => {
  it.each([
    'github.com',
    'login.github.com',
    'bbc.co.uk',
    'localhost',
    'github',
    '127.0.0.1',
    '[::1]',
    '[2001:db8::1]',
    'example.xn--p1ai',
    'xn--p1ai',
    'my-site.com',
    '1password.com',
    `${'a'.repeat(63)}.com`,
  ])('%s is legal', (host) => {
    expect(isLegalHost(host)).toBe(true);
  });

  it.each([
    '',
    'a b.com',
    '-a.com',
    'a-.com',
    'a..com',
    'github.com.',
    '.github.com',
    `${'a'.repeat(64)}.com`,
    'a_b.com',
    'exa$mple.com',
    Array.from({ length: 64 }, () => 'abcd').join('.'),
  ])('%j is not legal', (host) => {
    expect(isLegalHost(host)).toBe(false);
  });

  it('accepts 253 characters and rejects 254', () => {
    const label = 'a'.repeat(63);
    const at253 = [label, label, label, label.slice(0, 61)].join('.');
    expect(at253).toHaveLength(253);
    expect(isLegalHost(at253)).toBe(true);
    expect(isLegalHost(`${at253}a`)).toBe(false);
  });
});

describe('isValidDomain (R73)', () => {
  it('treats empty as valid (no site)', () => {
    expect(isValidDomain('', null)).toBe(true);
    expect(isValidDomain('', 'github.com')).toBe(true);
  });

  it.each(['github.com', 'login.github.com', 'bbc.co.uk', 'localhost', '127.0.0.1', '[::1]'])(
    '%s is valid',
    (host) => {
      expect(isValidDomain(host, null)).toBe(true);
    },
  );

  it('accepts a punycode TLD host', () => {
    expect(isValidDomain('example.xn--p1ai', null)).toBe(true);
  });

  it('rejects a single-label host unless it is the tab host', () => {
    expect(isValidDomain('github', null)).toBe(false);
    expect(isValidDomain('github', 'github.com')).toBe(false);
    expect(isValidDomain('github', 'github')).toBe(true);
  });

  it.each(['a b.com', '-a.com', 'a-.com', 'a..com', 'github.com.', `${'a'.repeat(64)}.com`])(
    '%j is invalid even as the tab host',
    (host) => {
      expect(isValidDomain(host, null)).toBe(false);
      expect(isValidDomain(host, host)).toBe(false);
    },
  );
});

describe('defaultDomain (O24)', () => {
  it.each([
    ['https://www.github.com', 'github.com'],
    ['https://login.github.com', 'login.github.com'],
    ['http://localhost:3000', 'localhost'],
    ['https://github.com/a/b', 'github.com'],
    [null, ''],
    ['', ''],
    ['   ', ''],
  ])('%s → %j', (origin, expected) => {
    expect(defaultDomain(origin)).toBe(expected);
  });
});

describe('autoPrefix (R72)', () => {
  it.each([
    ['github.com', 'github'],
    ['login.github.com', 'github'],
    ['bbc.co.uk', 'bbc'],
    ['news.bbc.co.uk', 'bbc'],
    ['my-site.com', 'mysite'],
    ['my_site.com', 'my_site'],
    ['1password.com', '1password'],
    ['Example.com', 'example'],
    ['127.0.0.1', ''],
    ['[::1]', ''],
    ['localhost', 'localhost'],
    ['', ''],
  ])('%j → %j', (host, expected) => {
    expect(autoPrefix(host)).toBe(expected);
  });

  it('cuts a 70-character first label to 64', () => {
    const prefix = autoPrefix(`${'a'.repeat(70)}.com`);
    expect(prefix).toBe('a'.repeat(64));
  });

  it('cuts after removing disallowed characters', () => {
    expect(autoPrefix(`${'a-'.repeat(40)}.com`)).toBe('a'.repeat(40));
  });
});
