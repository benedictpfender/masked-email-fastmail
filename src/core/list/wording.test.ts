import { describe, expect, it } from 'vitest';
import type { SortPrefs } from './sort';
import { directionLabel, sortChipText, sortChipTooltip } from './wording';

const CASES: ReadonlyArray<{
  prefs: SortPrefs;
  direction: string;
  chip: string;
  tooltip: string;
}> = [
  {
    prefs: { key: 'last-mail', reversed: false },
    direction: 'Newest first',
    chip: 'Last mail · newest',
    tooltip: 'Sorted by last mail, newest first. Click to change.',
  },
  {
    prefs: { key: 'last-mail', reversed: true },
    direction: 'Oldest first',
    chip: 'Last mail · oldest',
    tooltip: 'Sorted by last mail, oldest first. Click to change.',
  },
  {
    prefs: { key: 'created', reversed: false },
    direction: 'Newest first',
    chip: 'Created · newest',
    tooltip: 'Sorted by date created, newest first. Click to change.',
  },
  {
    prefs: { key: 'created', reversed: true },
    direction: 'Oldest first',
    chip: 'Created · oldest',
    tooltip: 'Sorted by date created, oldest first. Click to change.',
  },
  {
    prefs: { key: 'address', reversed: false },
    direction: 'A–Z',
    chip: 'Address · A–Z',
    tooltip: 'Sorted by address, A–Z. Click to change.',
  },
  {
    prefs: { key: 'address', reversed: true },
    direction: 'Z–A',
    chip: 'Address · Z–A',
    tooltip: 'Sorted by address, Z–A. Click to change.',
  },
];

describe('sort wording', () => {
  it.each(CASES)('$chip', ({ prefs, direction, chip, tooltip }) => {
    expect(directionLabel(prefs)).toBe(direction);
    expect(sortChipText(prefs)).toBe(chip);
    expect(sortChipTooltip(prefs)).toBe(tooltip);
  });

  it('uses an en dash and a spaced middle dot', () => {
    expect(directionLabel({ key: 'address', reversed: false })).toContain('–');
    expect(sortChipText({ key: 'created', reversed: false })).toContain(' · ');
  });
});
