import { vi } from 'vitest';
import type { ConnectionState } from '../connection/state';
import type { JmapClient, JmapSession } from '../jmap/client';
import type { MaskedEmail } from '../types';

export const TOKEN = 'fmu1-secret-token';
export const SESSION: JmapSession = {
  apiUrl: 'https://ams.api.fastmail.com/jmap/api/',
  accountId: 'u1',
  username: 'me@example.com',
};
export const FRESH_SESSION: JmapSession = { ...SESSION, accountId: 'u2' };

/** An enabled alias with no note and no mail; `overrides` replace any field. */
export function alias(id: string, overrides: Partial<MaskedEmail> = {}): MaskedEmail {
  return {
    id,
    email: `${id}@fastmail.com`,
    state: 'enabled',
    forDomain: '',
    description: '',
    lastMessageAt: null,
    createdAt: '2025-01-01T00:00:00Z',
    createdBy: 'test',
    url: null,
    ...overrides,
  };
}

const unstubbed = (name: string) => (): Promise<never> =>
  Promise.reject(new Error(`${name} is not stubbed`));

/**
 * A JmapClient whose methods are `vi.fn`s. getSession answers FRESH_SESSION; every other
 * method rejects until a test (or `overrides`) gives it an answer.
 */
export function fakeClient(overrides: Partial<JmapClient> = {}) {
  return {
    getSession: vi.fn<JmapClient['getSession']>(
      overrides.getSession ?? (() => Promise.resolve(FRESH_SESSION)),
    ),
    getMaskedEmails: vi.fn<JmapClient['getMaskedEmails']>(
      overrides.getMaskedEmails ?? unstubbed('getMaskedEmails'),
    ),
    createMaskedEmail: vi.fn<JmapClient['createMaskedEmail']>(
      overrides.createMaskedEmail ?? unstubbed('createMaskedEmail'),
    ),
    updateMaskedEmail: vi.fn<JmapClient['updateMaskedEmail']>(
      overrides.updateMaskedEmail ?? unstubbed('updateMaskedEmail'),
    ),
  };
}

/** The stored connection state after a successful sync for SESSION's account. */
export const connected = (overrides: Partial<ConnectionState> = {}): ConnectionState => ({
  status: 'connected',
  account: SESSION.username,
  lastSyncedAt: 500,
  syncingSince: null,
  errorDetail: null,
  ...overrides,
});

/** A promise settled from outside, to hold a request in flight. */
export function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
