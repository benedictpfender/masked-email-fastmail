import { memo, useEffect, useId, useRef, type ReactNode } from 'react';
import type { MaskedEmail } from '../../core/types';
import { highlight } from '../../core/list/search';
import { formatDateTime, relativeLong, relativeShort } from '../../core/relativeTime';
import { siteHost, tileLetterFromKey } from '../../core/site';
import { tileColour } from '../../core/tile';
import type { RowState } from '../../core/changes/display';
import { CONFIRM_TEXT } from '../../core/changes/wording';
import {
  BlockIcon,
  ChevronDownIcon,
  DeletedIcon,
  GlobeIcon,
  MailIcon,
  NoteIcon,
  UndoIcon,
} from '../icons';
import { FailureStrip } from './FailureStrip';
import { RowNote } from './RowNote';
import { SiteTile } from './SiteTile';
import { UndoBar } from './UndoBar';
import './AliasRow.css';

export type { RowState } from '../../core/changes/display';

/**
 * Everything a row can do. One stable object (not a closure per render) so `memo` can skip rows
 * that did not change; the handlers take the row's own id or alias.
 */
export interface RowActions {
  onSwitch: (alias: MaskedEmail) => void;
  onDelete: (alias: MaskedEmail) => void;
  onDeleteAnyway: (alias: MaskedEmail) => void;
  onCancelDelete: () => void;
  onUndo: (id: string) => void;
  onUndoExpired: (id: string) => void;
  onRestore: (alias: MaskedEmail) => void;
  onSaveNote: (alias: MaskedEmail, text: string) => void;
  onRetry: (id: string) => void;
  onDismissFailure: (id: string) => void;
  /** The row was used (chevron, copy target, note), which replaces or dismisses its strip (R113). */
  onUse: (id: string) => void;
  /** A leaving row finished fading and goes away (R125). */
  onFadeEnd: (id: string) => void;
}

// A type, not an interface, so `sameProps` can read it as a plain record.
type AliasRowProps = {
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
  /** The row no longer matches the view and fades out (R125). */
  leaving: boolean;
  row: RowState;
  actions: RowActions;
  /** The alias's site key (null for no site), computed once by the list. */
  siteKey: string | null;
  /** The saved icon of the alias's site (R141), or null; never set for a row with no site (R142). */
  icon: string | null;
};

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

function DetailLine({
  icon,
  warn = false,
  children,
}: {
  icon: ReactNode;
  /** The yellow highlight of a delete that asks first (handoff §5.1). */
  warn?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={warn ? 'alias-row__line alias-row__line--warn' : 'alias-row__line'}>
      <span className="alias-row__line-icon">{icon}</span>
      {children}
    </div>
  );
}

function sameRow(a: RowState, b: RowState): boolean {
  return (
    a.undo === b.undo &&
    a.confirming === b.confirming &&
    a.failure === b.failure &&
    a.outlined === b.outlined &&
    a.showSeq === b.showSeq
  );
}

/** `row` is a fresh object on every list render, so it is compared field by field (O40). */
function sameProps(prev: AliasRowProps, next: AliasRowProps): boolean {
  const before: Readonly<Record<string, unknown>> = prev;
  const after: Readonly<Record<string, unknown>> = next;
  return Object.keys(after).every((key) =>
    key === 'row' ? sameRow(prev.row, next.row) : Object.is(before[key], after[key]),
  );
}

/**
 * Alias row, handoff §5.1: the collapsed card (tile, address, switch, copy), the expanded details
 * (note editor, delete or restore footer, confirm for an alias with recent mail), the Undo bar that
 * replaces the card after a delete, and the failure strip. It holds no state about the change
 * itself: `row` and `actions` come from the popup's rows hook, and it only restores focus (R109).
 */
export const AliasRow = memo(function AliasRow({
  alias,
  now,
  query,
  expanded,
  onToggleExpand,
  onCopy,
  feedback,
  justCreated,
  leaving,
  row,
  actions,
  siteKey: key,
  icon,
}: AliasRowProps) {
  const detailsId = useId();
  // Where focus goes once the action just taken has changed the row (R109): the control it was on
  // is gone by then. Set in the handler, used after the next render, then forgotten.
  const copyRef = useRef<HTMLButtonElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const focusAfter = useRef<'undo' | 'copy' | 'delete' | null>(null);
  const previousUndo = useRef(row.undo);
  useEffect(() => {
    const target = focusAfter.current;
    focusAfter.current = null;
    if (target === 'undo') undoRef.current?.focus();
    else if (target === 'copy') copyRef.current?.focus();
    else if (target === 'delete') deleteRef.current?.focus();
    // The bar went while the row stays (a delete that failed, R107): focus fell to the body when
    // the Undo button unmounted, so give it back to the copy target (R127). Focus elsewhere stays.
    const barWent = previousUndo.current && !row.undo;
    previousUndo.current = row.undo;
    const active = document.activeElement;
    if (barWent && target === null && (active === null || active === document.body)) {
      copyRef.current?.focus();
    }
  });
  // Show may render the row for the first time in the same update, so this runs on mount too. The
  // row is scrolled in instantly, never smoothly, and focus goes to the next action (R124).
  const rowRef = useRef<HTMLLIElement>(null);
  const { outlined, showSeq } = row;
  useEffect(() => {
    const element = rowRef.current;
    if (!outlined || element === null) return;
    element.scrollIntoView({ block: 'nearest' });
    const target = element.querySelector<HTMLElement>('.failure-strip__retry') ?? copyRef.current;
    target?.focus();
  }, [outlined, showSeq]);
  const copy = () => {
    onCopy(alias);
    actions.onUse(alias.id);
  };
  const toggleExpand = () => {
    onToggleExpand(alias.id);
    actions.onUse(alias.id);
  };
  const enabled = alias.state === 'enabled';
  const deleted = alias.state === 'deleted';
  const muted = alias.state === 'disabled' || deleted;
  const host = siteHost(alias.forDomain);
  const colour = muted ? null : tileColour(key);

  const lastMail = alias.lastMessageAt === null ? null : new Date(alias.lastMessageAt);
  const created = new Date(alias.createdAt);
  const mailTitle =
    lastMail === null
      ? 'No mail yet'
      : `Last mail ${lowerFirst(relativeLong(lastMail, now))} · ${formatDateTime(lastMail)}`;

  const copyTitle = alias.description === '' ? alias.email : `${alias.email}\n${alias.description}`;
  const feedbackText =
    feedback === 'copied' ? '✓ Copied' : feedback === 'copy-failed' ? 'Couldn’t copy' : '';

  if (row.undo) {
    return (
      <li className="alias-row" data-alias-id={alias.id} data-state={alias.state} data-undo="true">
        <UndoBar
          address={alias.email}
          buttonRef={undoRef}
          onUndo={() => {
            focusAfter.current = 'copy';
            actions.onUndo(alias.id);
          }}
          onExpired={() => {
            actions.onUndoExpired(alias.id);
          }}
        />
      </li>
    );
  }

  return (
    <li
      ref={rowRef}
      className="alias-row"
      data-alias-id={alias.id}
      data-state={alias.state}
      data-expanded={expanded}
      data-just-created={justCreated}
      data-failed={row.failure !== null}
      data-leaving={leaving}
      data-outlined={outlined}
      onAnimationEnd={(event) => {
        // Only the row's own fade ends it: a child's animation bubbles up to here.
        if (event.target === event.currentTarget && event.animationName === 'row-fade') {
          actions.onFadeEnd(alias.id);
        }
      }}
    >
      <div className="alias-row__head">
        <button
          ref={copyRef}
          type="button"
          className="alias-row__copy"
          aria-label={`Copy ${alias.email}`}
          title={copyTitle}
          onClick={copy}
        />
        <SiteTile
          size="row"
          letter={tileLetterFromKey(key)}
          colour={colour}
          icon={icon}
          muted={muted}
        />
        <span className="alias-row__text">
          <span className="alias-row__address truncate mono">{alias.email}</span>
          <span className="alias-row__meta">
            {feedback === null ? (
              <span className="alias-row__note truncate">
                <Highlighted text={alias.description} query={query} />
              </span>
            ) : (
              <span className="alias-row__note truncate" data-feedback={feedback}>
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
            onClick={() => {
              actions.onSwitch(alias);
            }}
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
      {row.failure !== null && (
        <FailureStrip
          text={row.failure}
          onRetry={() => {
            actions.onRetry(alias.id);
          }}
          onDismiss={() => {
            actions.onDismissFailure(alias.id);
          }}
        />
      )}
      <div id={detailsId} className="alias-row__details" hidden={!expanded}>
        <div className="alias-row__lines">
          {deleted ? (
            <DetailLine icon={<NoteIcon size={14} />}>
              {alias.description === '' ? (
                <span className="alias-row__empty">No note</span>
              ) : (
                <span className="alias-row__line-text">
                  <Highlighted text={alias.description} query={query} />
                </span>
              )}
            </DetailLine>
          ) : (
            <RowNote
              value={alias.description}
              onStart={() => {
                actions.onUse(alias.id);
              }}
              onSave={(text) => {
                actions.onSaveNote(alias, text);
              }}
            >
              <Highlighted text={alias.description} query={query} />
            </RowNote>
          )}
          <DetailLine icon={<GlobeIcon size={14} />}>
            {host === null ? (
              <span className="alias-row__empty">No site</span>
            ) : (
              <span className="alias-row__line-text mono">{host}</span>
            )}
          </DetailLine>
          <DetailLine icon={<MailIcon size={14} />} warn={row.confirming}>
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
        </div>
        <div className="alias-row__footer">
          {row.confirming && !deleted ? (
            <>
              <span className="visually-hidden" role="alert">
                {CONFIRM_TEXT}
              </span>
              <button
                type="button"
                className="alias-row__action quiet-button alias-row__action--cancel"
                onClick={() => {
                  focusAfter.current = 'delete';
                  actions.onCancelDelete();
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="alias-row__action quiet-button alias-row__action--danger"
                onClick={() => {
                  focusAfter.current = 'undo';
                  actions.onDeleteAnyway(alias);
                }}
              >
                <DeletedIcon size={14} />
                Delete anyway
              </button>
            </>
          ) : (
            <>
              <span className="alias-row__created" title={formatDateTime(created)}>
                Created {lowerFirst(relativeLong(created, now))}
              </span>
              {deleted ? (
                <button
                  type="button"
                  className="alias-row__action quiet-button alias-row__action--restore"
                  onClick={() => {
                    focusAfter.current = 'copy';
                    actions.onRestore(alias);
                  }}
                >
                  <UndoIcon size={14} />
                  Restore
                </button>
              ) : (
                <button
                  ref={deleteRef}
                  type="button"
                  className="alias-row__action quiet-button alias-row__action--danger"
                  aria-label="Delete alias"
                  title="Delete alias (you can undo)"
                  onClick={() => {
                    focusAfter.current = 'undo';
                    actions.onDelete(alias);
                  }}
                >
                  <DeletedIcon size={14} />
                  Delete
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </li>
  );
}, sameProps);
