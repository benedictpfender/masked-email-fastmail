import { describe, expect, it } from 'vitest';
import type { MaskedEmail, MaskedEmailState } from '../types';
import { createdOnSite, shouldSaveIcon } from './trigger';

const ICON = 'data:image/png;base64,AAAA';

function alias(forDomain: string, state: MaskedEmailState = 'enabled'): MaskedEmail {
  return {
    id: `${state}.${forDomain}`,
    email: 'x@fastmail.com',
    state,
    forDomain,
    description: '',
    lastMessageAt: null,
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: 'test',
    url: null,
  };
}

const NONE: ReadonlySet<string> = new Set();

describe('shouldSaveIcon', () => {
  it('a site with an enabled alias gives its key', () => {
    const key = shouldSaveIcon({
      origin: 'https://github.com',
      favIconUrl: ICON,
      stored: NONE,
      aliases: [alias('https://github.com')],
    });
    expect(key).toBe('github.com');
  });

  it('login.github.com with an alias for github.com gives github.com', () => {
    const key = shouldSaveIcon({
      origin: 'https://login.github.com',
      favIconUrl: ICON,
      stored: NONE,
      aliases: [alias('https://github.com')],
    });
    expect(key).toBe('github.com');
  });

  it.each(['deleted', 'disabled'] as const)(
    'a site whose only alias is %s gives its key',
    (state) => {
      const key = shouldSaveIcon({
        origin: 'https://github.com',
        favIconUrl: ICON,
        stored: NONE,
        aliases: [alias('https://github.com', state)],
      });
      expect(key).toBe('github.com');
    },
  );

  it('a site whose only alias is pending gives null', () => {
    const key = shouldSaveIcon({
      origin: 'https://github.com',
      favIconUrl: ICON,
      stored: NONE,
      aliases: [alias('https://github.com', 'pending')],
    });
    expect(key).toBeNull();
  });

  it('no alias for the site gives null', () => {
    const key = shouldSaveIcon({
      origin: 'https://github.com',
      favIconUrl: ICON,
      stored: NONE,
      aliases: [alias('https://example.org')],
    });
    expect(key).toBeNull();
  });

  it('an https favIconUrl gives null', () => {
    const key = shouldSaveIcon({
      origin: 'https://github.com',
      favIconUrl: 'https://github.com/favicon.ico',
      stored: NONE,
      aliases: [alias('https://github.com')],
    });
    expect(key).toBeNull();
  });

  it('a null favIconUrl or origin gives null', () => {
    const aliases = [alias('https://github.com')];
    expect(
      shouldSaveIcon({ origin: 'https://github.com', favIconUrl: null, stored: NONE, aliases }),
    ).toBeNull();
    expect(shouldSaveIcon({ origin: null, favIconUrl: ICON, stored: NONE, aliases })).toBeNull();
  });

  it('an origin without a site key gives null', () => {
    const aliases = [alias('https://github.com')];
    expect(shouldSaveIcon({ origin: '', favIconUrl: ICON, stored: NONE, aliases })).toBeNull();
  });
});

describe('shouldSaveIcon with a stored icon (O53)', () => {
  it('a site that already has a stored icon gives null', () => {
    const key = shouldSaveIcon({
      origin: 'https://github.com',
      favIconUrl: ICON,
      stored: new Set(['github.com']),
      aliases: [alias('https://github.com')],
    });
    expect(key).toBeNull();
  });

  it('a stored icon under the registrable domain covers a subdomain tab', () => {
    const key = shouldSaveIcon({
      origin: 'https://login.github.com',
      favIconUrl: ICON,
      stored: new Map([['github.com', 'x']]),
      aliases: [alias('https://github.com')],
    });
    expect(key).toBeNull();
  });

  it('a stored icon of another site does not stop the save', () => {
    const key = shouldSaveIcon({
      origin: 'https://github.com',
      favIconUrl: ICON,
      stored: new Set(['example.org']),
      aliases: [alias('https://github.com')],
    });
    expect(key).toBe('github.com');
  });

  it('is decided before any alias is scanned', () => {
    // A getter that throws proves the alias list is never read.
    const aliases = new Proxy([] as MaskedEmail[], {
      get() {
        throw new Error('aliases were scanned');
      },
    });
    const key = shouldSaveIcon({
      origin: 'https://github.com',
      favIconUrl: ICON,
      stored: new Set(['github.com']),
      aliases,
    });
    expect(key).toBeNull();
  });
});

describe('createdOnSite', () => {
  it('is true when the alias is for the tab’s site', () => {
    expect(createdOnSite('https://login.github.com', alias('https://github.com'))).toBe(true);
  });

  it('is false when the alias’s domain was edited to another site', () => {
    expect(createdOnSite('https://github.com', alias('https://example.org'))).toBe(false);
  });

  it('is false with no origin or an alias with no site', () => {
    expect(createdOnSite(null, alias('https://github.com'))).toBe(false);
    expect(createdOnSite('https://github.com', alias(''))).toBe(false);
  });
});
