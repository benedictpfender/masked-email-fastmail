import { useState, type RefObject } from 'react';
import type { FooterKind, FooterStatus } from '../../core/connection/presentation';
import { GearIcon } from '../icons';
import { SyncButton } from './SyncButton';
import './Footer.css';

interface FooterProps {
  status: FooterStatus;
  onSync: () => void;
  onOpenSettings: () => void;
  /** The user's successful syncs, for the green tick (SyncButton). */
  syncSuccesses: number;
  /** Lets the parent return keyboard focus to the Settings gear when Settings closes. */
  settingsButtonRef: RefObject<HTMLButtonElement | null>;
}

/** What assistive technology hears per kind. Static on purpose: relative-time text would re-announce on every tick. */
const ANNOUNCEMENTS: Record<FooterKind, string> = {
  ok: 'Synced',
  syncing: 'Syncing…',
  checking: 'Checking token…',
  'not-set-up': 'Not synced yet',
  'sync-error': 'Sync error',
  'token-error': 'Token error',
};

/**
 * Footer, docs/features.md, The footer.
 *
 * The sync button is always the first button of the same group, so keyboard focus stays on it
 * across ok, syncing and error states. Announcements live in two persistent hidden regions outside the
 * buttons, because button children are presentational for screen readers. The regions carry a
 * static message per kind, so they change only when the kind does; failures use role="alert".
 */
export function Footer({
  status,
  onSync,
  onOpenSettings,
  syncSuccesses,
  settingsButtonRef,
}: FooterProps) {
  const { kind, tooltip } = status;
  const tokenError = kind === 'token-error';
  const opensSettings = kind === 'not-set-up' || kind === 'checking';

  // The kind to announce. The 30 s auto-retry cycles sync-error, syncing, sync-error; while that
  // cycle runs, keep announcing sync-error so neither region changes (a changed alert re-fires).
  // Kept as state updated during render (React's "storing information from previous renders").
  const [announced, setAnnounced] = useState<FooterKind>(kind);
  const nextAnnounced = kind === 'syncing' && announced === 'sync-error' ? announced : kind;
  if (nextAnnounced !== announced) setAnnounced(nextAnnounced);
  const isAlert = announced === 'sync-error' || announced === 'token-error';

  return (
    <footer className={tokenError ? 'footer footer--token-error' : 'footer'}>
      <div className="footer__group">
        <SyncButton
          status={status}
          successes={syncSuccesses}
          onClick={opensSettings ? onOpenSettings : onSync}
          {...(tokenError ? { iconLabel: 'Retry sync' } : {})}
        />
        {tokenError ? (
          <button type="button" className="footer__link" title={tooltip} onClick={onOpenSettings}>
            {status.text}
          </button>
        ) : null}
      </div>
      <button
        ref={settingsButtonRef}
        type="button"
        className="footer__settings"
        aria-label="Settings"
        title="Settings"
        onClick={onOpenSettings}
      >
        <GearIcon />
      </button>
      <output className="visually-hidden">{isAlert ? '' : ANNOUNCEMENTS[announced]}</output>
      <span className="visually-hidden" role="alert">
        {isAlert ? ANNOUNCEMENTS[announced] : ''}
      </span>
    </footer>
  );
}
