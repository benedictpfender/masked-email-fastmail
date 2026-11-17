import { restartAnimations } from '../restartAnimation';
import { CloseIcon, EyeIcon, WarningIcon } from '../icons';
import './FailureBar.css';

interface FailureBarProps {
  /** The bar's line (R113), for example "Couldn’t disable github.x7p2q". */
  text: string;
  /** The hover explanation of the line: the failed change in full. */
  title: string;
  /** Takes the user to the failed alias (R123). */
  onShow: () => void;
  /** The bar was dismissed or its fade finished (R123). */
  onClose: () => void;
}

/**
 * The red bar above the footer for failures whose row is not rendered (handoff §7, R123, R177).
 * It fades over `--t-failure-bar` and its animation's end closes it; the pointer moving over it
 * restarts the fade and keyboard focus inside holds it.
 */
export function FailureBar({ text, title, onShow, onClose }: FailureBarProps) {
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- pointer movement only restarts the fade; the controls inside are the buttons
    <div
      className="failure-bar"
      role="alert"
      onMouseMove={(event) => restartAnimations(event.currentTarget, 'failure-bar-fade')}
      onAnimationEnd={(event) => {
        // Only the bar's own fade closes it: a child's animation bubbles up to here.
        if (event.target === event.currentTarget && event.animationName === 'failure-bar-fade') {
          onClose();
        }
      }}
    >
      <button type="button" className="failure-bar__line" title={title} onClick={onShow}>
        <span className="failure-bar__icon icon-cell">
          <WarningIcon size={14} />
        </span>
        <span className="failure-bar__text truncate">{text}</span>
        <span className="failure-bar__show quiet-button">
          <EyeIcon size={14} />
          Show
        </span>
      </button>
      <button
        type="button"
        className="failure-bar__dismiss icon-button"
        aria-label="Dismiss message"
        title="Dismiss"
        onClick={onClose}
      >
        <CloseIcon size={14} />
      </button>
    </div>
  );
}
