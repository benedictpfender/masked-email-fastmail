import type { Ref } from 'react';
import { ChevronDownIcon } from '../icons';
import { SiteTile } from './SiteTile';
import './SectionHeader.css';

interface SortChipProps {
  text: string;
  tooltip: string;
  onOpen: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
}

interface SectionHeaderProps {
  label: string;
  countText: string;
  tile: { letter: string; colour: string; icon: string | null } | null;
  /** Present for collapsible groups. */
  collapse: { collapsed: boolean; onToggle: () => void; controls: string } | null;
  /** Present on the header that carries the sort chip. */
  sortChip: SortChipProps | null;
}

/** Group header, docs/design.md, Section header, R23 and R41: tile, label, count, then the sort chip and chevron. */
export function SectionHeader({ label, countText, tile, collapse, sortChip }: SectionHeaderProps) {
  const hasCount = countText !== '';
  // The toggle names the whole heading, so the visible text is hidden from the tree to avoid repeats.
  const textHidden = collapse !== null;

  return (
    <div className="section-header" data-collapsible={collapse !== null}>
      {tile !== null && (
        <SiteTile
          size="header"
          letter={tile.letter}
          colour={tile.colour}
          icon={tile.icon}
          muted={false}
        />
      )}
      <h2 className="section-header__heading">
        {collapse !== null && (
          <button
            type="button"
            className="section-header__toggle"
            aria-expanded={!collapse.collapsed}
            aria-controls={collapse.controls}
            aria-label={hasCount ? `${label}, ${countText}` : label}
            onClick={collapse.onToggle}
          />
        )}
        <span className="section-header__label truncate" aria-hidden={textHidden || undefined}>
          {label}
        </span>
        {hasCount && (
          <span className="section-header__count" aria-hidden={textHidden || undefined}>
            <span className="section-header__separator" aria-hidden="true">
              ·
            </span>
            {countText}
          </span>
        )}
      </h2>
      {sortChip !== null && <SortChipButton {...sortChip} />}
      {collapse !== null && (
        <span
          className="section-header__chevron"
          data-collapsed={collapse.collapsed}
          aria-hidden="true"
        >
          <ChevronDownIcon />
        </span>
      )}
    </div>
  );
}

/** A 28px hit area around the 20px pill, above the row toggle. */
function SortChipButton({ text, tooltip, onOpen, buttonRef }: SortChipProps) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className="section-header__chip"
      // Marks the chip for the funnel menu, which must not treat a click here as an outside dismissal.
      data-sort-chip
      title={tooltip}
      onClick={onOpen}
    >
      <span className="section-header__chip-pill">
        {text}
        <ChevronDownIcon size={12} />
      </span>
    </button>
  );
}
