/** Kyiv calendar days: the dates the admin's charts and the money count by. */

/** A calendar day: its year, month (1–12) and day of the month. */
export interface Day {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

const KYIV_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Kyiv',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function kyivDayOf(at: Date): Day {
  const [year, month, day] = KYIV_DAY.format(at).split('-').map(Number);
  return { year: year ?? 1970, month: month ?? 1, day: day ?? 1 };
}

export const isoOf = ({ year, month, day }: Day) =>
  `${String(year)}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

/** The Kyiv day `YYYY-MM-DD` of the time. */
export const kyivDateOf = (at: Date): string => isoOf(kyivDayOf(at));

/** A count on one Kyiv day `YYYY-MM-DD`. */
export interface DayCount {
  readonly date: string;
  readonly count: number;
}

/** The last `days` Kyiv days `YYYY-MM-DD` to `now`'s, oldest first, today last. */
export function lastKyivDays(now: Date, days: number): string[] {
  const [year = 1970, month = 1, day = 1] = kyivDateOf(now).split('-').map(Number);
  return Array.from({ length: days }, (_, index) =>
    new Date(Date.UTC(year, month - 1, day - (days - 1 - index))).toISOString().slice(0, 10),
  );
}

/** The moments on each of the last `days` Kyiv days to `now`'s, oldest first, today last. */
export function countPerKyivDay(moments: readonly Date[], now: Date, days: number): DayCount[] {
  const dates = moments.map(kyivDateOf);
  return lastKyivDays(now, days).map((date) => ({
    date,
    count: dates.filter((kept) => kept === date).length,
  }));
}

/** A moment safely before the first of the last `days` Kyiv days to `now`'s. */
export const kyivDaysSince = (now: Date, days: number): Date =>
  new Date(now.getTime() - (days + 1) * 24 * 60 * 60 * 1000);
