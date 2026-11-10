import { useState, type RefObject } from 'react';
import type { FooterKind, FooterStatus } from '../../core/connection/presentation';
import { GearIcon, SyncIcon } from '../icons';
import './Footer.css';

interface FooterProps {
  status: FooterStatus;
  onSync: () => void;
  onOpenSettings: () => void;
  justSynced: boolean;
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
 * Footer, handoff §5.5.
 *
 * The sync button is always the first button of the same group, so keyboard focus stays on it
 * across ok, syncing and error states. It uses aria-disabled while syncing (not `disabled`,
 * which would drop focus). Announcements live in two persistent hidden regions outside the
 * buttons, because button children are presentational for screen readers. The regions carry a
 * static message per kind, so they change only when the kind does; failures use role="alert".
 */
export function Footer({
  status,
  onSync,
  onOpenSettings,
  justSynced,
  settingsButtonRef,
}: FooterProps) {
  const { kind, tooltip } = status;
  const tokenError = kind === 'token-error';
  const syncing = kind === 'syncing';
  const synced = kind === 'ok' && justSynced;
  const text = synced ? 'Synced just now' : status.text;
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
        <button
          type="button"
          className={`footer__sync footer__sync--${kind}${synced ? ' footer__sync--just-synced' : ''}`}
          title={tooltip}
          aria-label={tokenError ? 'Retry sync' : undefined}
          aria-disabled={syncing ? 'true' : undefined}
          onClick={syncing ? undefined : opensSettings ? onOpenSettings : onSync}
        >
          <SyncIcon size={14} className={syncing ? 'footer__spin' : undefined} />
          {tokenError ? null : <span>{text}</span>}
        </button>
        {tokenError ? (
          <button type="button" className="footer__link" title={tooltip} onClick={onOpenSettings}>
            {text}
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
