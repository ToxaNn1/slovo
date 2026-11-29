import { z } from 'zod';

import { TextSchema } from '../shared';
import { templateOf } from './shared';

/** The month names every date of the app takes, in one place. */
export const DatesStringsSchema = z.strictObject({
  /** The month names as a date takes them, e.g. «27 жовтня», January first. */
  months: z.array(TextSchema).length(12),
  /** A date alone where space is tight, «26.11». Takes `{day}` and `{month}`, as `dateParts` writes them `tight`. */
  tight: templateOf('day', 'month'),
  /** The short weekday names as a date takes them, e.g. «пн, 2 листопада», Monday first. */
  weekdays: z.array(TextSchema).length(7),
});

/** The month names of an Edition, as `dateParts` writes a date with them. */
export type DatesStrings = z.infer<typeof DatesStringsSchema>;

/**
 * How much room a date has where it is shown: `full` writes the month's name,
 * «26 листопада», wherever the text has room; `tight` writes digits alone,
 * «26.11», where space is tight (a kicker, a narrow column, a range).
 */
export type DateRoom = 'full' | 'tight';

const twoDigits = (value: number) => String(value).padStart(2, '0');

/**
 * The one way the app writes a date (owner, 29.11): the `{day}`, `{month}`
 * and `{year}` of a date template, in the Edition's words. A `full` date
 * gives the day's number and the month's name, «26» and «листопада»; a
 * `tight` one gives two digits each, «26» and «11», for a template such as
 * `{day}.{month}`. The template keeps the Edition's word order.
 */
export function dateParts(
  dates: Pick<DatesStrings, 'months'>,
  date: { readonly day: number; readonly month: number; readonly year?: number },
  room: DateRoom,
): { day: string; month: string; year: string } {
  const year = date.year === undefined ? '' : String(date.year);
  if (room === 'tight') return { day: twoDigits(date.day), month: twoDigits(date.month), year };
  return { day: String(date.day), month: dates.months[date.month - 1] ?? '', year };
}
