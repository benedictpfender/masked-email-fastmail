import { describe, expect, it } from 'vitest';
import type { SortPrefs } from './sort';
import {
  createdText,
  directionLabel,
  lastMailDetail,
  lastMailText,
  sortChipText,
  sortChipTooltip,
} from './wording';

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

const NOW = new Date(2025, 2, 12, 17, 5);

const TIME_CASES: ReadonlyArray<{
  at: Date;
  detail: string;
  summary: string;
  created: string;
}> = [
  {
    at: new Date(2025, 2, 12, 17, 5, 30),
    detail: 'just now',
    summary: 'Last mail just now · 12 Mar 2025, 17:05',
    created: 'Created just now',
  },
  {
    at: new Date(2025, 2, 12, 16, 53),
    detail: '12 min ago',
    summary: 'Last mail 12 min ago · 12 Mar 2025, 16:53',
    created: 'Created 12 min ago',
  },
  {
    at: new Date(2025, 2, 12, 14, 5),
    detail: '3 hours ago',
    summary: 'Last mail 3 hours ago · 12 Mar 2025, 14:05',
    created: 'Created 3 hours ago',
  },
  {
    at: new Date(2025, 2, 11, 9, 0),
    detail: 'yesterday',
    summary: 'Last mail yesterday · 11 Mar 2025, 09:00',
    created: 'Created yesterday',
  },
  {
    at: new Date(2025, 2, 8, 9, 0),
    detail: '4 days ago',
    summary: 'Last mail 4 days ago · 8 Mar 2025, 09:00',
    created: 'Created 4 days ago',
  },
  {
    at: new Date(2024, 10, 3, 8, 30),
    detail: '3 Nov 2024',
    summary: 'Last mail 3 Nov 2024 · 3 Nov 2024, 08:30',
    created: 'Created 3 Nov 2024',
  },
];

describe('row time wording', () => {
  it.each(TIME_CASES)('$summary', ({ at, detail, summary, created }) => {
    expect(lastMailText(at, NOW)).toBe(summary);
    expect(lastMailDetail(at, NOW)).toBe(detail);
    expect(createdText(at, NOW)).toBe(created);
  });

  it('says there is no mail when there is none', () => {
    expect(lastMailText(null, NOW)).toBe('No mail yet');
    expect(lastMailDetail(null, NOW)).toBeNull();
  });
});
