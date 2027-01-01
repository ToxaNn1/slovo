import type { AnalyticsPeriod, AnalyticsRow } from '../../ports';
import type { FigureContext } from './figure';

/** The folds more than one tab uses. */

/**
 * A chart by day over every day of the period, oldest first, a day without a
 * row as 0: PostHog answers only the days with events. No day while it
 * answers none, which the admin shows as «Немає даних».
 */
export function everyDayOf(period: AnalyticsPeriod, rows: readonly AnalyticsRow[]): AnalyticsRow[] {
  if (rows.length === 0) return [];
  const counts = new Map(rows.map(({ key, count }) => [key, count]));
  const days: AnalyticsRow[] = [];
  const last = new Date(`${period.to}T00:00:00Z`);
  // By the time and not the text: the day after 9999-12-31 sorts before it as text.
  for (
    const day = new Date(`${period.from}T00:00:00Z`);
    day <= last;
    day.setUTCDate(day.getUTCDate() + 1)
  ) {
    const key = day.toISOString().slice(0, 10);
    days.push({ key, count: counts.get(key) ?? 0 });
  }
  return days;
}

/** The fold of a chart by day: {@link everyDayOf} the period read. */
export const everyDay = (rows: readonly AnalyticsRow[], { period }: FigureContext) =>
  everyDayOf(period, rows);

export const sumOf = (rows: readonly AnalyticsRow[]) =>
  rows.reduce((sum, { count }) => sum + count, 0);

/** The rows the most first, all of them. */
export const mostFirstOf = (rows: readonly AnalyticsRow[]) =>
  [...rows].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));

/** Readers most first, then by key. */
export const byCount = (rows: readonly AnalyticsRow[]): AnalyticsRow[] =>
  [...rows].sort((a, b) => b.count - a.count || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
