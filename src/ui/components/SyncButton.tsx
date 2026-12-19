import { useEffect, useRef, useState } from 'react';
import type { FooterStatus } from '../../core/connection/presentation';
import { SyncIcon } from '../icons';
import './SyncButton.css';

/** How long the icon stays green after a sync the user started (docs/features.md, Syncing). */
const JUST_SYNCED_MS = 2_500;

interface SyncButtonProps {
  status: FooterStatus;
  /** Counts the syncs the user started that succeeded; a new one turns the icon green once it stops spinning. */
  successes: number;
  /** Undefined leaves the button inert (aria-disabled), as in Settings with no token. */
  onClick: (() => void) | undefined;
  /** Shows the icon alone, named by this label (the list footer's token error). */
  iconLabel?: string;
}

/**
 * The sync button of the list footer and the Settings footer (O68, O69).
 *
 * The spin outlives the sync until its current turn ends, so the icon never snaps back mid-turn;
 * until then the button still reads "Syncing…". Under reduced motion there is no turn, so it stops
 * at once. The green "Synced just now" starts when the spin stops and lasts JUST_SYNCED_MS. It uses
 * aria-disabled while busy or inert (not `disabled`, which would drop keyboard focus).
 */
export function SyncButton({ status, successes, onClick, iconLabel }: SyncButtonProps) {
  const syncing = status.kind === 'syncing';
  const iconRef = useRef<SVGSVGElement>(null);

  // Kept as state updated during render (React's "storing information from previous renders").
  const [spinning, setSpinning] = useState(syncing);
  if (syncing && !spinning) setSpinning(true);
  useEffect(() => {
    if (!syncing && spinning && iconRef.current?.getAnimations().length === 0) setSpinning(false);
  }, [syncing, spinning]);

  // The success count last turned green; a newer one turns green once the spin stops.
  const greened = useRef(successes);
  const [green, setGreen] = useState<number | null>(null);
  useEffect(() => {
    if (spinning || successes === greened.current) return;
    greened.current = successes;
    setGreen(successes);
  }, [spinning, successes]);
  useEffect(() => {
    if (green === null) return;
    const id = setTimeout(() => setGreen(null), JUST_SYNCED_MS);
    return () => clearTimeout(id);
  }, [green]);

  const kind = spinning ? 'syncing' : status.kind;
  const justSynced = kind === 'ok' && green !== null;
  const text = spinning ? 'Syncing…' : justSynced ? 'Synced just now' : status.text;
  const iconOnly = iconLabel !== undefined && !spinning;
  const inert = spinning || onClick === undefined;

  return (
    <button
      type="button"
      className={`sync-button sync-button--${kind}${justSynced ? ' sync-button--just-synced' : ''}`}
      title={status.tooltip}
      aria-label={iconOnly ? iconLabel : undefined}
      aria-disabled={inert ? 'true' : undefined}
      onClick={inert ? undefined : onClick}
    >
      <SyncIcon
        ref={iconRef}
        size={14}
        className={spinning ? 'sync-button__spin' : undefined}
        onAnimationIteration={syncing ? undefined : () => setSpinning(false)}
      />
      {iconOnly ? null : <span>{text}</span>}
    </button>
  );
}
