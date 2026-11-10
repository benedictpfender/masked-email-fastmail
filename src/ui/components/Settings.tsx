import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type FocusEvent, type KeyboardEvent, type MouseEvent } from 'react';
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
  const status = settingsStatus(connection);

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
          <TokenRow connection={connection} />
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

function TokenRow({ connection }: { connection: ConnectionState }) {
  const { commands } = usePlatform();
  const status = settingsStatus(connection);
  const [draft, setDraft] = useState('');
  // Synchronous mirror of `draft`. submit() clears it before blur() fires onBlur with a stale closure,
  // so every path reads the ref and a token can only be sent once.
  const draftRef = useRef('');
  const updateDraft = useCallback((value: string) => {
    draftRef.current = value;
    setDraft(value);
  }, []);
  const [revealed, setRevealed] = useState(false);
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const focusWhenOpen = useRef(false);
  const clearRef = useRef<HTMLButtonElement>(null);
  // Set when this page sent a token in this popup session; cleared once the check resolves.
  const submittedHere = useRef(false);

  const checking = connection.status === 'checking';
  const typing = draft !== '' || focused;
  // While checking, the token may still be rejected, so the open (disabled) field shows, not dots.
  const showDots = !tokenFieldOpen(connection) && !checking && !typing;
  const tokenProblem = connection.status === 'invalid-token' || connection.status === 'no-permission';

  // After the user clears a saved token, move focus into the field that replaces the dots.
  useEffect(() => {
    if (!showDots && focusWhenOpen.current) {
      focusWhenOpen.current = false;
      inputRef.current?.focus();
    }
  }, [showDots]);

  // Browsers do not reliably fire blur on a focused input that becomes disabled.
  useEffect(() => {
    if (checking) setFocused(false);
  }, [checking]);

  // The check that follows a submit removes the focused input (it is disabled, then replaced by dots),
  // so put focus where the user continues: the field again if the token was rejected, otherwise the
  // Clear token button. Runs only on a connection change, so the submit's own re-render is ignored,
  // and only for a submit made on this page, so a background change never moves focus.
  useEffect(() => {
    if (!submittedHere.current || connection.status === 'checking') return;
    submittedHere.current = false;
    if (tokenFieldOpen(connection)) inputRef.current?.focus();
    else clearRef.current?.focus();
  }, [connection]);

  // The draft is cleared in the same handler that sends the token, so the popup keeps no copy.
  const submit = useCallback(
    (value: string) => {
      const token = value.trim();
      if (token === '') return;
      submittedHere.current = true;
      updateDraft('');
      setRevealed(false);
      setFocused(false);
      inputRef.current?.blur();
      void commands.saveToken(token);
    },
    [commands, updateDraft],
  );

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    submit(event.clipboardData.getData('text'));
  };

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
    if (draftRef.current.trim().length >= MIN_BLUR_SUBMIT_LENGTH) submit(draftRef.current);
  };

  // Keep focus in the field when a control inside it is pressed, so the blur rule does not fire early.
  const keepFocus = (event: MouseEvent) => event.preventDefault();

  return (
    <div className="settings__row">
      <span className="settings__label" id="settings-token-label">
        Token
      </span>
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
                focusWhenOpen.current = true;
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
              className={`settings__input settings__input--token${status.tone === 'red' ? ' settings__input--error' : ''}`}
              type={revealed ? 'text' : 'password'}
              autoComplete="off"
              spellCheck={false}
              aria-label="API token"
              aria-invalid={status.tone === 'red' ? true : undefined}
              placeholder={tokenProblem ? 'Paste a new token' : 'Paste API token'}
              disabled={checking}
              value={draft}
              onChange={(event) => updateDraft(event.target.value)}
              onPaste={onPaste}
              onKeyDown={onKeyDown}
              onFocus={() => setFocused(true)}
              onBlur={onBlur}
            />
            <span className="settings__field-actions">
              {draft !== '' ? (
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
