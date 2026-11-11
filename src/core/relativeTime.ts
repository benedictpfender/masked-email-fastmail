/**
 * Relative time wording, handoff §8.
 *
 * Boundaries are elapsed time, not calendar days: "Yesterday" means 24 to 47 hours ago.
 * Future timestamps (clock skew) are treated as "now".
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const RECENT_MAIL_MS = 7 * DAY;

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** "12 Mar 2025". Built from parts so ICU's "Sept" for September does not leak in. */
export function formatDate(date: Date): string {
  const parts = dateFormat.formatToParts(date);
  const day = parts.find((p) => p.type === 'day')?.value ?? '';
  const month = (parts.find((p) => p.type === 'month')?.value ?? '').slice(0, 3);
  const year = parts.find((p) => p.type === 'year')?.value ?? '';
  return `${day} ${month} ${year}`;
}

const dateTimeFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** "12 Mar 2025, 14:05" (24-hour). Built from parts for the same reason as formatDate. */
export function formatDateTime(date: Date): string {
  const parts = dateTimeFormat.formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';
  const month = part('month').slice(0, 3);
  return `${part('day')} ${month} ${part('year')}, ${part('hour')}:${part('minute')}`;
}

function plural(n: number, unit: string): string {
  return `${n} ${unit}${n === 1 ? '' : 's'} ago`;
}

/** Long form for expanded rows and tooltips: "Just now", "12 min ago", "Yesterday", "12 Mar 2025". */
export function relativeLong(then: Date, now: Date): string {
  const elapsed = Math.max(0, now.getTime() - then.getTime());
  if (elapsed < MINUTE) return 'Just now';
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min ago`;
  if (elapsed < DAY) return plural(Math.floor(elapsed / HOUR), 'hour');
  const days = Math.floor(elapsed / DAY);
  if (days === 1) return 'Yesterday';
  if (days < 7) return plural(days, 'day');
  if (days < 30) return plural(Math.floor(days / 7), 'week');
  return formatDate(then);
}

/** Short form for collapsed rows: "today", "2d", "3w", "6mo", "1y"; "—" for no mail. */
export function relativeShort(then: Date | null, now: Date): string {
  if (then === null) return '—';
  const days = Math.floor(Math.max(0, now.getTime() - then.getTime()) / DAY);
  if (days < 1) return 'today';
  if (days < 7) return `${days}d`;
  if (days < 30) return `${Math.floor(days / 7)}w`;
  if (days < 365) return `${Math.max(1, Math.floor(days / 30))}mo`;
  return `${Math.floor(days / 365)}y`;
}

/** Mail in the last 7 days: triggers the delete confirm (handoff §5.1, §8). */
export function hasRecentMail(lastMessageAt: Date | null, now: Date): boolean {
  return lastMessageAt !== null && now.getTime() - lastMessageAt.getTime() < RECENT_MAIL_MS;
}
