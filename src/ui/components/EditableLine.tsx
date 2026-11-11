import { useEffect, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { CloseIcon } from '../icons';

interface EditableLineProps {
  icon: ReactNode;
  /** Field mode when true, text mode when false. The parent owns this (it is `CreateBar`'s `editing`). */
  editing: boolean;
  /** The text button was pressed. */
  onStartEditing: () => void;
  /** The field ended: Enter, Esc or blur. The parent clears its `editing`. */
  onStopEditing: () => void;
  /** Runs first when the field ends (the domain line normalises its text here). */
  onCommit?: () => void;
  /** Text mode: the accessible name of the text button, and what it shows. */
  textLabel: string;
  text: ReactNode;
  /** Field mode. */
  fieldLabel: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  maxLength?: number;
  mono?: boolean;
  spellCheck?: boolean;
  /** Sizes the input to its content, in `ch`, so that `after` follows the typed text directly. */
  widthCh?: number;
  /** Field mode only: static text after the input. */
  after?: ReactNode;
  /** Amber field (field mode). */
  problem?: boolean;
  /** A small × at the end of the line, kept in place across both modes so focus on it survives. */
  clear?: { label: string; onClear: () => void };
  /**
   * Editing is blocked (a create is running): the text button and the × are `aria-disabled` and
   * ignore presses, and the field cannot be reopened. Never the `disabled` attribute (R11).
   */
  disabled?: boolean;
}

/**
 * One line of the Create panel: an icon with either a text button or a field (R85, R86). Both modes are
 * the same 34 px box with the same inset, so nothing shifts when editing starts or ends.
 */
export function EditableLine({
  icon,
  editing,
  onStartEditing,
  onStopEditing,
  onCommit,
  textLabel,
  text,
  fieldLabel,
  value,
  onChange,
  placeholder,
  maxLength,
  mono = false,
  spellCheck = false,
  widthCh,
  after,
  problem = false,
  clear,
  disabled = false,
}: EditableLineProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Enter and Esc end the field and then blur may fire as the input unmounts; the first ending wins.
  const finished = useRef(false);
  const restoreFocus = useRef(false);

  // The field appears focused with everything selected.
  useEffect(() => {
    if (!editing) return;
    finished.current = false;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);

  // After Enter or Esc, focus goes back to the text button (not after blur: the user moved on).
  useEffect(() => {
    if (!editing && restoreFocus.current) {
      restoreFocus.current = false;
      buttonRef.current?.focus();
    }
  }, [editing]);

  const finish = (refocus: boolean) => {
    if (finished.current) return;
    finished.current = true;
    restoreFocus.current = refocus;
    onCommit?.();
    onStopEditing();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    // Enter or Esc that confirms or cancels an IME composition belongs to the IME, not to the field.
    if (event.nativeEvent.isComposing) return;
    // Not R70's popup-closing Esc: the first Esc only ends the edit.
    event.preventDefault();
    event.stopPropagation();
    finish(true);
  };

  const mode = editing ? ' create-line--field' : '';
  const amber = editing && problem ? ' create-line--problem' : '';
  const monoClass = mono ? ' mono' : '';

  return (
    <div className={`create-line${mode}${amber}`}>
      <span className="create-line__icon">{icon}</span>
      {editing ? (
        <span className={`create-line__body${monoClass}`}>
          <input
            ref={inputRef}
            className={`create-line__input${widthCh === undefined ? '' : ' create-line__input--sized'}`}
            type="text"
            aria-label={fieldLabel}
            placeholder={placeholder}
            maxLength={maxLength}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={spellCheck}
            style={widthCh === undefined ? undefined : { width: `${widthCh}ch` }}
            value={value}
            onChange={(event) => {
              onChange(event.target.value);
            }}
            onKeyDown={onKeyDown}
            onBlur={() => {
              finish(false);
            }}
          />
          {after}
        </span>
      ) : (
        <button
          ref={buttonRef}
          type="button"
          className={`create-line__text${disabled ? ' create-line__text--inert' : ''}`}
          aria-label={textLabel}
          aria-disabled={disabled || undefined}
          onClick={() => {
            if (!disabled) onStartEditing();
          }}
        >
          {text}
        </button>
      )}
      {clear ? (
        <button
          type="button"
          className={`create-line__clear${disabled ? ' create-line__clear--inert' : ''}`}
          aria-label={clear.label}
          aria-disabled={disabled || undefined}
          title={clear.label}
          // Keeps focus in the field, so the press is not preceded by a blur that would end the edit.
          onMouseDown={(event: MouseEvent) => {
            event.preventDefault();
          }}
          onClick={() => {
            if (disabled) return;
            clear.onClear();
            // In text mode the × is about to disappear; do not strand focus on the page.
            if (editing) inputRef.current?.focus();
            else buttonRef.current?.focus();
          }}
        >
          <CloseIcon size={14} />
        </button>
      ) : null}
    </div>
  );
}
