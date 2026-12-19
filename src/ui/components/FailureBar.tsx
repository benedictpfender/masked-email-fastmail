import { useEffect, useRef } from 'react';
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
  /**
   * The bar was dismissed or its fade finished (R123). `focusInside` is whether focus
   * was inside the bar, true only for ×, so the caller can move it somewhere that stays (R188).
   */
  onClose: (focusInside: boolean) => void;
}

/**
 * The red bar above the footer for failures whose row is not rendered (docs/features.md, The failure bar, R123, R177).
 * It fades over `--t-failure-bar` and its animation's end closes it; the pointer moving over it
 * or any key press in the popup restarts the fade (O76), and keyboard focus inside holds it.
 */
export function FailureBar({ text, title, onShow, onClose }: FailureBarProps) {
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const restart = () => {
      if (barRef.current !== null) restartAnimations(barRef.current, 'failure-bar-fade');
    };
    document.addEventListener('keydown', restart);
    return () => document.removeEventListener('keydown', restart);
  }, []);
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- pointer movement only restarts the fade; the controls inside are the buttons
    <div
      ref={barRef}
      className="failure-bar"
      role="alert"
      onMouseMove={(event) => restartAnimations(event.currentTarget, 'failure-bar-fade')}
      onAnimationEnd={(event) => {
        // Only the bar's own fade closes it: a child's animation bubbles up to here.
        if (event.target === event.currentTarget && event.animationName === 'failure-bar-fade') {
          onClose(false);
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
        onClick={() => onClose(barRef.current?.contains(document.activeElement) ?? false)}
      >
        <CloseIcon size={14} />
      </button>
    </div>
  );
}
