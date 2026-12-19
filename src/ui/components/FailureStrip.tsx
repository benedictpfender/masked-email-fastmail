import { CloseIcon, SyncIcon, WarningIcon } from '../icons';
import './FailureStrip.css';

interface FailureStripProps {
  /** The wording of the failed change (R113), for example "Couldn’t disable". */
  text: string;
  onRetry: () => void;
  onDismiss: () => void;
}

/** The red strip along the bottom of a card whose change failed (docs/features.md, The row's failure strip, R113). */
export function FailureStrip({ text, onRetry, onDismiss }: FailureStripProps) {
  return (
    <div className="failure-strip" role="alert">
      <span className="failure-strip__icon icon-cell">
        <WarningIcon size={14} />
      </span>
      <span className="failure-strip__text truncate">{text}</span>
      <button type="button" className="failure-strip__retry quiet-button" onClick={onRetry}>
        <SyncIcon size={14} />
        Retry
      </button>
      <button
        type="button"
        className="failure-strip__dismiss icon-button"
        aria-label="Dismiss message"
        title="Dismiss"
        onClick={onDismiss}
      >
        <CloseIcon size={14} />
      </button>
    </div>
  );
}
