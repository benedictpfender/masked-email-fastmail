import type { MaskedEmail } from '../../core/types';
import { formatDate, relativeLong, relativeShort } from '../../core/relativeTime';
import { tileLetter } from '../../core/site';
import { ChevronDownIcon, MailIcon } from '../icons';
import './AliasRow.css';

interface AliasRowProps {
  alias: MaskedEmail;
  now: Date;
}

/** Collapsed alias row, handoff §5.1. Static in milestone 1: no handlers yet. */
export function AliasRow({ alias, now }: AliasRowProps) {
  const enabled = alias.state === 'enabled';
  const lastMail = alias.lastMessageAt === null ? null : new Date(alias.lastMessageAt);
  const mailTitle =
    lastMail === null
      ? 'No mail yet'
      : `Last mail ${relativeLong(lastMail, now)} · ${formatDate(lastMail)}`;

  return (
    <li className="alias-row" data-state={alias.state}>
      <button type="button" className="alias-row__copy" aria-label={`Copy ${alias.email}`} />
      <span className="alias-row__tile" aria-hidden="true">
        {tileLetter(alias.forDomain)}
      </span>
      <span className="alias-row__text">
        <span className="alias-row__address mono" title={alias.email}>
          {alias.email}
        </span>
        <span className="alias-row__meta">
          <span className="alias-row__note" title={alias.description || undefined}>
            {alias.description}
          </span>
          <span className="alias-row__age" title={mailTitle}>
            <MailIcon size={12} />
            {relativeShort(lastMail, now)}
          </span>
        </span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label={enabled ? 'Disable alias' : 'Enable alias'}
        title={enabled ? 'Active · click to disable' : 'Disabled · click to enable'}
        className="alias-row__switch"
      >
        <span className="switch__track">
          <span className="switch__knob" />
        </span>
      </button>
      <button
        type="button"
        className="alias-row__chevron"
        aria-expanded={false}
        aria-label="Show details"
      >
        <ChevronDownIcon />
      </button>
    </li>
  );
}
