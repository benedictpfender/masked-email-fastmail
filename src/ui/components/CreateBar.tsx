import { useId, type ReactNode } from 'react';
import type { CreateOptions, CreateViewState } from '../../core/create/options';
import { MAX_NOTE, MAX_PREFIX } from '../../core/create/limits';
import {
  ADDRESS_SUFFIX,
  COPIED,
  CREATE_FAILED,
  CREATE_VERB,
  CREATED,
  CREATING,
  CREATING_ANNOUNCE,
  DOMAIN_PLACEHOLDER,
  LABEL_CLEAR_DOMAIN,
  LABEL_DOMAIN_FIELD,
  LABEL_EDIT_DOMAIN,
  LABEL_EDIT_NOTE,
  LABEL_EDIT_PREFIX,
  LABEL_NOTE_FIELD,
  LABEL_OPTIONS,
  LABEL_PREFIX_FIELD,
  lineButtonName,
  NEW_ALIAS,
  NOTE_PLACEHOLDER,
  PREFIX_EMPTY,
  TRIMMED,
} from '../../core/create/wording';
import {
  CheckIcon,
  ChevronDownIcon,
  LinkIcon,
  MailIcon,
  NoteIcon,
  PlusIcon,
  SpinnerIcon,
  WarningIcon,
} from '../icons';
import { EditableLine } from './EditableLine';
import './CreateBar.css';

export type CreatePhase = 'idle' | 'creating' | 'copied' | 'created';
export type CreateField = 'prefix' | 'note' | 'domain';

interface CreateBarProps {
  options: CreateOptions;
  view: CreateViewState;
  /** The display domain after `.xxxxx@` (O2). */
  addressDomain: string;
  open: boolean;
  onToggleOpen: () => void;
  editing: CreateField | null;
  onEditing: (next: CreateField | null) => void;
  phase: CreatePhase;
  /** Non-null while the red footer shows; a new `seq` restarts its fade. */
  error: { seq: number } | null;
  onErrorEnd: () => void;
  /** Shows the grey "Trimmed to the site’s domain" line. */
  trimmed: boolean;
  /** The domain problem shows only after a commit or a press of Create (the prototype's flag). */
  domainFlagged: boolean;
  onTypePrefix: (value: string) => void;
  onTypeNote: (value: string) => void;
  onTypeDomain: (value: string) => void;
  onCommitDomain: () => void;
  onClearDomain: () => void;
  onCreate: () => void;
}

function MainLabel({
  phase,
  label,
}: {
  phase: CreatePhase;
  label: CreateViewState['label'];
}): ReactNode {
  if (phase === 'creating') {
    return (
      <>
        <SpinnerIcon className="create__icon create__spin" />
        <span className="create__label">{CREATING}</span>
      </>
    );
  }
  if (phase === 'copied' || phase === 'created') {
    return (
      <>
        <CheckIcon className="create__icon" />
        <span className="create__label">{phase === 'copied' ? COPIED : CREATED}</span>
      </>
    );
  }
  if (label.kind === 'address') {
    return (
      <span className="create__label">
        {CREATE_VERB} <span className="mono create__address">{label.prefix}</span>
        <span className="mono create__address create__address--suffix">
          {ADDRESS_SUFFIX}
          {label.domain}
        </span>
      </span>
    );
  }
  return (
    <>
      <PlusIcon className="create__icon" />
      <span className="create__label">{NEW_ALIAS}</span>
    </>
  );
}

/**
 * The Create split button, its options panel and the failure footer (handoff §5.2, R72–R78, R83–R87).
 * Fully controlled: the parent owns every value and decides what each press does.
 */
export function CreateBar({
  options,
  view,
  addressDomain,
  open,
  onToggleOpen,
  editing,
  onEditing,
  phase,
  error,
  onErrorEnd,
  trimmed,
  domainFlagged,
  onTypePrefix,
  onTypeNote,
  onTypeDomain,
  onCommitDomain,
  onClearDomain,
  onCreate,
}: CreateBarProps) {
  const reasonId = useId();
  const panelId = useId();

  // Editing is blocked while a create runs (R84, O27).
  const creating = phase === 'creating';
  const off = view.disabledReason !== null;
  const panelShown = open && !view.chevronDisabled;
  // The failure footer waits for the next attempt to end, as the prototype does.
  const failureShown = error !== null && phase !== 'creating';
  const attached = panelShown || failureShown;
  const describedBy = off ? reasonId : undefined;

  const domainShown = domainFlagged ? view.domainProblem : null;
  const prefixText = options.prefix;
  const hasDomain = options.domain !== '';
  // The text of each line button, built once: it is both what is shown and (verbatim) part of the button's name.
  const prefixSuffix = `${ADDRESS_SUFFIX}${addressDomain}`;
  const prefixVisible = prefixText === '' ? PREFIX_EMPTY : `${prefixText}${prefixSuffix}`;
  const noteVisible = options.note === '' ? NOTE_PLACEHOLDER : options.note;
  const domainVisible = hasDomain ? options.domain : DOMAIN_PLACEHOLDER;

  const rootClass = [
    'create',
    attached ? 'create--attached' : '',
    panelShown && failureShown ? 'create--failing' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={rootClass}>
      <div className="create__bar">
        <button
          type="button"
          className={`create__button create__main${phase === 'idle' ? '' : ' create__button--inert'}${phase === 'creating' ? ' create__button--busy' : ''}`}
          aria-disabled={off}
          aria-describedby={describedBy}
          title={view.disabledReason ?? undefined}
          onClick={() => {
            // The parent decides what a press means; a flagged domain problem still needs the press.
            if (phase === 'idle') onCreate();
          }}
        >
          <MainLabel phase={phase} label={view.label} />
        </button>
        <button
          type="button"
          className={`create__button create__chevron${phase === 'creating' ? ' create__button--inert' : ''}`}
          aria-label={LABEL_OPTIONS}
          aria-expanded={panelShown}
          aria-controls={panelShown ? panelId : undefined}
          aria-disabled={view.chevronDisabled}
          aria-describedby={view.chevronDisabled ? reasonId : undefined}
          title={view.chevronDisabled ? (view.disabledReason ?? undefined) : undefined}
          onClick={() => {
            if (!view.chevronDisabled && phase !== 'creating') onToggleOpen();
          }}
        >
          <ChevronDownIcon
            className={`create__chevron-icon${panelShown ? ' create__chevron-icon--open' : ''}`}
          />
        </button>
      </div>
      {off ? (
        <span id={reasonId} className="visually-hidden">
          {view.disabledReason}
        </span>
      ) : null}
      <output className="visually-hidden">{phase === 'creating' ? CREATING_ANNOUNCE : ''}</output>

      {panelShown ? (
        <div id={panelId} className="create__panel">
          <div className="create__group">
            <EditableLine
              icon={<MailIcon size={14} />}
              editing={editing === 'prefix'}
              onStartEditing={() => {
                onEditing('prefix');
              }}
              onStopEditing={() => {
                onEditing(null);
              }}
              textLabel={lineButtonName(LABEL_EDIT_PREFIX, prefixVisible)}
              text={
                prefixText === '' ? (
                  <span className="create-line__label create-line__label--faint">
                    {PREFIX_EMPTY}
                  </span>
                ) : (
                  <>
                    <span
                      className={`mono create-line__label${view.prefixProblem ? ' create-line__label--problem' : ''}`}
                    >
                      {prefixText}
                    </span>
                    <span className="mono create-line__suffix">{prefixSuffix}</span>
                  </>
                )
              }
              fieldLabel={LABEL_PREFIX_FIELD}
              value={prefixText}
              onChange={onTypePrefix}
              placeholder={PREFIX_EMPTY}
              maxLength={MAX_PREFIX}
              mono
              {...(prefixText === '' ? {} : { widthCh: prefixText.length + 0.5 })}
              after={
                prefixText === '' ? null : (
                  <span className="create-line__suffix">{prefixSuffix}</span>
                )
              }
              problem={view.prefixProblem !== null}
              disabled={creating}
            />
            {view.prefixProblem ? (
              <span className="create-line__message create-line__message--problem">
                {view.prefixProblem}
              </span>
            ) : null}
          </div>

          <EditableLine
            icon={<NoteIcon size={14} />}
            editing={editing === 'note'}
            onStartEditing={() => {
              onEditing('note');
            }}
            onStopEditing={() => {
              onEditing(null);
            }}
            textLabel={lineButtonName(LABEL_EDIT_NOTE, noteVisible)}
            text={
              <span
                className={`create-line__label${options.note === '' ? ' create-line__label--faint' : ''}`}
              >
                {noteVisible}
              </span>
            }
            fieldLabel={LABEL_NOTE_FIELD}
            value={options.note}
            onChange={onTypeNote}
            placeholder={NOTE_PLACEHOLDER}
            maxLength={MAX_NOTE}
            spellCheck
            disabled={creating}
          />

          <div className="create__group">
            <EditableLine
              icon={<LinkIcon size={14} />}
              editing={editing === 'domain'}
              onStartEditing={() => {
                onEditing('domain');
              }}
              onStopEditing={() => {
                onEditing(null);
              }}
              onCommit={onCommitDomain}
              textLabel={lineButtonName(LABEL_EDIT_DOMAIN, domainVisible)}
              text={
                <span
                  className={`mono create-line__label${
                    hasDomain
                      ? domainShown
                        ? ' create-line__label--problem'
                        : ''
                      : ' create-line__label--faint'
                  }`}
                >
                  {domainVisible}
                </span>
              }
              fieldLabel={LABEL_DOMAIN_FIELD}
              value={options.domain}
              onChange={onTypeDomain}
              placeholder={DOMAIN_PLACEHOLDER}
              mono
              problem={domainShown !== null}
              disabled={creating}
              {...(hasDomain
                ? { clear: { label: LABEL_CLEAR_DOMAIN, onClear: onClearDomain } }
                : {})}
            />
            {domainShown ? (
              <span className="create-line__message create-line__message--problem">
                {domainShown}
              </span>
            ) : trimmed ? (
              <span className="create-line__message">{TRIMMED}</span>
            ) : null}
          </div>
        </div>
      ) : null}

      {failureShown ? (
        <div
          key={error.seq}
          className="create__failure"
          role="alert"
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget) onErrorEnd();
          }}
        >
          <WarningIcon size={15} />
          <span className="create__failure-text">{CREATE_FAILED}</span>
        </div>
      ) : null}
    </div>
  );
}
