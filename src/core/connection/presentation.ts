import { relativeLong } from '../relativeTime';
import type { MaskedEmail } from '../types';
import { DEFAULT_ADDRESS_DOMAIN, isSyncing, type ConnectionState } from './state';

export type FooterKind =
  | 'ok'
  | 'syncing'
  | 'sync-error'
  | 'token-error'
  | 'not-set-up'
  | 'checking';

export interface FooterStatus {
  kind: FooterKind;
  text: string;
  tooltip: string;
}

export type StatusTone = 'ok' | 'busy' | 'idle' | 'amber' | 'red';

export interface SettingsStatus {
  label: string;
  tone: StatusTone;
  tooltip: string | null;
  canRetry: boolean;
}

/** "just now", "12 min ago", "yesterday" or "12 Mar 2025": relativeLong with a lower-case first letter. */
function ago(then: number, now: number): string {
  const text = relativeLong(new Date(then), new Date(now));
  return text.charAt(0).toLowerCase() + text.slice(1);
}

export function footerStatus(connection: ConnectionState, now: number): FooterStatus {
  if (isSyncing(connection, now)) {
    return { kind: 'syncing', text: 'Syncing…', tooltip: 'Refresh from Fastmail' };
  }
  const { status, lastSyncedAt } = connection;
  switch (status) {
    case 'invalid-token':
    case 'no-permission':
      return {
        kind: 'token-error',
        text: 'Token error',
        tooltip:
          'Fastmail rejected the token or it can’t manage Masked Email. Click to open settings and see which.',
      };
    case 'checking':
      return {
        kind: 'checking',
        text: 'Checking token…',
        tooltip: 'Checking the token with Fastmail',
      };
    case 'not-set-up':
      return {
        kind: 'not-set-up',
        text: 'Not synced yet',
        tooltip: 'Add a Fastmail token in settings',
      };
    case 'sync-error':
      if (lastSyncedAt === null) {
        return {
          kind: 'sync-error',
          text: 'Sync error · not synced yet',
          tooltip: 'Couldn’t reach Fastmail. It retries by itself; click to retry now.',
        };
      }
      return {
        kind: 'sync-error',
        text: `Sync error · last synced ${ago(lastSyncedAt, now)}`,
        tooltip: `Couldn’t reach Fastmail. Showing the saved list from ${ago(lastSyncedAt, now)}. It retries by itself; click to retry now.`,
      };
    case 'connected':
      return {
        kind: 'ok',
        text: lastSyncedAt === null ? 'Synced' : `Synced ${ago(lastSyncedAt, now)}`,
        tooltip: 'Refresh from Fastmail',
      };
  }
}

export function settingsStatus(connection: ConnectionState): SettingsStatus {
  const detail = connection.errorDetail;
  switch (connection.status) {
    case 'connected':
      return { label: 'Connected', tone: 'ok', tooltip: null, canRetry: false };
    case 'checking':
      return { label: 'Checking token…', tone: 'busy', tooltip: null, canRetry: false };
    case 'not-set-up':
      return { label: 'Not set up', tone: 'idle', tooltip: null, canRetry: false };
    case 'sync-error':
      return { label: 'Couldn’t sync', tone: 'amber', tooltip: detail, canRetry: true };
    case 'invalid-token':
      return { label: 'Invalid token', tone: 'red', tooltip: detail, canRetry: false };
    case 'no-permission':
      return {
        label: 'No Masked Email permissions',
        tone: 'red',
        tooltip: detail,
        canRetry: false,
      };
  }
}

/** The sync line in the Settings page footer. */
export function settingsFooterText(connection: ConnectionState, now: number): string {
  const { status, lastSyncedAt } = connection;
  if ((status === 'not-set-up' || status === 'checking') && lastSyncedAt === null) {
    return 'Not synced yet';
  }
  if (status === 'connected') {
    return lastSyncedAt === null ? 'Synced' : `Synced ${ago(lastSyncedAt, now)}`;
  }
  if (lastSyncedAt !== null) return `Last synced ${ago(lastSyncedAt, now)}`;
  return 'Not synced yet';
}

/**
 * True when Settings should show the open token field: nothing has been submitted. A submitted token
 * (checking, saved, or rejected) shows as dots that can only be cleared (owner decision O11).
 */
export function tokenFieldOpen(connection: ConnectionState): boolean {
  return connection.status === 'not-set-up';
}

const DOMAIN_PATTERN = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** Trim and lower-case; empty means the default domain; null when the input is not a valid domain. */
export function normaliseAddressDomain(input: string): string | null {
  const domain = input.trim().toLowerCase();
  if (domain === '') return DEFAULT_ADDRESS_DOMAIN;
  return DOMAIN_PATTERN.test(domain) ? domain : null;
}

/** Aliases the lists show: pending ones hidden, newest first. Returns a new array. */
export function visibleAliases(aliases: readonly MaskedEmail[]): MaskedEmail[] {
  return aliases
    .filter((a) => a.state !== 'pending')
    .toSorted((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}
