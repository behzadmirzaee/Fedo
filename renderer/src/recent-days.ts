// How the sidebar's «recent» list is grouped and how its names are shortened. No DOM here.
import { dirOfText } from './text-direction.js';

export type RecentDay = 'today' | 'yesterday' | 'older';

const DAY_MS = 86400000;
const midnight = (time: number): number => new Date(time).setHours(0, 0, 0, 0);
/** whole calendar days between a moment and now; rounded, since a day with a clock change is not 24 hours */
export const daysAgo = (time: number, now: number): number => Math.round((midnight(now) - midnight(time)) / DAY_MS);

export function recentDay(time: number, now: number): RecentDay {
  const days = daysAgo(time, now);
  if (days <= 0) return 'today';
  return days === 1 ? 'yesterday' : 'older';
}

/** The rows of each day, in the order they came. */
export function groupByDay<T extends { time: number }>(rows: readonly T[], now: number): { day: RecentDay; rows: T[] }[] {
  const groups: { day: RecentDay; rows: T[] }[] = [];
  for (const row of rows) {
    const day = recentDay(row.time, now);
    const group = groups.find((g) => g.day === day);
    if (group) group.rows.push(row);
    else groups.push({ day, rows: [row] });
  }
  return groups;
}

/** Markdown is what Fedo is for, so only other extensions say something. */
export const withoutMarkdownExt = (name: string): string => name.replace(/(.)\.(?:md|markdown)$/i, '$1');

const LONG_NAME = 24;
const TAIL = 11;
const PERSIAN_WORD = /^\s[\u0600-\u06ff\u200c]+$/;

/**
 * A long name as [start, end]: the start gives way when there is no room, so the end (a date, a version) stays in sight.
 * Persian is cut only before a last Persian word: anywhere else its letters would come apart or its English would change places.
 */
export function splitName(name: string): [string, string] {
  const letters = Array.from(name);
  if (letters.length < LONG_NAME) return [name, ''];
  if (dirOfText(name) !== 'rtl') return [letters.slice(0, -TAIL).join(''), letters.slice(-TAIL).join('')];
  const at = name.lastIndexOf(' ');
  const last = name.slice(at);
  return at > 0 && last.length <= TAIL + 1 && PERSIAN_WORD.test(last) ? [name.slice(0, at), last] : [name, ''];
}
