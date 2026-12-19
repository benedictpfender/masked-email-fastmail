import type { ChangeRecords } from '../changes/types';
import { REQUEST_TIMEOUT_MS } from '../jmap/client';

export const SCHEMA_VERSION = 1;
export const KEYS = {
  schemaVersion: 'schemaVersion',
  token: 'token',
  session: 'session',
  connection: 'connection',
  aliases: 'aliases',
  addressDomain: 'addressDomain',
  listSort: 'listSort',
  /** Id of an alias created while no popup was waiting for it; the next popup pins it (O27, R96). */
  unseenCreateId: 'unseenCreateId',
  /** One record per alias with a row action in flight or failed; only the background writes it (O32, R103). */
  changes: 'changes',
  /** Saved site icons, `{ account, sites }`; only the background writes it (R135). */
  icons: 'icons',
} as const;
export const SECRET_KEYS: readonly string[] = [KEYS.token];
export const DEFAULT_ADDRESS_DOMAIN = 'fastmail.com';

export type ConnectionStatus =
  | 'not-set-up'
  | 'checking'
  | 'connected'
  | 'sync-error'
  | 'invalid-token'
  | 'no-permission';

export interface ConnectionState {
  status: ConnectionStatus;
  /** session.username once a token has been accepted. */
  account: string | null;
  /** Epoch ms of the last successful MaskedEmail/get. */
  lastSyncedAt: number | null;
  /** Epoch ms when the running sync started; null when idle. */
  syncingSince: number | null;
  /** Plain-language detail for tooltips, from statusForError. Never holds the token or a URL. */
  errorDetail: string | null;
}

export const INITIAL_CONNECTION: ConnectionState = {
  status: 'not-set-up',
  account: null,
  lastSyncedAt: null,
  syncingSince: null,
  errorDetail: null,
};

/** A sync is "running" only if it started less than 2 × REQUEST_TIMEOUT_MS ago (a killed event page leaves syncingSince behind). */
export function isSyncing(connection: ConnectionState, now: number): boolean {
  return connection.syncingSince !== null && now - connection.syncingSince < 2 * REQUEST_TIMEOUT_MS;
}

export const STALE_AFTER_MS = 60_000;

/**
 * Whether opening the popup starts a sync: not when nothing is set up or one is running; otherwise
 * when the list was never synced or is stale, or while any change is pending (R6, R187).
 */
export function syncOnOpen(
  connection: ConnectionState,
  records: ChangeRecords,
  now: number,
): boolean {
  if (connection.status === 'not-set-up' || isSyncing(connection, now)) return false;
  const { lastSyncedAt } = connection;
  if (lastSyncedAt === null || now - lastSyncedAt > STALE_AFTER_MS) return true;
  return Object.values(records).some((record) => record.status === 'pending');
}
