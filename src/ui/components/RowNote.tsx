import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { MAX_NOTE } from '../../core/create/limits';
import {
  LABEL_EDIT_NOTE,
  LABEL_NOTE_FIELD,
  lineButtonName,
  NOTE_PLACEHOLDER,
} from '../../core/create/wording';
import { NoteIcon } from '../icons';
import './RowNote.css';

/** The counter appears from this many characters (docs/features.md, Row actions). */
const COUNTER_FROM = 180;
const LIMIT_HINT = `Notes can be up to ${MAX_NOTE} characters`;

interface RowNoteProps {
  /** The alias's note as stored and shown ("" for none). */
  value: string;
  /** How a non-empty note is drawn in text mode, for example with search matches marked. */
  children?: ReactNode;
  /** The edit began: using the row replaces or dismisses its failure strip (R113). */
  onStart: () => void;
  /** A changed, trimmed note. Never called for an unchanged one. */
  onSave: (text: string) => void;
}

/**
 * The note of an expanded row (docs/features.md, Row actions, R111): a dashed-underline button that becomes a 30 px
 * field. Not `EditableLine`, which cannot tell Esc (cancel) from Enter (save) and is the Create
 * panel's 34 px box. Enter and blur save, Esc cancels; Enter and Esc return focus to the button.
 */
export function RowNote({ value, children, onStart, onSave }: RowNoteProps) {
  // null is text mode; a string is the field's content.
  const [draft, setDraft] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Enter or Esc ends the field and blur may follow as the input unmounts; the first ending wins.
  const finished = useRef(false);
  const restoreFocus = useRef(false);
  const counterId = useId();
  const editing = draft !== null;

  // The field appears focused with everything selected.
  useEffect(() => {
    if (!editing) return;
    finished.current = false;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);

  // After Enter or Esc, focus goes back to the button (not after blur: the user moved on).
  useEffect(() => {
    if (!editing && restoreFocus.current) {
      restoreFocus.current = false;
      buttonRef.current?.focus();
    }
  }, [editing]);

  const finish = (save: boolean, refocus: boolean) => {
    if (finished.current || draft === null) return;
    finished.current = true;
    restoreFocus.current = refocus;
    const text = draft.trim();
    if (save && text !== value.trim()) onSave(text);
    setDraft(null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    // Enter or Esc that confirms or cancels an IME composition belongs to the IME, not to the field.
    if (event.nativeEvent.isComposing) return;
    // Not R70's popup-closing Esc: the first Esc only ends the edit.
    event.preventDefault();
    event.stopPropagation();
    finish(event.key === 'Enter', true);
  };

  if (draft === null) {
    const shown = value === '' ? NOTE_PLACEHOLDER : value;
    return (
      <div className="row-note">
        <span className="row-note__icon">
          <NoteIcon size={14} />
        </span>
        <button
          ref={buttonRef}
          type="button"
          className="row-note__button"
          aria-label={lineButtonName(LABEL_EDIT_NOTE, shown)}
          onClick={() => {
            onStart();
            setDraft(value);
          }}
        >
          <span className="row-note__text truncate" data-empty={value === ''}>
            {value === '' ? NOTE_PLACEHOLDER : (children ?? value)}
          </span>
        </button>
      </div>
    );
  }

  const count = draft.length;
  return (
    <div className="row-note-field">
      <div className="row-note row-note--field">
        <span className="row-note__icon">
          <NoteIcon size={14} />
        </span>
        <input
          ref={inputRef}
          className="row-note__input"
          type="text"
          aria-label={LABEL_NOTE_FIELD}
          aria-describedby={count >= COUNTER_FROM ? counterId : undefined}
          placeholder={NOTE_PLACEHOLDER}
          maxLength={MAX_NOTE}
          autoComplete="off"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => {
            finish(true, false);
          }}
        />
      </div>
      {count >= COUNTER_FROM && (
        <div id={counterId} className="row-note__count" data-full={count >= MAX_NOTE}>
          <span>{count >= MAX_NOTE ? LIMIT_HINT : ''}</span>
          <span>
            {count} / {MAX_NOTE}
          </span>
        </div>
      )}
    </div>
  );
}
