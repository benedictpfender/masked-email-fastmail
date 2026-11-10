import { INITIAL_CONNECTION, KEYS, type ConnectionState } from '../../core/connection/state';
import type { Platform } from '../../core/platform';
import { createMemoryStore } from '../../core/testing/memoryStore';
import type { MaskedEmail } from '../../core/types';

/**
 * In-memory platform for looking at the popup in a plain browser page (screenshots, design review).
 * main.tsx loads it with a dynamic import only when the WebExtension APIs are missing, so it can never
 * be the real path inside the installed extension and sits in a chunk the extension never fetches. It holds sample data only; commands do nothing.
 */

export type PreviewState = 'not-set-up' | 'connected' | 'sync-error' | 'invalid-token' | 'checking';
export type PreviewView = 'list' | 'settings';

export interface PreviewOptions {
  state: PreviewState;
  view: PreviewView | null;
}

const STATES: readonly PreviewState[] = [
  'not-set-up',
  'connected',
  'sync-error',
  'invalid-token',
  'checking',
];

export function parsePreviewOptions(search: string): PreviewOptions {
  const params = new URLSearchParams(search);
  const state = params.get('state');
  const view = params.get('view');
  return {
    state: STATES.find((s) => s === state) ?? 'connected',
    view: view === 'list' || view === 'settings' ? view : null,
  };
}

function sampleAliases(now: number): MaskedEmail[] {
  const day = 86_400_000;
  const make = (
    id: string,
    email: string,
    state: MaskedEmail['state'],
    forDomain: string,
    description: string,
    createdAgo: number,
    lastMailAgo: number | null,
  ): MaskedEmail => ({
    id,
    email,
    state,
    forDomain,
    description,
    createdAt: new Date(now - createdAgo).toISOString(),
    lastMessageAt: lastMailAgo === null ? null : new Date(now - lastMailAgo).toISOString(),
    createdBy: 'Masked Email for Fastmail',
    url: null,
  });
  return [
    make(
      'm1',
      'quick.otter.4821@fastmail.com',
      'enabled',
      'https://github.com',
      'GitHub',
      2 * day,
      3_600_000,
    ),
    make(
      'm2',
      'calm.maple.1093@fastmail.com',
      'enabled',
      'https://www.example.com',
      'Example shop',
      9 * day,
      3 * day,
    ),
    make(
      'm3',
      'dusty.fern.7750@fastmail.com',
      'disabled',
      'https://news.example.org',
      'Newsletter',
      30 * day,
      null,
    ),
  ];
}

function seed(state: PreviewState, now: number): Record<string, unknown> {
  if (state === 'not-set-up') {
    return { [KEYS.connection]: INITIAL_CONNECTION, [KEYS.aliases]: [] };
  }
  if (state === 'checking') {
    return { [KEYS.connection]: { ...INITIAL_CONNECTION, status: 'checking' }, [KEYS.aliases]: [] };
  }
  const base: ConnectionState = {
    status: 'connected',
    account: 'alex@fastmail.com',
    lastSyncedAt: now - 60_000,
    syncingSince: null,
    errorDetail: null,
  };
  const connection: ConnectionState =
    state === 'connected'
      ? base
      : state === 'sync-error'
        ? {
            ...base,
            status: 'sync-error',
            lastSyncedAt: now - 2 * 3_600_000,
            errorDetail: 'Fastmail didn’t respond (HTTP 503)',
          }
        : { ...base, status: 'invalid-token', errorDetail: 'Fastmail returned HTTP 401' };
  return { [KEYS.connection]: connection, [KEYS.aliases]: sampleAliases(now) };
}

export function createPreviewPlatform(state: PreviewState): Platform {
  return {
    storage: createMemoryStore(seed(state, Date.now())),
    clipboard: { writeText: () => Promise.resolve() },
    currentSite: { get: () => Promise.resolve(null) },
    commands: {
      saveToken: () => Promise.resolve(),
      clearToken: () => Promise.resolve(),
      sync: () => Promise.resolve(),
    },
  };
}
