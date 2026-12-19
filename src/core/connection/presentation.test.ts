import { describe, expect, it } from 'vitest';
import { describeConnection, normaliseAddressDomain } from './presentation';
import { INITIAL_CONNECTION, type ConnectionState } from './state';

const NOW = Date.UTC(2026, 5, 15, 12, 0, 0);
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

function conn(overrides: Partial<ConnectionState> = {}): ConnectionState {
  return { ...INITIAL_CONNECTION, ...overrides };
}

const DETAIL = 'Something went wrong (HTTP 503).';
const TOKEN_ERROR = {
  kind: 'token-error',
  text: 'Token error',
  tooltip:
    'Fastmail rejected the token or it can’t manage Masked Email. Click to open settings and see which.',
} as const;
const REFRESH = 'Refresh from Fastmail';
const RETRY_TIP = 'It retries by itself; click to retry now.';
const NOT_SYNCED = 'Not synced yet';
const SYNCING = { kind: 'syncing', text: 'Syncing…', tooltip: REFRESH } as const;
/** The Settings sync button when it syncs on click: neutral, whatever went wrong (O69). */
const settingsSync = (text: string) => ({ kind: 'ok', text, tooltip: REFRESH }) as const;

type Described = ReturnType<typeof describeConnection>;
type Row = [name: string, connection: Partial<ConnectionState>, expected: Described];

const ok = (text: string, footerText: string): Described => ({
  footer: { kind: 'ok', text, tooltip: REFRESH },
  settings: { label: 'Connected', tone: 'ok', tooltip: null, canRetry: false },
  settingsSync: settingsSync(footerText),
  tokenFieldOpen: false,
});
const syncError = (text: string, tooltip: string, footerText: string): Described => ({
  footer: { kind: 'sync-error', text, tooltip },
  settings: { label: 'Couldn’t sync', tone: 'amber', tooltip: DETAIL, canRetry: true },
  settingsSync: settingsSync(footerText),
  tokenFieldOpen: false,
});
const rejected = (label: string, footerText: string): Described => ({
  footer: TOKEN_ERROR,
  settings: { label, tone: 'red', tooltip: DETAIL, canRetry: false },
  settingsSync: settingsSync(footerText),
  tokenFieldOpen: false,
});
const checking = (footerText: string): Described => ({
  footer: {
    kind: 'checking',
    text: 'Checking token…',
    tooltip: 'Checking the token with Fastmail',
  },
  settings: { label: 'Checking token…', tone: 'busy', tooltip: null, canRetry: false },
  settingsSync: {
    kind: 'checking',
    text: footerText,
    tooltip: 'Checking the token with Fastmail',
  },
  tokenFieldOpen: false,
});

const rows: Row[] = [
  [
    'not set up',
    { status: 'not-set-up', errorDetail: DETAIL },
    {
      footer: { kind: 'not-set-up', text: NOT_SYNCED, tooltip: 'Add a Fastmail token in settings' },
      settings: { label: 'Not set up', tone: 'idle', tooltip: null, canRetry: false },
      settingsSync: {
        kind: 'not-set-up',
        text: NOT_SYNCED,
        tooltip: 'Add a Fastmail token above to sync',
      },
      tokenFieldOpen: true,
    },
  ],
  ['checking, never synced', { status: 'checking', errorDetail: DETAIL }, checking(NOT_SYNCED)],
  [
    'checking, synced before',
    { status: 'checking', lastSyncedAt: NOW - MIN },
    checking('Last synced 1 min ago'),
  ],
  ['connected, no last sync', { status: 'connected', errorDetail: DETAIL }, ok('Synced', 'Synced')],
  [
    'connected, a minute ago',
    { status: 'connected', lastSyncedAt: NOW - MIN },
    ok('Synced 1 min ago', 'Synced 1 min ago'),
  ],
  [
    'connected, lower-cases "Just now"',
    { status: 'connected', lastSyncedAt: NOW - 5000 },
    ok('Synced just now', 'Synced just now'),
  ],
  [
    'connected, ignores a stale syncingSince',
    { status: 'connected', lastSyncedAt: NOW - MIN, syncingSince: NOW - 10 * MIN },
    ok('Synced 1 min ago', 'Synced 1 min ago'),
  ],
  [
    'connected and syncing',
    { status: 'connected', lastSyncedAt: NOW - MIN, syncingSince: NOW - 1000 },
    {
      ...ok('Synced 1 min ago', 'Synced 1 min ago'),
      footer: SYNCING,
      settingsSync: SYNCING,
    },
  ],
  [
    'invalid token and syncing: syncing wins the footer only',
    { status: 'invalid-token', errorDetail: DETAIL, syncingSince: NOW - 1000 },
    {
      ...rejected('Invalid token', NOT_SYNCED),
      footer: SYNCING,
      settingsSync: SYNCING,
    },
  ],
  [
    'sync error, 2 hours ago',
    { status: 'sync-error', errorDetail: DETAIL, lastSyncedAt: NOW - 2 * HOUR },
    syncError(
      'Sync error · last synced 2 hours ago',
      `Couldn’t sync with Fastmail. Showing the saved list from 2 hours ago. ${RETRY_TIP}`,
      'Last synced 2 hours ago',
    ),
  ],
  [
    'sync error, yesterday',
    { status: 'sync-error', errorDetail: DETAIL, lastSyncedAt: NOW - DAY - HOUR },
    syncError(
      'Sync error · last synced yesterday',
      `Couldn’t sync with Fastmail. Showing the saved list from yesterday. ${RETRY_TIP}`,
      'Last synced yesterday',
    ),
  ],
  [
    'sync error, a date',
    { status: 'sync-error', errorDetail: DETAIL, lastSyncedAt: Date.UTC(2025, 2, 12) },
    syncError(
      'Sync error · last synced 12 Mar 2025',
      `Couldn’t sync with Fastmail. Showing the saved list from 12 Mar 2025. ${RETRY_TIP}`,
      'Last synced 12 Mar 2025',
    ),
  ],
  [
    'sync error, never synced',
    { status: 'sync-error', errorDetail: DETAIL },
    syncError(
      'Sync error · not synced yet',
      `Couldn’t sync with Fastmail. ${RETRY_TIP}`,
      NOT_SYNCED,
    ),
  ],
  [
    'sync error without a detail: no settings tooltip',
    { status: 'sync-error' },
    {
      ...syncError(
        'Sync error · not synced yet',
        `Couldn’t sync with Fastmail. ${RETRY_TIP}`,
        NOT_SYNCED,
      ),
      settings: { label: 'Couldn’t sync', tone: 'amber', tooltip: null, canRetry: true },
    },
  ],
  [
    'invalid token, never synced',
    { status: 'invalid-token', errorDetail: DETAIL },
    rejected('Invalid token', NOT_SYNCED),
  ],
  [
    'invalid token that synced before',
    { status: 'invalid-token', errorDetail: DETAIL, lastSyncedAt: NOW - DAY - HOUR },
    rejected('Invalid token', 'Last synced yesterday'),
  ],
  [
    'no permission, token error wins over a last sync',
    { status: 'no-permission', errorDetail: DETAIL, lastSyncedAt: NOW - MIN },
    rejected('No Masked Email permissions', 'Last synced 1 min ago'),
  ],
  [
    'no permission, never synced',
    { status: 'no-permission', errorDetail: DETAIL },
    rejected('No Masked Email permissions', NOT_SYNCED),
  ],
];

describe('describeConnection', () => {
  it.each(rows)('%s', (_name, overrides, expected) => {
    expect(describeConnection(conn(overrides), NOW)).toEqual(expected);
  });
});

describe('normaliseAddressDomain', () => {
  it('trims and lower-cases', () => {
    expect(normaliseAddressDomain('  Example.COM ')).toBe('example.com');
  });
  it('falls back to the default for empty input', () => {
    expect(normaliseAddressDomain('')).toBe('fastmail.com');
    expect(normaliseAddressDomain('   ')).toBe('fastmail.com');
  });
  it('accepts multi-label domains', () => {
    expect(normaliseAddressDomain('my.custom-domain.co.uk')).toBe('my.custom-domain.co.uk');
  });
  it.each([
    'not a domain',
    'https://x.com',
    'localhost',
    '-a.com',
    'a-.com',
    'a.c',
    'a..com',
    'x.com/path',
    'user@x.com',
  ])('rejects %j', (input) => {
    expect(normaliseAddressDomain(input)).toBeNull();
  });
  it('rejects a domain over 253 characters', () => {
    expect(normaliseAddressDomain(`${'a.'.repeat(130)}com`)).toBeNull();
  });
});
