import type { FooterStatus } from '../../core/connection/presentation';
import { GearIcon, SyncIcon } from '../icons';
import './Footer.css';

interface FooterProps {
  status: FooterStatus;
  onSync(): void;
  onOpenSettings(): void;
  justSynced: boolean;
}

/**
 * Footer, handoff §5.5.
 *
 * The sync button is always the first button of the same group, so keyboard focus stays on it
 * across ok, syncing and error states. It uses aria-disabled while syncing (not `disabled`,
 * which would drop focus). Announcements live in two persistent hidden regions outside the
 * buttons, because button children are presentational for screen readers.
 */
export function Footer({ status, onSync, onOpenSettings, justSynced }: FooterProps) {
  const { kind, tooltip } = status;
  const tokenError = kind === 'token-error';
  const syncing = kind === 'syncing';
  const synced = kind === 'ok' && justSynced;
  const text = synced ? 'Synced just now' : status.text;
  const opensSettings = kind === 'not-set-up' || kind === 'checking';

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
      <button type="button" className="footer__settings" aria-label="Settings" title="Settings" onClick={onOpenSettings}>
        <GearIcon />
      </button>
      <span className="visually-hidden" role="status">
        {kind === 'sync-error' ? '' : text}
      </span>
      <span className="visually-hidden" role="alert">
        {kind === 'sync-error' ? text : ''}
      </span>
    </footer>
  );
}
