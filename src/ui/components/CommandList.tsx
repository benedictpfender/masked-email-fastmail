import type { ReactNode } from 'react';
import type { CommandOption } from '../../core/list/commands';
import type { Filter } from '../../core/list/filter';
import { ActiveIcon, DeletedIcon, DisabledIcon, MailIcon } from '../icons';

const OPTION_ICON: Record<Filter, ReactNode> = {
  active: <ActiveIcon size={15} />,
  disabled: <DisabledIcon size={15} />,
  deleted: <DeletedIcon size={15} />,
  all: <MailIcon size={15} />,
};

/** The id of an option's element, shared with the input's `aria-activedescendant`. */
export function optionId(listId: string, id: Filter): string {
  return `${listId}-${id}`;
}

interface CommandListProps {
  id: string;
  label: string;
  options: readonly CommandOption[];
  highlighted: number;
  onAccept: (id: Filter) => void;
}

/**
 * The `:` command list (docs/features.md, Search). Focus stays in the input, so the options are not
 * focusable: the input points at the highlighted one through `aria-activedescendant`.
 */
export function CommandList({ id, label, options, highlighted, onAccept }: CommandListProps) {
  return (
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the popup of an ARIA combobox; datalist and select cannot be styled or kept out of the tab order
    <div id={id} role="listbox" aria-label={label} className="command-list">
      {options.map((option, index) => (
        // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- keys are handled by the input
        <div
          key={option.id}
          id={optionId(id, option.id)}
          // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- option of the combobox listbox above
          role="option"
          tabIndex={-1}
          aria-selected={index === highlighted}
          className="command-list__option"
          // Keeps focus (and the list) in the input; the click then accepts.
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          onClick={() => {
            onAccept(option.id);
          }}
        >
          <span className="command-list__icon" aria-hidden="true">
            {OPTION_ICON[option.id]}
          </span>
          <span className="command-list__name">{option.name}</span>
          <span className="command-list__description truncate">{option.description}</span>
          <span className="command-list__count">{option.count}</span>
        </div>
      ))}
    </div>
  );
}
