import {
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { commandKey, commandOptions, isCommandInput } from '../../core/list/commands';
import type { Filter, FilterCounts } from '../../core/list/filter';
import { FILTER_LABEL } from '../../core/list/wording';
import { ActiveIcon, CloseIcon, DeletedIcon, DisabledIcon, SearchIcon } from '../icons';
import { CommandList, optionId } from './CommandList';
import './SearchField.css';

interface SearchFieldProps {
  /** The query the list uses. Command input (':…') is never passed up as a query. */
  query: string;
  onQuery: (query: string) => void;
  filter: Filter;
  onFilter: (filter: Filter) => void;
  counts: FilterCounts;
  placeholder: string;
  label: string;
  /** Rendered after the divider: the funnel trigger and menu. */
  funnel: ReactNode;
  /** For the list to move focus here when the row it was on goes away (R109). */
  inputRef?: RefObject<HTMLInputElement | null>;
}

const CHIP_ICON: Record<Filter, ReactNode> = {
  all: null,
  active: <ActiveIcon size={14} />,
  disabled: <DisabledIcon size={14} />,
  deleted: <DeletedIcon size={14} />,
};

/**
 * True when a `/` keystroke belongs to what has focus rather than to the shortcut: a text field,
 * or an open menu (the funnel menu is portalled out of the header; `/` is a typeahead key there).
 */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.closest('[role="menu"]') !== null ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

/** Header search field, docs/features.md, Search: query, filter chip, `/` shortcut and the `:` command list. */
export function SearchField({
  query,
  onQuery,
  filter,
  onFilter,
  counts,
  placeholder,
  label,
  funnel,
  inputRef: sharedInputRef,
}: SearchFieldProps) {
  const listId = useId();
  const ownInputRef = useRef<HTMLInputElement>(null);
  const inputRef = sharedInputRef ?? ownInputRef;
  const clearRef = useRef<HTMLButtonElement>(null);
  // The input shows command text (':d') that is never passed up, so it keeps its own value.
  const [value, setValue] = useState(query);
  // The last query this field produced or saw; a different `query` prop came from outside.
  const [knownQuery, setKnownQuery] = useState(query);
  const [focused, setFocused] = useState(false);
  const [highlighted, setHighlighted] = useState(0);

  const commandMode = isCommandInput(value);
  const options = commandMode ? commandOptions(value, filter, counts) : [];
  const listOpen = focused && options.length > 0;
  const active = options[Math.min(highlighted, options.length - 1)];

  if (query !== knownQuery) {
    setKnownQuery(query);
    if (!commandMode) setValue(query);
  }

  useEffect(() => {
    function onDocumentKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      event.preventDefault();
      inputRef.current?.focus();
    }
    document.addEventListener('keydown', onDocumentKeyDown);
    return () => {
      document.removeEventListener('keydown', onDocumentKeyDown);
    };
  }, [inputRef]);

  function edit(next: string) {
    const passedUp = isCommandInput(next) ? '' : next;
    setValue(next);
    setHighlighted(0);
    setKnownQuery(passedUp);
    onQuery(passedUp);
  }

  function accept(id: Filter) {
    onFilter(id);
    setValue('');
    setHighlighted(0);
    setKnownQuery('');
    onQuery('');
    inputRef.current?.focus();
  }

  /**
   * Command text is never a query, so leaving command mode (Esc, blur) drops it. Focus moving
   * between the input and the Clear search button keeps it: dropping it there would unmount the
   * button while it receives focus and strand focus on the body. Any other move drops it.
   */
  function dropCommandText() {
    if (value === '' || !commandMode) return;
    setValue('');
    setHighlighted(0);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (listOpen) {
      const result = commandKey(event.key, highlighted, options);
      if (result.type === 'move') {
        event.preventDefault();
        setHighlighted(result.highlighted);
        return;
      }
      if (result.type === 'accept') {
        event.preventDefault();
        accept(result.id);
        return;
      }
      if (result.type === 'close') {
        event.preventDefault();
        dropCommandText();
        return;
      }
    }
    if (event.key === 'Escape') {
      // R70: the first Esc only leaves the field; it must not also close the action popup.
      event.preventDefault();
      inputRef.current?.blur(); // the blur handler drops any command text
    } else if (event.key === 'Backspace' && value === '' && filter !== 'all') {
      onFilter('all');
    }
  }

  function onFieldBlur(event: FocusEvent<HTMLDivElement>) {
    const next = event.relatedTarget;
    if (next !== null && (next === clearRef.current || next === inputRef.current)) return;
    dropCommandText();
  }

  function clearSearch() {
    edit('');
    inputRef.current?.focus();
  }

  function clearFilter() {
    onFilter('all');
    inputRef.current?.focus();
  }

  return (
    <div className="search-field">
      {/* React's onBlur bubbles (focusout), so this sees blur from the input and from Clear search. */}
      {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- the div only observes focus leaving its controls; it is not interactive */}
      <div className="search-field__box" onBlur={onFieldBlur}>
        <span className="search-field__icon icon-cell" aria-hidden="true">
          <SearchIcon />
        </span>
        {filter !== 'all' && (
          <span className="search-field__chip">
            <span className="search-field__chip-icon" aria-hidden="true">
              {CHIP_ICON[filter]}
            </span>
            {value === '' && <span>{FILTER_LABEL[filter]}</span>}
            <button
              type="button"
              className="search-field__chip-clear icon-button"
              aria-label={`Clear ${FILTER_LABEL[filter]} filter`}
              title={`Clear ${FILTER_LABEL[filter]} filter`}
              // Keeps focus in the input, so command text is not dropped by the blur.
              onMouseDown={(event) => {
                event.preventDefault();
              }}
              onClick={clearFilter}
            >
              <CloseIcon size={10} />
            </button>
          </span>
        )}
        <input
          ref={inputRef}
          className="search-field__input"
          type="text"
          role="combobox"
          aria-label={label}
          aria-expanded={listOpen}
          aria-controls={listOpen ? listId : undefined}
          aria-activedescendant={listOpen && active ? optionId(listId, active.id) : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          value={value}
          onChange={(event) => {
            edit(event.target.value);
          }}
          onKeyDown={onKeyDown}
          onFocus={() => {
            setFocused(true);
          }}
          onBlur={() => {
            setFocused(false);
          }}
        />
        {value !== '' && (
          <button
            ref={clearRef}
            type="button"
            className="search-field__clear icon-button"
            aria-label="Clear search"
            // Keeps focus in the input: a blur would drop command text and unmount this button.
            onMouseDown={(event) => {
              event.preventDefault();
            }}
            onClick={clearSearch}
          >
            <CloseIcon size={14} />
          </button>
        )}
        {value === '' && !focused && (
          <kbd className="search-field__kbd" aria-hidden="true">
            /
          </kbd>
        )}
        <span className="search-field__divider" aria-hidden="true" />
        {funnel}
      </div>
      {listOpen && (
        <CommandList
          id={listId}
          label="Filter commands"
          options={options}
          highlighted={Math.min(highlighted, options.length - 1)}
          onAccept={accept}
        />
      )}
    </div>
  );
}
