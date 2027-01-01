import { ANALYTICS_EVENT as E, ANALYTICS_PROPERTY as P } from '@slovo/contracts';
import type { AnalyticsOverview } from '@slovo/contracts/admin-api';

import { lastKyivDays } from '../../kyiv-days';
import type { AnalyticsPeriod, AnalyticsRow } from '../../ports';
import { retentionKey } from '../keys/retention-key';
import { eventsBy, eventsByDay, figure, figureOf, type Tab, type TabFigures } from './figure';
import { byCount, everyDay, everyDayOf, sumOf } from './rows';

type RetentionCohort = AnalyticsOverview['retention'][number];
type DayAverage = AnalyticsOverview['entriesPerVisitByDay'][number];

/** The minutes in the app over the reader-days of the period, to a tenth; none without either. */
function minutesPerReader(
  secondsByDay: readonly AnalyticsRow[],
  activeByDay: readonly AnalyticsRow[],
): number | null {
  const seconds = sumOf(secondsByDay);
  const readerDays = sumOf(activeByDay);
  if (secondsByDay.length === 0 || readerDays === 0) return null;
  return Math.round((seconds / 60 / readerDays) * 10) / 10;
}

/** A share to a tenth; 0 over nothing. */
const tenthOf = (part: number, whole: number) =>
  whole === 0 ? 0 : Math.round((part / whole) * 10) / 10;

/** The Entries seen per Відвідини on every day of the period; none while no Entry was seen. */
function entriesPerVisitByDay(
  period: AnalyticsPeriod,
  seenByDay: readonly AnalyticsRow[],
  visitsByDay: readonly AnalyticsRow[],
): DayAverage[] {
  if (seenByDay.length === 0) return [];
  const visits = new Map(visitsByDay.map(({ key, count }) => [key, count]));
  return everyDayOf(period, seenByDay).map(({ key, count }) => ({
    key,
    average: tenthOf(count, visits.get(key) ?? 0),
  }));
}

/** The days after the first Відвідини the retention reads. */
const RETENTION_DAYS = [1, 7, 30] as const;

/** The day `days` after a day. */
function dayAfter(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * The first-Visit weeks from the rows of week and day pairs, oldest first; a
 * row whose key is no such pair is dropped. A day is reached once the last first day of the week inside the period plus
 * that day is no later than yesterday; before, its share is none.
 */
function cohortsOf(
  rows: readonly AnalyticsRow[],
  period: AnalyticsPeriod,
  yesterday: string,
): RetentionCohort[] {
  const weeks = new Map<string, Map<number, number>>();
  for (const { key, count } of rows) {
    const parsed = retentionKey.parse(key);
    if (parsed === undefined) continue;
    const days = weeks.get(parsed.week) ?? new Map<number, number>();
    days.set(parsed.day, count);
    weeks.set(parsed.week, days);
  }
  return [...weeks]
    .filter(([, days]) => (days.get(0) ?? 0) > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week, days]) => {
      const readers = days.get(0) ?? 0;
      const sunday = dayAfter(week, 6);
      const lastFirstDay = sunday < period.to ? sunday : period.to;
      const [day1, day7, day30] = RETENTION_DAYS.map((day) =>
        dayAfter(lastFirstDay, day) > yesterday
          ? null
          : Math.round(((days.get(day) ?? 0) / readers) * 100),
      );
      return { week, readers, day1: day1 ?? null, day7: day7 ?? null, day30: day30 ?? null };
    });
}

/** The people active on each day. */
const activeByDay = { kind: 'activeByDay' } as const;
/** The Відвідини started on each day, which the owner's digest counts too. */
export const visitsByDay = eventsByDay('visitsByDay', E.sessionStarted);
/** The seconds of the Відвідини that ended on each day. */
const secondsByDay = {
  figure: 'secondsByDay',
  kind: 'eventsByDay',
  event: E.sessionEnded,
  count: 'seconds',
} as const;
/** The Entries seen on each day. */
const seenByDay = eventsByDay('seenByDay', E.seen);

/** «Огляд». */
export const OVERVIEW: TabFigures<Tab<AnalyticsOverview>> = {
  activeByDay: figure(activeByDay, everyDay),
  visitsByDay: figure(visitsByDay, everyDay),
  medianVisitSeconds: figure({ kind: 'visitSeconds' }, (rows) =>
    Math.round(rows.find(({ key }) => key === 'median')?.count ?? 0),
  ),
  minutesByDay: figure(secondsByDay, (rows, context) =>
    everyDay(rows, context).map(({ key, count }) => ({ key, count: Math.round(count / 60) })),
  ),
  minutesPerReader: figureOf({ seconds: secondsByDay, active: activeByDay }, (rows) =>
    minutesPerReader(rows.seconds, rows.active),
  ),
  retention: figure({ kind: 'retention' }, (rows, { period, clock }) =>
    cohortsOf(rows, period, lastKyivDays(clock.now(), 2)[0] ?? ''),
  ),
  entriesPerVisit: figureOf({ seen: seenByDay, visits: visitsByDay }, ({ seen, visits }) =>
    seen.length === 0 ? null : tenthOf(sumOf(seen), sumOf(visits)),
  ),
  entriesPerVisitByDay: figureOf(
    { seen: seenByDay, visits: visitsByDay },
    ({ seen, visits }, { period }) => entriesPerVisitByDay(period, seen, visits),
  ),
  openings: figure(eventsBy('appOpenings', E.appOpened, P.entryPoint), byCount),
};
