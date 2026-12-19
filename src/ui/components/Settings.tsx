import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { describeConnection, normaliseAddressDomain } from '../../core/connection/presentation';
import { DEFAULT_ADDRESS_DOMAIN, KEYS, type ConnectionState } from '../../core/connection/state';
import { useStored } from '../hooks/useStored';
import { ArrowLeftIcon, CloseIcon, EyeIcon, EyeOffIcon } from '../icons';
import { usePlatform } from '../platform';
import { SyncButton } from './SyncButton';
import './Settings.css';

interface SettingsProps {
  connection: ConnectionState;
  now: number;
  onBack: () => void;
  /** A sync the user started, as from the list footer. */
  onSync: () => void;
  /** The user's successful syncs, for the green tick (SyncButton). */
  syncSuccesses: number;
}

const SAVED_TOKEN_DOTS = '•'.repeat(12);

/** Settings page, docs/features.md, Settings. The token is never rendered back: saved means a fixed run of dots. */
export function Settings({ connection, now, onBack, onSync, syncSuccesses }: SettingsProps) {
  const { settings: status, settingsSync, tokenFieldOpen } = describeConnection(connection, now);
  // With no token, or while one is checked, a sync does nothing, so the button is inert (O69).
  const canSync = settingsSync.kind !== 'not-set-up' && settingsSync.kind !== 'checking';

  // Entering Settings (gear, token-error link, not-set-up click or the first-run auto-open) puts focus on Back.
  const backRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    backRef.current?.focus();
  }, []);

  // Esc goes back, also from inside a field. A field that uses Esc for itself (cancelling an edit,
  // discarding a typed token) calls preventDefault and stopPropagation, so only a spare Esc arrives here.
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      onBack();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onBack]);

  return (
    <div className="settings">
      <header className="settings__header">
        <button
          ref={backRef}
          type="button"
          className="settings__icon-button icon-button"
          aria-label="Back to aliases"
          onClick={onBack}
        >
          <ArrowLeftIcon />
        </button>
        <h1 className="settings__title">Settings</h1>
      </header>
      <main className="settings__body">
        <div className="settings__card">
          <div className="settings__row">
            <span className="settings__label">Account</span>
            <div className="settings__value">
              {connection.account === null ? (
                <span className="settings__muted">Not verified</span>
              ) : (
                <span className="settings__account truncate" title={connection.account}>
                  {connection.account}
                </span>
              )}
            </div>
          </div>
          <TokenRow connection={connection} open={tokenFieldOpen} />
          <div className="settings__row">
            <span className="settings__label">Status</span>
            <div className="settings__value">
              <span className={`settings__status settings__status--${status.tone}`}>
                <span className="settings__dot" aria-hidden="true" />
                <output title={status.tooltip ?? undefined}>{status.label}</output>
              </span>
              {status.canRetry ? <RetryButton /> : null}
            </div>
          </div>
          <DomainRow />
        </div>

        <h2 className="settings__howto-title">How to set up</h2>
        <ol className="settings__howto">
          <li>
            Open{' '}
            <a
              href="https://app.fastmail.com/settings/security/tokens"
              target="_blank"
              rel="noreferrer"
            >
              Fastmail › Privacy &amp; Security
            </a>
          </li>
          <li>Create an API token with Masked Email access only.</li>
          <li>Copy it, then paste it into Token above.</li>
          <li>
            Optional: to use your own domain, choose it in{' '}
            <a
              href="https://app.fastmail.com/settings/team/settings"
              target="_blank"
              rel="noreferrer"
            >
              Fastmail › Users &amp; Sharing › Team settings
            </a>
            , then enter it as Domain above.
          </li>
        </ol>
      </main>
      <footer className="settings__footer">
        <SyncButton
          status={settingsSync}
          successes={syncSuccesses}
          onClick={canSync ? onSync : undefined}
        />
      </footer>
    </div>
  );
}

function RetryButton() {
  const { commands } = usePlatform();
  return (
    <button type="button" className="settings__retry" onClick={() => void commands.sync()}>
      Retry
    </button>
  );
}

/** Keeps focus in the token field when a control inside it is pressed, so leaving it does not submit early. */
function keepFocus(event: MouseEvent): void {
  event.preventDefault();
}

/**
 * Token row (owner decision O11). With nothing submitted, the field is open: pasting or typing fills it
 * and shows the token as dots. Enter, or leaving the field, accepts and sends it. From then on the row
 * shows fixed dots that can only be cleared, whether the check is running, passed or failed; clearing
 * also clears any error. The token itself is never put back into the page.
 */
function TokenRow({ connection, open }: { connection: ConnectionState; open: boolean }) {
  const { commands } = usePlatform();
  const [draft, setDraft] = useState('');
  // Synchronous mirror of `draft`, so a blur fired during submit() sees it already cleared.
  const draftRef = useRef('');
  // True from a submit until the background records the check; avoids flashing the field in between.
  const [pending, setPending] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const clearRef = useRef<HTMLButtonElement>(null);
  const focusAfterSwap = useRef(false);

  const showDots = !open || pending;
  const rejected = connection.status === 'invalid-token' || connection.status === 'no-permission';

  // Once the background records the check (the field is no longer open), the stored status drives
  // the dots; drop the local flag during render rather than in an effect.
  if (pending && !open) setPending(false);

  // After a submit focus moves to Clear token; after a clear, into the field that replaces the dots.
  useEffect(() => {
    if (!focusAfterSwap.current) return;
    focusAfterSwap.current = false;
    if (showDots) clearRef.current?.focus();
    else inputRef.current?.focus();
  }, [showDots]);

  const updateDraft = (value: string) => {
    draftRef.current = value;
    setDraft(value);
  };

  const submit = () => {
    const token = draftRef.current.trim();
    if (token === '') return;
    updateDraft('');
    setRevealed(false);
    setPending(true);
    focusAfterSwap.current = true;
    void commands.saveToken(token);
  };

  const clear = () => {
    setPending(false);
    focusAfterSwap.current = true;
    void commands.clearToken();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    } else if (event.key === 'Escape' && draftRef.current !== '') {
      // Esc discards a typed token. With nothing typed it bubbles up and leaves Settings.
      event.preventDefault();
      event.stopPropagation();
      updateDraft('');
    }
  };

  const onBlur = (event: FocusEvent<HTMLInputElement>) => {
    // Moving to the show/hide or clear buttons inside the field is not leaving the field.
    if (event.relatedTarget instanceof Node && fieldRef.current?.contains(event.relatedTarget))
      return;
    submit();
  };

  const dotsLabel = rejected
    ? 'Token rejected'
    : connection.status === 'checking' || pending
      ? 'Token being checked'
      : 'Token saved';

  return (
    <div className="settings__row">
      <span className="settings__label">Token</span>
      <div className="settings__value">
        {showDots ? (
          <>
            <span
              className={`settings__dots${rejected ? ' settings__dots--error' : ''}`}
              aria-label={dotsLabel}
            >
              {SAVED_TOKEN_DOTS}
            </span>
            <button
              ref={clearRef}
              type="button"
              className="settings__icon-button icon-button settings__icon-button--small"
              aria-label="Clear token"
              title="Clear token"
              onClick={clear}
            >
              <CloseIcon size={14} />
            </button>
          </>
        ) : (
          <div ref={fieldRef} className="settings__field">
            <input
              ref={inputRef}
              className="settings__input settings__input--token"
              type={revealed ? 'text' : 'password'}
              autoComplete="off"
              spellCheck={false}
              aria-label="API token"
              placeholder="Paste API token"
              value={draft}
              onChange={(event) => updateDraft(event.target.value)}
              onKeyDown={onKeyDown}
              onBlur={onBlur}
            />
            <span className="settings__field-actions">
              {draft !== '' ? (
                <button
                  type="button"
                  className="settings__icon-button icon-button settings__icon-button--small"
                  aria-label="Clear typed token"
                  title="Clear typed token"
                  onMouseDown={keepFocus}
                  onClick={() => {
                    updateDraft('');
                    inputRef.current?.focus();
                  }}
                >
                  <CloseIcon size={14} />
                </button>
              ) : null}
              <button
                type="button"
                className="settings__icon-button icon-button settings__icon-button--small"
                aria-label={revealed ? 'Hide token' : 'Show token'}
                title={revealed ? 'Hide token' : 'Show token'}
                onMouseDown={keepFocus}
                onClick={() => setRevealed((value) => !value)}
              >
                {revealed ? <EyeOffIcon size={14} /> : <EyeIcon size={14} />}
              </button>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function DomainRow() {
  const { storage } = usePlatform();
  const { value: stored } = useStored<string>(KEYS.addressDomain, DEFAULT_ADDRESS_DOMAIN);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const finished = useRef(false);
  const restoreFocus = useRef(false);

  // Focus and select everything once, when the field appears.
  useEffect(() => {
    if (!editing) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);

  useEffect(() => {
    if (!editing && restoreFocus.current) {
      restoreFocus.current = false;
      buttonRef.current?.focus();
    }
  }, [editing]);

  const startEditing = () => {
    finished.current = false;
    setDraft(stored);
    setEditing(true);
  };

  const finish = (save: boolean, refocus: boolean) => {
    if (finished.current) return;
    finished.current = true;
    restoreFocus.current = refocus;
    if (save) {
      const next = normaliseAddressDomain(draft);
      if (next !== null && next !== stored) void storage.set({ addressDomain: next });
    }
    setEditing(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      finish(true, true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      finish(false, true);
    }
  };

  return (
    <div className="settings__row">
      <label className="settings__label" htmlFor={editing ? 'settings-address-domain' : undefined}>
        Domain
      </label>
      <div className="settings__value">
        {editing ? (
          <input
            id="settings-address-domain"
            ref={inputRef}
            className="settings__input settings__input--domain mono"
            type="text"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-label="Domain"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
            onBlur={() => finish(true, false)}
          />
        ) : (
          <button
            ref={buttonRef}
            type="button"
            className="settings__domain mono"
            aria-label="Edit address domain"
            onClick={startEditing}
          >
            {stored}
          </button>
        )}
      </div>
    </div>
  );
}
