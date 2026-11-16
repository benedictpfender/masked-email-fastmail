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

const SETTINGS: Record<ConnectionStatus, Pick<SettingsStatus, 'label' | 'tone'>> = {
  connected: { label: 'Connected', tone: 'ok' },
  checking: { label: 'Checking token…', tone: 'busy' },
  'not-set-up': { label: 'Not set up', tone: 'idle' },
  'sync-error': { label: 'Couldn’t sync', tone: 'amber' },
  'invalid-token': { label: 'Invalid token', tone: 'red' },
  'no-permission': { label: 'No Masked Email permissions', tone: 'red' },
};

/**
 * Every text and flag the UI shows about the connection: the popup footer, the Settings status line
 * and sync line, and whether Settings shows the open token field. That field is open only while nothing
 * has been submitted; a submitted token (checking, saved or rejected) shows as dots that can only be
 * cleared (owner decision O11).
 */
export function describeConnection(
  connection: ConnectionState,
  now: number,
): {
  footer: FooterStatus;
  settings: SettingsStatus;
  settingsFooter: string;
  tokenFieldOpen: boolean;
} {
  const { status, lastSyncedAt, errorDetail } = connection;
  const when = lastSyncedAt === null ? null : ago(lastSyncedAt, now);
  const synced = when === null ? 'Synced' : `Synced ${when}`;

  let footer: FooterStatus;
  if (isSyncing(connection, now)) {
    footer = { kind: 'syncing', text: 'Syncing…', tooltip: REFRESH };
  } else if (status === 'connected') {
    footer = { kind: 'ok', text: synced, tooltip: REFRESH };
  } else if (status === 'sync-error') {
    footer =
      when === null
        ? {
            kind: 'sync-error',
            text: 'Sync error · not synced yet',
            tooltip: 'Couldn’t reach Fastmail. It retries by itself; click to retry now.',
          }
        : {
            kind: 'sync-error',
            text: `Sync error · last synced ${when}`,
            tooltip: `Couldn’t reach Fastmail. Showing the saved list from ${when}. It retries by itself; click to retry now.`,
          };
  } else if (status === 'checking') {
    footer = {
      kind: 'checking',
      text: 'Checking token…',
      tooltip: 'Checking the token with Fastmail',
    };
  } else if (status === 'not-set-up') {
    footer = {
      kind: 'not-set-up',
      text: 'Not synced yet',
      tooltip: 'Add a Fastmail token in settings',
    };
  } else {
    footer = {
      kind: 'token-error',
      text: 'Token error',
      tooltip:
        'Fastmail rejected the token or it can’t manage Masked Email. Click to open settings and see which.',
    };
  }

  const { label, tone } = SETTINGS[status];
  const failed = tone === 'amber' || tone === 'red';
  return {
    footer,
    settings: {
      label,
      tone,
      tooltip: failed ? errorDetail : null,
      canRetry: status === 'sync-error',
    },
    settingsFooter:
      status === 'connected' ? synced : when === null ? 'Not synced yet' : `Last synced ${when}`,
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
