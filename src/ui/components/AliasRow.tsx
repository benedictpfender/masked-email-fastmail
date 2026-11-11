import { memo, useId, type CSSProperties, type ReactNode } from 'react';
import type { MaskedEmail } from '../../core/types';
import { highlight } from '../../core/list/search';
import { formatDateTime, relativeLong, relativeShort } from '../../core/relativeTime';
import { siteHost, siteKey, tileLetterFromKey } from '../../core/site';
import { tileColour } from '../../core/tile';
import { BlockIcon, ChevronDownIcon, GlobeIcon, MailIcon, NoteIcon } from '../icons';
import './AliasRow.css';

interface AliasRowProps {
  alias: MaskedEmail;
  now: Date;
  /** Normalised search query; highlights matches in the note (R25). */
  query: string;
  expanded: boolean;
  /** Stable handlers that take the row's own id or alias, so memo can skip unchanged rows. */
  onToggleExpand: (id: string) => void;
  /** The result is ignored; the handler may be async. */
  onCopy: (alias: MaskedEmail) => unknown;
  feedback: 'copied' | 'copy-failed' | null;
  justCreated: boolean;
}

/** A style object that may carry the tile's custom property, without a type assertion. */
type TileStyle = CSSProperties & { '--tile-bg'?: string };

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function Highlighted({ text, query }: { text: string; query: string }) {
  let offset = 0;
  return highlight(text, query).map((segment) => {
    const key = offset; // segments are consecutive, so the start offset is unique
    offset += segment.text.length;
    return segment.match ? <mark key={key}>{segment.text}</mark> : segment.text;
  });
}

function DetailLine({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="alias-row__line">
      <span className="alias-row__line-icon">{icon}</span>
      {children}
    </div>
  );
}

/** Alias row, handoff §5.1: collapsed card plus read-only details (step 5 adds editing and delete). */
export const AliasRow = memo(function AliasRow({
  alias,
  now,
  query,
  expanded,
  onToggleExpand,
  onCopy,
  feedback,
  justCreated,
}: AliasRowProps) {
  const detailsId = useId();
  const copy = () => {
    onCopy(alias);
  };
  const toggleExpand = () => {
    onToggleExpand(alias.id);
  };
  const enabled = alias.state === 'enabled';
  const deleted = alias.state === 'deleted';
  const muted = alias.state === 'disabled' || deleted;
  const host = siteHost(alias.forDomain);
  const key = siteKey(alias.forDomain);
  const colour = muted ? null : tileColour(key);
  const tileStyle: TileStyle | undefined = colour === null ? undefined : { '--tile-bg': colour };

  const lastMail = alias.lastMessageAt === null ? null : new Date(alias.lastMessageAt);
  const created = new Date(alias.createdAt);
  const mailTitle =
    lastMail === null
      ? 'No mail yet'
      : `Last mail ${lowerFirst(relativeLong(lastMail, now))} · ${formatDateTime(lastMail)}`;

  const copyTitle = alias.description === '' ? alias.email : `${alias.email}\n${alias.description}`;
  const feedbackText =
    feedback === 'copied' ? '✓ Copied' : feedback === 'copy-failed' ? 'Couldn’t copy' : '';

  return (
    <li
      className="alias-row"
      data-state={alias.state}
      data-expanded={expanded}
      data-just-created={justCreated}
    >
      <div className="alias-row__head">
        <button
          type="button"
          className="alias-row__copy"
          aria-label={`Copy ${alias.email}`}
          title={copyTitle}
          onClick={copy}
        />
        <span
          className="alias-row__tile"
          data-coloured={colour !== null}
          style={tileStyle}
          aria-hidden="true"
        >
          {tileLetterFromKey(key)}
        </span>
        <span className="alias-row__text">
          <span className="alias-row__address mono">{alias.email}</span>
          <span className="alias-row__meta">
            {feedback === null ? (
              <span className="alias-row__note">
                <Highlighted text={alias.description} query={query} />
              </span>
            ) : (
              <span className="alias-row__note" data-feedback={feedback}>
                {feedbackText}
              </span>
            )}
            {/* The copy button above is the keyboard path; this click only widens the pointer target. */}
            {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- the span only forwards pointer clicks; keyboard users use the copy button */}
            <span className="alias-row__age" title={mailTitle} onClick={copy}>
              <MailIcon size={12} />
              {relativeShort(lastMail, now)}
            </span>
          </span>
        </span>
        {deleted ? (
          <span className="alias-row__badge">Deleted</span>
        ) : (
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
        )}
        <button
          type="button"
          className="alias-row__chevron"
          aria-expanded={expanded}
          aria-controls={detailsId}
          aria-label={expanded ? 'Hide details' : 'Show details'}
          onClick={toggleExpand}
        >
          <ChevronDownIcon />
        </button>
      </div>
      <div id={detailsId} className="alias-row__details" hidden={!expanded}>
        <DetailLine icon={<NoteIcon size={14} />}>
          {alias.description === '' ? (
            <span className="alias-row__empty">No note</span>
          ) : (
            <span className="alias-row__line-text">
              <Highlighted text={alias.description} query={query} />
            </span>
          )}
        </DetailLine>
        <DetailLine icon={<GlobeIcon size={14} />}>
          {host === null ? (
            <span className="alias-row__empty">No site</span>
          ) : (
            <span className="alias-row__line-text mono">{host}</span>
          )}
        </DetailLine>
        <DetailLine icon={<MailIcon size={14} />}>
          {lastMail === null ? (
            <span className="alias-row__line-text">No mail yet</span>
          ) : (
            <span className="alias-row__line-text" title={formatDateTime(lastMail)}>
              Last mail {lowerFirst(relativeLong(lastMail, now))}
            </span>
          )}
        </DetailLine>
        {alias.state === 'disabled' && (
          <DetailLine icon={<BlockIcon size={14} />}>
            <span className="alias-row__line-text">Disabled · mail goes to Trash</span>
          </DetailLine>
        )}
        {deleted && (
          <DetailLine icon={<BlockIcon size={14} />}>
            <span className="alias-row__line-text alias-row__line-text--danger">
              Deleted · mail bounces
            </span>
          </DetailLine>
        )}
        <div className="alias-row__created" title={formatDateTime(created)}>
          Created {lowerFirst(relativeLong(created, now))}
        </div>
      </div>
    </li>
  );
});
