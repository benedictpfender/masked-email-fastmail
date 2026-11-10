import { GearIcon, SyncIcon } from '../icons';
import './Footer.css';

interface FooterProps {
  syncText: string;
}

/** Footer, handoff §5.5. Milestone 1 shows the OK state only. */
export function Footer({ syncText }: FooterProps) {
  return (
    <footer className="footer">
      <button type="button" className="footer__sync" title="Refresh from Fastmail">
        <SyncIcon size={14} />
        <span role="status">{syncText}</span>
      </button>
      <button type="button" className="footer__settings" aria-label="Settings" title="Settings">
        <GearIcon />
      </button>
    </footer>
  );
}
