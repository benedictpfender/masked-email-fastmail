import { describe, expect, it } from 'vitest';
import type { MaskedEmail } from '../types';
import {
  footerStatus,
  normaliseAddressDomain,
  settingsFooterText,
  settingsStatus,
  tokenFieldOpen,
  visibleAliases,
} from './presentation';
import { INITIAL_CONNECTION, type ConnectionState, type ConnectionStatus } from './state';

const NOW = Date.UTC(2026, 5, 15, 12, 0, 0);
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

function conn(overrides: Partial<ConnectionState> = {}): ConnectionState {
  return { ...INITIAL_CONNECTION, ...overrides };
}

describe('footerStatus', () => {
  it('shows syncing first, even over a token error', () => {
    const c = conn({ status: 'invalid-token', syncingSince: NOW - 1000 });
    expect(footerStatus(c, NOW)).toEqual({
      kind: 'syncing',
      text: 'Syncing…',
      tooltip: 'Refresh from Fastmail',
    });
  });

  it('ignores a stale syncingSince', () => {
    const c = conn({ status: 'connected', lastSyncedAt: NOW - MIN, syncingSince: NOW - 10 * MIN });
    expect(footerStatus(c, NOW).kind).toBe('ok');
  });

  it.each(['invalid-token', 'no-permission'] as const)('reports a token error for %s', (status) => {
    const expected = {
      kind: 'token-error',
      text: 'Token error',
      tooltip:
        'Fastmail rejected the token or it can’t manage Masked Email. Click to open settings and see which.',
    };
    expect(footerStatus(conn({ status }), NOW)).toEqual(expected);
    // Token error wins over a sync-error-like state with a last sync.
    expect(footerStatus(conn({ status, lastSyncedAt: NOW - MIN }), NOW)).toEqual(expected);
  });

  it('reports checking', () => {
    expect(footerStatus(conn({ status: 'checking' }), NOW)).toEqual({
      kind: 'checking',
      text: 'Checking token…',
      tooltip: 'Checking the token with Fastmail',
    });
  });

  it('reports not set up', () => {
    expect(footerStatus(conn({ status: 'not-set-up' }), NOW)).toEqual({
      kind: 'not-set-up',
      text: 'Not synced yet',
      tooltip: 'Add a Fastmail token in settings',
    });
  });

  it('reports a sync error with a last sync time', () => {
    const c = conn({ status: 'sync-error', lastSyncedAt: NOW - 2 * HOUR });
    expect(footerStatus(c, NOW)).toEqual({
      kind: 'sync-error',
      text: 'Sync error · last synced 2 hours ago',
      tooltip:
        'Couldn’t reach Fastmail. Showing the saved list from 2 hours ago. It retries by itself; click to retry now.',
    });
  });

  it('uses yesterday and dates in sync-error wording', () => {
    const y = footerStatus(conn({ status: 'sync-error', lastSyncedAt: NOW - DAY - HOUR }), NOW);
    expect(y.text).toBe('Sync error · last synced yesterday');
    const old = footerStatus(
      conn({ status: 'sync-error', lastSyncedAt: Date.UTC(2025, 2, 12) }),
      NOW,
    );
    expect(old.text).toBe('Sync error · last synced 12 Mar 2025');
    expect(old.tooltip).toContain('saved list from 12 Mar 2025.');
  });

  it('reports a sync error that never synced', () => {
    expect(footerStatus(conn({ status: 'sync-error' }), NOW)).toEqual({
      kind: 'sync-error',
      text: 'Sync error · not synced yet',
      tooltip: 'Couldn’t reach Fastmail. It retries by itself; click to retry now.',
    });
  });

  it('reports connected with a relative time', () => {
    const c = conn({ status: 'connected', lastSyncedAt: NOW - MIN });
    expect(footerStatus(c, NOW)).toEqual({
      kind: 'ok',
      text: 'Synced 1 min ago',
      tooltip: 'Refresh from Fastmail',
    });
  });

  it('lower-cases "Just now"', () => {
    const c = conn({ status: 'connected', lastSyncedAt: NOW - 5000 });
    expect(footerStatus(c, NOW).text).toBe('Synced just now');
  });

  it('reports connected with no last sync as plain "Synced"', () => {
    expect(footerStatus(conn({ status: 'connected' }), NOW)).toEqual({
      kind: 'ok',
      text: 'Synced',
      tooltip: 'Refresh from Fastmail',
    });
  });
});

describe('settingsStatus', () => {
  const detail = 'Something went wrong (HTTP 503).';
  const rows: [ConnectionStatus, string, string, boolean, boolean][] = [
    ['connected', 'Connected', 'ok', false, false],
    ['checking', 'Checking token…', 'busy', false, false],
    ['not-set-up', 'Not set up', 'idle', false, false],
    ['sync-error', 'Couldn’t sync', 'amber', true, true],
    ['invalid-token', 'Invalid token', 'red', true, false],
    ['no-permission', 'No Masked Email permissions', 'red', true, false],
  ];

  it.each(rows)('%s', (status, label, tone, hasTooltip, canRetry) => {
    expect(settingsStatus(conn({ status, errorDetail: detail }))).toEqual({
      label,
      tone,
      tooltip: hasTooltip ? detail : null,
      canRetry,
    });
  });

  it('gives a null tooltip when an error status has no detail', () => {
    expect(settingsStatus(conn({ status: 'sync-error' })).tooltip).toBeNull();
  });
});

describe('settingsFooterText', () => {
  it('shows Synced with a relative time when connected', () => {
    const c = conn({ status: 'connected', lastSyncedAt: NOW - MIN });
    expect(settingsFooterText(c, NOW)).toBe('Synced 1 min ago');
  });

  it('shows plain Synced when connected without a last sync', () => {
    expect(settingsFooterText(conn({ status: 'connected' }), NOW)).toBe('Synced');
  });

  it('shows Last synced on a sync error', () => {
    const c = conn({ status: 'sync-error', lastSyncedAt: NOW - 2 * HOUR });
    expect(settingsFooterText(c, NOW)).toBe('Last synced 2 hours ago');
  });

  it('shows Last synced for a rejected token that once synced', () => {
    const c = conn({ status: 'invalid-token', lastSyncedAt: NOW - DAY - HOUR });
    expect(settingsFooterText(c, NOW)).toBe('Last synced yesterday');
  });

  it('shows Not synced yet for not-set-up and checking without a last sync', () => {
    expect(settingsFooterText(conn({ status: 'not-set-up' }), NOW)).toBe('Not synced yet');
    expect(settingsFooterText(conn({ status: 'checking' }), NOW)).toBe('Not synced yet');
  });

  it('shows Last synced while checking a token that synced before', () => {
    const c = conn({ status: 'checking', lastSyncedAt: NOW - MIN });
    expect(settingsFooterText(c, NOW)).toBe('Last synced 1 min ago');
  });

  it('shows Not synced yet for other statuses without a last sync', () => {
    expect(settingsFooterText(conn({ status: 'sync-error' }), NOW)).toBe('Not synced yet');
    expect(settingsFooterText(conn({ status: 'invalid-token' }), NOW)).toBe('Not synced yet');
  });
});

describe('tokenFieldOpen', () => {
  const cases: [ConnectionStatus, boolean][] = [
    ['not-set-up', true],
    ['invalid-token', false],
    ['no-permission', false],
    ['checking', false],
    ['connected', false],
    ['sync-error', false],
  ];
  it.each(cases)('%s -> %s', (status, expected) => {
    expect(tokenFieldOpen(conn({ status }))).toBe(expected);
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

describe('visibleAliases', () => {
  function alias(id: string, state: MaskedEmail['state'], createdAt: string): MaskedEmail {
    return {
      id,
      email: `${id}@example.com`,
      state,
      forDomain: '',
      description: '',
      lastMessageAt: null,
      createdAt,
      createdBy: '',
      url: null,
    };
  }

  it('drops pending aliases and sorts newest first', () => {
    const input = [
      alias('old', 'enabled', '2025-01-01T00:00:00Z'),
      alias('pend', 'pending', '2026-01-01T00:00:00Z'),
      alias('new', 'disabled', '2026-03-01T00:00:00Z'),
      alias('mid', 'deleted', '2025-06-01T00:00:00Z'),
    ];
    expect(visibleAliases(input).map((a) => a.id)).toEqual(['new', 'mid', 'old']);
  });

  it('puts empty createdAt last and keeps input order for ties', () => {
    const input = [
      alias('blank', 'enabled', ''),
      alias('a', 'enabled', '2025-01-01T00:00:00Z'),
      alias('b', 'enabled', '2025-01-01T00:00:00Z'),
    ];
    expect(visibleAliases(input).map((a) => a.id)).toEqual(['a', 'b', 'blank']);
  });

  it('does not mutate its input and returns a new array', () => {
    const input = [
      alias('a', 'enabled', '2025-01-01T00:00:00Z'),
      alias('b', 'enabled', '2026-01-01T00:00:00Z'),
    ];
    const snapshot = [...input];
    const out = visibleAliases(input);
    expect(input).toEqual(snapshot);
    expect(input.map((a) => a.id)).toEqual(['a', 'b']);
    expect(out).not.toBe(input);
  });
});
