import { compareTimesOfDay, formatTimeOfDay, parseTimeOfDay } from '../local-date';

/** The step the times between the first and the last are rounded to, in minutes. */
const ROUNDED_TO = 5;

const minutesOf = (time: string) => {
  const { hour, minute } = parseTimeOfDay(time);
  return hour * 60 + minute;
};

const timeOf = (minutes: number) =>
  formatTimeOfDay({ hour: Math.floor(minutes / 60), minute: minutes % 60 });

/**
 * The Word times of a day (ADR 0243): `count` times from `first` to `last`,
 * split evenly, the ones between rounded to 5 minutes; a time the rounding
 * puts on another is left out, so a short span brings fewer. One a day is
 * `first` alone, and so is any count while `last` is not after `first`.
 */
export function evenTimes(count: number, first: string, last: string): string[] {
  if (count < 2 || compareTimesOfDay(parseTimeOfDay(first), parseTimeOfDay(last)) >= 0) {
    return [first];
  }
  const from = minutesOf(first);
  const span = minutesOf(last) - from;
  const between = Array.from({ length: count - 2 }, (_, index) => {
    const exact = from + (span * (index + 1)) / (count - 1);
    return Math.round(exact / ROUNDED_TO) * ROUNDED_TO;
  }).filter((minutes) => minutes > from && minutes < from + span);
  return [...new Set([first, ...between.map(timeOf), last])];
}
