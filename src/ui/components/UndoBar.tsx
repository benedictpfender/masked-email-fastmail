import { undoText } from '../../core/changes/wording';
import { DeletedIcon, UndoIcon } from '../icons';
import './UndoBar.css';

interface UndoBarProps {
  address: string;
  onUndo: () => void;
  /** The 2 px line finished its `--t-undo` run (R112). */
  onExpired: () => void;
}

/**
 * Replaces a deleted row's card for the undo window (handoff §5.1, R112). The window is a CSS
 * animation of the line along the bottom: it pauses while the bar is hovered or has focus inside,
 * and its end is the expiry, so there is one timer and it lives in one place.
 */
export function UndoBar({ address, onUndo, onExpired }: UndoBarProps) {
  const text = undoText(address);
  // The address is set in the mono face; the rest of the wording comes from the core string.
  const rest = text.startsWith(address) ? text.slice(address.length) : null;
  return (
    <output className="undo-bar">
      <span className="undo-bar__line" aria-hidden="true" onAnimationEnd={onExpired} />
      <span className="undo-bar__icon">
        <DeletedIcon size={14} />
      </span>
      <span className="undo-bar__text">
        {rest === null ? (
          text
        ) : (
          <>
            <span className="undo-bar__address mono">{address}</span>
            {rest}
          </>
        )}
      </span>
      <button type="button" className="undo-bar__button" onClick={onUndo}>
        <UndoIcon size={14} />
        Undo
      </button>
    </output>
  );
}
