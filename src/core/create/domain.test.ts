import { describe, expect, it } from 'vitest';
import { siteHost } from '../site';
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
    ['bücher.de', 'xn--bcher-kva.de', false],
    ['Bücher.DE', 'xn--bcher-kva.de', false],
    ['www.bücher.de', 'xn--bcher-kva.de', false],
    ['https://bücher.de/x', 'xn--bcher-kva.de', true],
    ['bücher.de/x', 'xn--bcher-kva.de', true],
    ['[0:0:0:0:0:0:0:1]', '[::1]', false],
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

describe('normaliseDomain edge cases (pinned behaviour)', () => {
  it('turns a bare "www." into the empty host (no site)', () => {
    expect(normaliseDomain('www.')).toEqual({ host: '', trimmed: false });
  });

  it('returns a malformed bracketed literal as typed', () => {
    expect(normaliseDomain('[dead]')).toEqual({ host: '[dead]', trimmed: false });
    expect(normaliseDomain('[:::]')).toEqual({ host: '[:::]', trimmed: false });
  });

  it('keeps an out-of-range IPv4 as typed: it is only checked by label shape', () => {
    // 256.0.0.1 has no URL characters, so it is not parsed. It is a legal label-shaped host with
    // a dot, so it is valid; Fastmail, not this field, is the judge of a typo like this.
    expect(normaliseDomain('256.0.0.1')).toEqual({ host: '256.0.0.1', trimmed: false });
    expect(isLegalHost('256.0.0.1')).toBe(true);
    expect(isValidDomain('256.0.0.1', null)).toBe(true);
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
    '[dead]',
    '[:::]',
    '[1]',
    '[.]',
    '[]',
    '[::1',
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
    '%j is invalid',
    (host) => {
      expect(isValidDomain(host, null)).toBe(false);
      expect(isValidDomain(host, 'example.com')).toBe(false);
    },
  );
});

describe('the tab host is always valid (R73)', () => {
  it.each([
    'https://a_b.example.com',
    'https://example.com.',
    'http://intranet',
    'http://localhost:3000',
    'http://127.0.0.1:8080',
    'https://www.github.com',
    'http://[::1]:3000',
  ])('the default for %s is valid', (origin) => {
    const host = defaultDomain(origin);
    expect(host).not.toBe('');
    expect(siteHost(origin)).toBe(host);
    expect(isValidDomain(host, host)).toBe(true);
  });

  it('does not make a different illegal host valid', () => {
    expect(isValidDomain('a_b.com', 'example.com')).toBe(false);
    expect(isValidDomain('example.com.', 'example.com')).toBe(false);
  });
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
    ['about:blank', ''],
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
    ['co.uk', 'co'],
    ['[dead]', ''],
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
