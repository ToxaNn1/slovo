import { joined, joinedInHogQl, KEY_SEPARATOR } from './composite-key';

/** The days after the first Visit a retention row is counted at. */
export const RETENTION_KEY_DAYS = [0, 1, 7, 30] as const;

export type RetentionKeyDay = (typeof RETENTION_KEY_DAYS)[number];

/** A first-Visit week (its Monday) and a day after the first Visit: `2026-01-05 7`. */
export interface RetentionKey {
  readonly week: string;
  readonly day: RetentionKeyDay;
}

const isDay = (day: number): day is RetentionKeyDay =>
  RETENTION_KEY_DAYS.some((known) => known === day);

export const retentionKey = {
  /** The HogQL of the key, of a first day `first` and the days `after` it. */
  hogQl: (first: string, after: string): string =>
    joinedInHogQl(`toString(toStartOfWeek(${first}, 1))`, `toString(${after})`),
  encode: ({ week, day }: RetentionKey): string => joined(week, String(day)),
  /** The week and day of a key; none for a key that is no such pair. */
  parse(key: string): RetentionKey | undefined {
    const [week = '', day = ''] = key.split(KEY_SEPARATOR);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(week) || !/^(0|1|7|30)$/.test(day)) return undefined;
    const after = Number(day);
    return isDay(after) ? { week, day: after } : undefined;
  },
};
