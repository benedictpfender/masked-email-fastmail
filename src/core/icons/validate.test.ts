import { describe, expect, it } from 'vitest';
import { MAX_ICON_CHARS, MAX_SOURCE_CHARS, PNG_PREFIX } from './types';
import {
  iconMime,
  isIconSource,
  isSiteKeyShape,
  isStoredIcon,
  parseSiteIcons,
  usableIcons,
} from './validate';

const png = `${PNG_PREFIX}AAAA`;

describe('iconMime', () => {
  it('returns the lower-cased MIME type', () => {
    expect(iconMime('DATA:IMAGE/X-ICON;base64,AAAA')).toBe('image/x-icon');
    expect(iconMime('data:image/svg+xml;charset=utf-8,%3Csvg')).toBe('image/svg+xml');
    expect(iconMime('data:image/png,AAAA')).toBe('image/png');
  });

  it('returns null when the source is not a data URL with a MIME type', () => {
    expect(iconMime('https://x')).toBeNull();
    expect(iconMime('data:,x')).toBeNull();
    expect(iconMime('data:;base64,AAAA')).toBeNull();
    expect(iconMime('data:image/png')).toBeNull();
    expect(iconMime('')).toBeNull();
  });
});

describe('isIconSource', () => {
  it.each([
    'data:image/png;base64,AAAA',
    'data:image/jpeg;base64,AAAA',
    'data:image/gif;base64,AAAA',
    'data:image/webp;base64,AAAA',
    'data:image/bmp;base64,AAAA',
    'data:image/svg+xml;base64,PHN2Zz4=',
    'data:image/svg+xml;charset=utf-8,%3Csvg%3E%3C/svg%3E',
    'DATA:IMAGE/X-ICON;base64,AAAA',
    'data:image/vnd.microsoft.icon;base64,AAAA',
  ])('accepts %s', (source) => {
    expect(isIconSource(source)).toBe(true);
  });

  it.each([
    'https://github.com/favicon.ico',
    'data:text/html;base64,AAAA',
    'data:image/svg',
    'data:image/tiff;base64,AAAA',
    'data:,x',
    '',
  ])('rejects %s', (source) => {
    expect(isIconSource(source)).toBe(false);
  });

  it('rejects a non-string', () => {
    expect(isIconSource(undefined)).toBe(false);
    expect(isIconSource(null)).toBe(false);
    expect(isIconSource(5)).toBe(false);
    expect(isIconSource({})).toBe(false);
  });

  it('accepts a source of exactly the maximum length and rejects one character more', () => {
    const head = 'data:image/png;base64,';
    expect(isIconSource(head + 'A'.repeat(MAX_SOURCE_CHARS - head.length))).toBe(true);
    expect(isIconSource(head + 'A'.repeat(MAX_SOURCE_CHARS - head.length + 1))).toBe(false);
  });
});

describe('isSiteKeyShape', () => {
  it.each(['github.com', 'localhost', 'xn--bcher-kva.example', '127.0.0.1', 'a', '1a.b2'])(
    'accepts %s',
    (key) => {
      expect(isSiteKeyShape(key)).toBe(true);
    },
  );

  it.each(['', 'GitHub.com', '-a.com', 'a-.com', 'a..com', '[::1]', 'a.com/', 'a b.com', '.a.com'])(
    'rejects %j',
    (key) => {
      expect(isSiteKeyShape(key)).toBe(false);
    },
  );

  it('rejects a key over 253 characters and accepts one of exactly 253', () => {
    const label = 'a'.repeat(63);
    const at253 = [label, label, label, 'a'.repeat(61)].join('.');
    expect(at253).toHaveLength(253);
    expect(isSiteKeyShape(at253)).toBe(true);
    expect(isSiteKeyShape(`${at253}a`)).toBe(false);
    expect(isSiteKeyShape('a'.repeat(254))).toBe(false);
  });

  it('rejects a non-string', () => {
    expect(isSiteKeyShape(5)).toBe(false);
    expect(isSiteKeyShape(null)).toBe(false);
    expect(isSiteKeyShape(undefined)).toBe(false);
  });
});

describe('isStoredIcon', () => {
  it('accepts a PNG data URL', () => {
    expect(isStoredIcon(png)).toBe(true);
  });

  it('rejects other image types and non-strings', () => {
    expect(isStoredIcon('data:image/jpeg;base64,AAAA')).toBe(false);
    expect(isStoredIcon('data:image/svg+xml,%3Csvg%3E')).toBe(false);
    expect(isStoredIcon('https://x/y.png')).toBe(false);
    expect(isStoredIcon(null)).toBe(false);
  });

  it('accepts exactly the maximum length and rejects one character more', () => {
    expect(isStoredIcon(PNG_PREFIX + 'A'.repeat(MAX_ICON_CHARS - PNG_PREFIX.length))).toBe(true);
    expect(isStoredIcon(PNG_PREFIX + 'A'.repeat(MAX_ICON_CHARS - PNG_PREFIX.length + 1))).toBe(
      false,
    );
  });
});

describe('usableIcons', () => {
  it.each([
    ['undefined', undefined],
    ['null', null],
    ['an array', []],
    ['a string', 'x'],
    ['no account', { sites: {} }],
    ['a non-string account', { account: 1, sites: {} }],
    ['no sites', { account: 'a@b' }],
    ['null sites', { account: 'a@b', sites: null }],
    ['array sites', { account: 'a@b', sites: [png] }],
  ])('gives an empty map for %s', (_name, value) => {
    expect(usableIcons(value).size).toBe(0);
  });

  it('keeps the valid entries and drops the bad ones', () => {
    const icons = usableIcons({
      account: 'a@b',
      sites: {
        'github.com': png,
        'Bad Key': png,
        'x.com': 'data:image/svg+xml,%3Csvg%3E',
        'y.com': 5,
      },
    });
    expect([...icons]).toEqual([['github.com', png]]);
  });

  it('does not require the account to be non-empty', () => {
    expect(usableIcons({ account: '', sites: { 'a.com': png } }).get('a.com')).toBe(png);
  });
});

describe('parseSiteIcons', () => {
  it('returns the value when it has an account and a sites object', () => {
    const value = { account: 'me@example.com', sites: { 'a.com': png } };
    expect(parseSiteIcons(value)).toEqual(value);
  });

  it.each([
    undefined,
    null,
    'x',
    [],
    {},
    { account: '', sites: {} },
    { account: 1, sites: {} },
    { account: 'me', sites: null },
    { account: 'me', sites: [] },
    { account: 'me' },
  ])('returns null for %j', (value) => {
    expect(parseSiteIcons(value)).toBeNull();
  });
});
