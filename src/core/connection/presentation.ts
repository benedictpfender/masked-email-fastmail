import { relativeLong } from '../relativeTime';
import {
  DEFAULT_ADDRESS_DOMAIN,
  isSyncing,
  type ConnectionState,
  type ConnectionStatus,
} from './state';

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

const REFRESH = 'Refresh from Fastmail';
const SYNCING: FooterStatus = { kind: 'syncing', text: 'Syncing…', tooltip: REFRESH };

/** `failed` statuses show the stored error detail as the Settings tooltip. */
const SETTINGS: Record<
  ConnectionStatus,
  Pick<SettingsStatus, 'label' | 'tone'> & { failed: boolean }
> = {
  connected: { label: 'Connected', tone: 'ok', failed: false },
  checking: { label: 'Checking token…', tone: 'busy', failed: false },
  'not-set-up': { label: 'Not set up', tone: 'idle', failed: false },
  'sync-error': { label: 'Couldn’t sync', tone: 'amber', failed: true },
  'invalid-token': { label: 'Invalid token', tone: 'red', failed: true },
  'no-permission': { label: 'No Masked Email permissions', tone: 'red', failed: true },
};

/** The popup footer for a status that is not syncing; the `never` default makes a new status a compile error. */
function footerFor(status: ConnectionStatus, when: string | null, synced: string): FooterStatus {
  switch (status) {
    case 'connected':
      return { kind: 'ok', text: synced, tooltip: REFRESH };
    case 'sync-error':
      return when === null
        ? {
            kind: 'sync-error',
            text: 'Sync error · not synced yet',
            tooltip: 'Couldn’t sync with Fastmail. It retries by itself; click to retry now.',
          }
        : {
            kind: 'sync-error',
            text: `Sync error · last synced ${when}`,
            tooltip: `Couldn’t sync with Fastmail. Showing the saved list from ${when}. It retries by itself; click to retry now.`,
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
    case 'invalid-token':
    case 'no-permission':
      return {
        kind: 'token-error',
        text: 'Token error',
        tooltip:
          'Fastmail rejected the token or it can’t manage Masked Email. Click to open settings and see which.',
      };
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}

/**
 * The Settings footer's sync button (O69): neutral, because the status line above it names the
 * problem; inert while there is no token or the token is being checked, as a sync then does nothing.
 */
function settingsSyncFor(
  status: ConnectionStatus,
  when: string | null,
  synced: string,
): FooterStatus {
  const text =
    status === 'connected' ? synced : when === null ? 'Not synced yet' : `Last synced ${when}`;
  if (status === 'not-set-up') {
    return { kind: 'not-set-up', text, tooltip: 'Add a Fastmail token above to sync' };
  }
  if (status === 'checking') {
    return { kind: 'checking', text, tooltip: 'Checking the token with Fastmail' };
  }
  return { kind: 'ok', text, tooltip: REFRESH };
}

/**
 * Every text and flag the UI shows about the connection: the popup footer, the Settings status line
 * and sync button, and whether Settings shows the open token field. That field is open only while nothing
 * has been submitted; a submitted token (checking, saved or rejected) shows as dots that can only be
 * cleared (owner decision O11).
 */
export function describeConnection(
  connection: ConnectionState,
  now: number,
): {
  footer: FooterStatus;
  settings: SettingsStatus;
  settingsSync: FooterStatus;
  tokenFieldOpen: boolean;
} {
  const { status, lastSyncedAt, errorDetail } = connection;
  const when = lastSyncedAt === null ? null : ago(lastSyncedAt, now);
  const synced = when === null ? 'Synced' : `Synced ${when}`;

  const syncing = isSyncing(connection, now);
  const footer = syncing ? SYNCING : footerFor(status, when, synced);

  const { label, tone, failed } = SETTINGS[status];
  return {
    footer,
    settings: {
      label,
      tone,
      tooltip: failed ? errorDetail : null,
      canRetry: status === 'sync-error',
    },
    settingsSync: syncing ? SYNCING : settingsSyncFor(status, when, synced),
    tokenFieldOpen: status === 'not-set-up',
  };
}

const DOMAIN_PATTERN = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** Trim and lower-case; empty means the default domain; null when the input is not a valid domain. */
export function normaliseAddressDomain(input: string): string | null {
  const domain = input.trim().toLowerCase();
  if (domain === '') return DEFAULT_ADDRESS_DOMAIN;
  return DOMAIN_PATTERN.test(domain) ? domain : null;
}
