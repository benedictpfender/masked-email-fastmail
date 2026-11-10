import { useCallback, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { normaliseAddressDomain, settingsFooterText, settingsStatus, tokenFieldOpen } from '../../core/connection/presentation';
import { DEFAULT_ADDRESS_DOMAIN, KEYS, type ConnectionState } from '../../core/connection/state';
import { useStored } from '../hooks/useStored';
import { ArrowLeftIcon, CloseIcon, EyeIcon, EyeOffIcon, SyncIcon } from '../icons';
import { usePlatform } from '../platform';
import './Settings.css';

interface SettingsProps {
  connection: ConnectionState;
  now: number;
  onBack(): void;
}

const SAVED_TOKEN_DOTS = '•'.repeat(12);
const MIN_BLUR_SUBMIT_LENGTH = 16;

/** Settings page, handoff §9. The token is never rendered back: saved means a fixed run of dots. */
export function Settings({ connection, now, onBack }: SettingsProps) {
  // A rejected token's error stays until the user changes the token text (owner decision O10).
  const [errorCleared, setErrorCleared] = useState(false);
  useEffect(() => {
    if (connection.status === 'checking') setErrorCleared(false);
  }, [connection.status]);
  const tokenRejected = connection.status === 'invalid-token' || connection.status === 'no-permission';
  const shown: ConnectionState =
    errorCleared && tokenRejected ? { ...connection, status: 'not-set-up', errorDetail: null } : connection;
  const status = settingsStatus(shown);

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
        <button ref={backRef} type="button" className="settings__icon-button" aria-label="Back to aliases" onClick={onBack}>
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
                <span className="settings__account" title={connection.account}>
                  {connection.account}
                </span>
              )}
            </div>
          </div>
          <TokenRow connection={connection} showError={!errorCleared} onEdit={() => setErrorCleared(true)} />
          <div className="settings__row">
            <span className="settings__label">Status</span>
            <div className="settings__value">
              <span className={`settings__status settings__status--${status.tone}`}>
                <span className="settings__dot" aria-hidden="true" />
                <span role="status" title={status.tooltip ?? undefined}>
                  {status.label}
                </span>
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
            <a href="https://app.fastmail.com/settings/security/tokens" target="_blank" rel="noreferrer">
              Fastmail › Privacy &amp; Security
            </a>
          </li>
          <li>Create an API token with Masked Email access only.</li>
          <li>Copy it, then paste it into Token above.</li>
          <li>
            Optional: to use your own domain, choose it in{' '}
            <a href="https://app.fastmail.com/settings/team/settings" target="_blank" rel="noreferrer">
              Fastmail › Users &amp; Sharing › Team settings
            </a>
            , then enter it as Address domain above.
          </li>
        </ol>
      </main>
      <footer className="settings__footer">
        <SyncIcon size={14} />
        <span>{settingsFooterText(connection, now)}</span>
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

interface TokenRowProps {
  connection: ConnectionState;
  /** False once the user has changed the token text since it was rejected. */
  showError: boolean;
  onEdit(): void;
}

/**
 * Token row (owner decision O10): paste or type into the field, which shows the token as dots; Enter or
 * leaving the field sends it. The text stays in the field while it is checked and after a rejection, so
 * the user can correct it; on success it is dropped and the saved state shows fixed dots. The saved
 * token itself is never put back into the page.
 */
function TokenRow({ connection, showError, onEdit }: TokenRowProps) {
  const { commands } = usePlatform();
  const [draft, setDraft] = useState('');
  // Synchronous mirror of `draft` so handlers that run during submit() (blur) read the current value.
  const draftRef = useRef('');
  // The last token sent from this page, so leaving the field does not resend an unchanged token.
  const sentRef = useRef<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const clearRef = useRef<HTMLButtonElement>(null);
  const focusField = useRef(false);
  const focusClear = useRef(false);
  // Set when this page sent a token in this popup session; cleared once the check resolves.
  const submittedHere = useRef(false);

  const checking = connection.status === 'checking';
  const typing = draft !== '' || focused;
  const showDots = !tokenFieldOpen(connection) && !checking && !typing;
  const rejected = connection.status === 'invalid-token' || connection.status === 'no-permission';
  const showRed = rejected && showError;

  const updateDraft = useCallback(
    (value: string) => {
      if (value !== draftRef.current) onEdit();
      draftRef.current = value;
      setDraft(value);
    },
    [onEdit],
  );

  // Browsers do not reliably fire blur on a focused input that becomes disabled.
  useEffect(() => {
    if (checking) setFocused(false);
  }, [checking]);

  // When a check sent from this page resolves: on success drop the typed token (the saved token is
  // never kept in the popup) and focus Clear token; on rejection keep the text and focus the field.
  useEffect(() => {
    if (!submittedHere.current || connection.status === 'checking') return;
    submittedHere.current = false;
    if (tokenFieldOpen(connection)) {
      inputRef.current?.focus();
    } else {
      draftRef.current = '';
      setDraft('');
      sentRef.current = null;
      setRevealed(false);
      focusClear.current = true;
    }
  }, [connection]);

  // Focus moves wait for the element to exist: the field after Clear token, Clear token after a save.
  useEffect(() => {
    if (showDots && focusClear.current) {
      focusClear.current = false;
      clearRef.current?.focus();
    } else if (!showDots && focusField.current) {
      focusField.current = false;
      inputRef.current?.focus();
    }
  }, [showDots]);

  const submit = useCallback(
    (value: string) => {
      const token = value.trim();
      if (token === '' || checking) return;
      submittedHere.current = true;
      sentRef.current = token;
      setFocused(false);
      inputRef.current?.blur();
      void commands.saveToken(token);
    },
    [commands, checking],
  );

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      submit(draftRef.current);
    } else if (event.key === 'Escape' && draftRef.current !== '') {
      // Esc discards a typed token. With nothing typed it bubbles up and leaves Settings.
      event.preventDefault();
      event.stopPropagation();
      updateDraft('');
    }
  };

  const onBlur = (event: FocusEvent<HTMLInputElement>) => {
    // Moving to the show/hide or clear buttons inside the field is not leaving the field.
    if (event.relatedTarget instanceof Node && fieldRef.current?.contains(event.relatedTarget)) return;
    setFocused(false);
    const token = draftRef.current.trim();
    if (token.length >= MIN_BLUR_SUBMIT_LENGTH && token !== sentRef.current) submit(token);
  };

  // Keep focus in the field when a control inside it is pressed, so the blur rule does not fire early.
  const keepFocus = (event: MouseEvent) => event.preventDefault();

  return (
    <div className="settings__row">
      <span className="settings__label">Token</span>
      <div className="settings__value">
        {showDots ? (
          <>
            <span className="settings__dots" aria-label="Token saved">
              {SAVED_TOKEN_DOTS}
            </span>
            <button
              ref={clearRef}
              type="button"
              className="settings__icon-button settings__icon-button--small"
              aria-label="Clear token"
              title="Clear token"
              onClick={() => {
                focusField.current = true;
                void commands.clearToken();
              }}
            >
              <CloseIcon size={14} />
            </button>
          </>
        ) : (
          <div ref={fieldRef} className="settings__field">
            <input
              ref={inputRef}
              className={`settings__input settings__input--token${showRed ? ' settings__input--error' : ''}`}
              type={revealed ? 'text' : 'password'}
              autoComplete="off"
              spellCheck={false}
              aria-label="API token"
              aria-invalid={showRed ? true : undefined}
              placeholder={rejected ? 'Paste a new token' : 'Paste API token'}
              disabled={checking}
              value={draft}
              onChange={(event) => updateDraft(event.target.value)}
              onKeyDown={onKeyDown}
              onFocus={() => setFocused(true)}
              onBlur={onBlur}
            />
            <span className="settings__field-actions">
              {draft !== '' && !checking ? (
                <button
                  type="button"
                  className="settings__icon-button settings__icon-button--small"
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
                className="settings__icon-button settings__icon-button--small"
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
    if (editing) inputRef.current?.select();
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
        Address domain
      </label>
      <div className="settings__value">
        {editing ? (
          <input
            id="settings-address-domain"
            ref={inputRef}
            className="settings__input settings__input--domain mono"
            type="text"
            autoFocus
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-label="Address domain"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
            onBlur={() => finish(true, false)}
          />
        ) : (
          <button ref={buttonRef} type="button" className="settings__domain mono" aria-label="Edit address domain" onClick={startEditing}>
            {stored}
          </button>
        )}
      </div>
    </div>
  );
}
