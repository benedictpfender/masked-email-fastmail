import type { FooterStatus } from '../../core/connection/presentation';
import { GearIcon, SyncIcon } from '../icons';
import './Footer.css';

interface FooterProps {
  status: FooterStatus;
  onSync(): void;
  onOpenSettings(): void;
  justSynced: boolean;
}

/** Footer, handoff §5.5. */
export function Footer({ status, onSync, onOpenSettings, justSynced }: FooterProps) {
  const { kind, tooltip } = status;
  const synced = kind === 'ok' && justSynced;
  const text = synced ? 'Synced just now' : status.text;

  const gear = (
    <button type="button" className="footer__settings" aria-label="Settings" title="Settings" onClick={onOpenSettings}>
      <GearIcon />
    </button>
  );

  if (kind === 'token-error') {
    return (
      <footer className="footer footer--token-error">
        <div className="footer__group">
          <button
            type="button"
            className="footer__sync footer__sync--icon"
            aria-label="Retry sync"
            title={tooltip}
            onClick={onSync}
          >
            <SyncIcon size={14} />
          </button>
          <button type="button" className="footer__link" title={tooltip} onClick={onOpenSettings}>
            {text}
          </button>
        </div>
        {gear}
      </footer>
    );
  }

  const opensSettings = kind === 'not-set-up' || kind === 'checking';
  const syncing = kind === 'syncing';
  const textRole = kind === 'sync-error' ? 'alert' : 'status';

  return (
    <footer className="footer">
      <button
        type="button"
        className={`footer__sync footer__sync--${kind}${synced ? ' footer__sync--just-synced' : ''}`}
        title={tooltip}
        disabled={syncing}
        onClick={opensSettings ? onOpenSettings : onSync}
      >
        <SyncIcon size={14} className={syncing ? 'footer__spin' : undefined} />
        <span role={textRole}>{text}</span>
      </button>
      {gear}
    </footer>
  );
}
