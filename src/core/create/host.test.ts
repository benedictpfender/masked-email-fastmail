import { describe, expect, it } from 'vitest';
import { isBracketedIpv6, isIpLiteral, isLegalHost, urlHostname } from './host';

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

describe('isIpLiteral', () => {
  it.each(['127.0.0.1', '[::1]', '[2001:db8::1]'])('%s is an IP literal', (host) => {
    expect(isIpLiteral(host)).toBe(true);
  });

  it.each(['256.0.0.1', 'example.com', '[dead]', '::1'])('%s is not one', (host) => {
    expect(isIpLiteral(host)).toBe(false);
  });
});

describe('isBracketedIpv6 and urlHostname', () => {
  it('needs the URL parser to hand the literal back unchanged', () => {
    expect(isBracketedIpv6('[::1]')).toBe(true);
    expect(isBracketedIpv6('[1]')).toBe(false);
    expect(urlHostname('[::1]:8080')).toBe('[::1]');
    expect(urlHostname('exa mple.com')).toBeNull();
  });
});
