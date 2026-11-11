import { describe, expect, it } from 'vitest';
import {
  formatDate,
  formatDateTime,
  hasRecentMail,
  relativeLong,
  relativeShort,
} from './relativeTime';

const now = new Date('2026-11-10T12:00:00Z');
const ago = (ms: number) => new Date(now.getTime() - ms);
const min = 60_000;
const hour = 60 * min;
const day = 24 * hour;

describe('relativeLong', () => {
  it.each([
    [0, 'Just now'],
    [59_999, 'Just now'],
    [min, '1 min ago'],
    [12 * min, '12 min ago'],
    [59 * min, '59 min ago'],
    [hour, '1 hour ago'],
    [3 * hour, '3 hours ago'],
    [23 * hour + 59 * min, '23 hours ago'],
    [day, 'Yesterday'],
    [47 * hour, 'Yesterday'],
    [2 * day, '2 days ago'],
    [6 * day, '6 days ago'],
    [7 * day, '1 week ago'],
    [21 * day, '3 weeks ago'],
    [29 * day, '4 weeks ago'],
  ])('%i ms ago → %s', (ms, expected) => {
    expect(relativeLong(ago(ms), now)).toBe(expected);
  });

  it('uses the date from 30 days', () => {
    expect(relativeLong(new Date('2025-03-12T10:00:00Z'), now)).toBe('12 Mar 2025');
    expect(relativeLong(ago(30 * day), now)).toBe('11 Oct 2026');
  });

  it('treats future timestamps as now', () => {
    expect(relativeLong(new Date(now.getTime() + 5 * min), now)).toBe('Just now');
  });
});

describe('relativeShort', () => {
  it.each([
    [0, 'today'],
    [23 * hour, 'today'],
    [day, '1d'],
    [2 * day, '2d'],
    [7 * day, '1w'],
    [21 * day, '3w'],
    [30 * day, '1mo'],
    [180 * day, '6mo'],
    [364 * day, '12mo'],
    [365 * day, '1y'],
    [800 * day, '2y'],
  ])('%i ms ago → %s', (ms, expected) => {
    expect(relativeShort(ago(ms), now)).toBe(expected);
  });

  it('shows a dash when no mail arrived', () => {
    expect(relativeShort(null, now)).toBe('—');
  });
});

describe('formatDate', () => {
  it('abbreviates every month to three letters', () => {
    expect(formatDate(new Date('2026-09-05T12:00:00Z'))).toBe('5 Sep 2026');
    expect(formatDate(new Date('2026-06-15T12:00:00Z'))).toBe('15 Jun 2026');
  });
});

describe('formatDateTime', () => {
  // Local-time constructor: the formatter uses the runtime's time zone.
  it('gives day, abbreviated month, year and 24-hour time', () => {
    expect(formatDateTime(new Date(2025, 2, 12, 14, 5))).toBe('12 Mar 2025, 14:05');
  });

  it('abbreviates September to Sep', () => {
    expect(formatDateTime(new Date(2026, 8, 5, 9, 30))).toBe('5 Sep 2026, 09:30');
  });

  it('shows midnight as 00:05, not 24:05', () => {
    expect(formatDateTime(new Date(2026, 0, 1, 0, 5))).toBe('1 Jan 2026, 00:05');
  });

  it('does not pad a single-digit day', () => {
    expect(formatDateTime(new Date(2026, 5, 3, 23, 59))).toBe('3 Jun 2026, 23:59');
  });
});

describe('hasRecentMail', () => {
  it('is true for mail under 7 days old only', () => {
    expect(hasRecentMail(ago(6 * day), now)).toBe(true);
    expect(hasRecentMail(ago(7 * day), now)).toBe(false);
    expect(hasRecentMail(null, now)).toBe(false);
  });
});
