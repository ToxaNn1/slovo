import type { AnonymousReaderDetail } from '@slovo/contracts/admin-api';

import type { AnalyticsRow } from '../ports';
import { readerOf } from './anonymous-readers';

/** One Відвідини of a reader: when it began and how long it lasted. */
export type ReaderVisit = AnonymousReaderDetail['visitPage']['visits'][number];

/** The facts of a reader's newest event, each null when the event lacked it. */
export type ReaderDevice = NonNullable<AnonymousReaderDetail['device']>;

/** The rows of each card of a reader's page. */
export interface ReaderRows {
  readonly seen: readonly AnalyticsRow[];
  readonly visits: readonly AnalyticsRow[];
  readonly screens: readonly AnalyticsRow[];
  readonly taps: readonly AnalyticsRow[];
  readonly games: readonly AnalyticsRow[];
  readonly eventsByDay: readonly AnalyticsRow[];
  readonly device: readonly AnalyticsRow[];
  readonly variants: readonly AnalyticsRow[];
}

/** The longest Відвідини or Game counted, a day; a longer one is no measure of the app's. */
export const LONGEST_SECONDS = 24 * 60 * 60;

const COUNT = /^\d+$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A key's first word and the rest after its first space; none for a key without a space. */
function headAndRest(key: string): [string, string] | undefined {
  const at = key.indexOf(' ');
  return at <= 0 ? undefined : [key.slice(0, at), key.slice(at + 1)];
}

/** The rows the most first, then by key. */
const mostFirst = <T extends { readonly count: number }>(
  items: readonly T[],
  key: (item: T) => string,
) => [...items].sort((a, b) => b.count - a.count || key(a).localeCompare(key(b)));

function visitsOf(rows: readonly AnalyticsRow[]): ReaderVisit[] {
  return rows
    .flatMap(({ key, count }) => {
      const [ended = '', seconds = '', ...rest] = key.split(' ');
      if (rest.length > 0 || !COUNT.test(ended) || !COUNT.test(seconds)) return [];
      const visit = { began: (Number(ended) - Number(seconds)) * 1000, seconds: Number(seconds) };
      if (visit.seconds > LONGEST_SECONDS || Number.isNaN(new Date(visit.began).getTime()))
        return [];
      return Array.from({ length: Math.max(1, count) }, () => visit);
    })
    .sort((a, b) => b.began - a.began)
    .map(({ began, seconds }) => ({ beganAt: new Date(began).toISOString(), seconds }));
}

function gamesOf(rows: readonly AnalyticsRow[]): AnonymousReaderDetail['games'] {
  const modes = new Map<string, { started: number; finished: number; won: number }>();
  for (const { key, count } of rows) {
    const [mode = '', event = '', status = ''] = key.split(' ');
    if (mode === '') continue;
    const game = modes.get(mode) ?? { started: 0, finished: 0, won: 0 };
    if (event === 'gameStarted') game.started += count;
    if (event === 'gameFinished') {
      game.finished += count;
      if (status === 'won') game.won += count;
    }
    modes.set(mode, game);
  }
  return [...modes]
    .map(([mode, game]) => ({ mode, ...game }))
    .sort((a, b) => a.mode.localeCompare(b.mode));
}

const FACTS = {
  device: 'device',
  os: 'osVersion',
  app: 'appVersion',
  language: 'language',
  timeZone: 'timeZone',
  screen: 'screenSize',
} as const;

const isFact = (name: string): name is keyof typeof FACTS => Object.hasOwn(FACTS, name);

function deviceOf(rows: readonly AnalyticsRow[]): ReaderDevice | null {
  if (rows.length === 0) return null;
  const facts: ReaderDevice = {
    device: null,
    osVersion: null,
    appVersion: null,
    language: null,
    timeZone: null,
    screenSize: null,
  };
  for (const { key } of rows) {
    const [name, value] = headAndRest(key) ?? [key, ''];
    if (isFact(name) && value.trim() !== '') facts[FACTS[name]] = value;
  }
  return facts;
}

/**
 * The reader's page of the rows of its cards, with the asked page, from 1, of
 * its Відвідини; none when PostHog has no event of the reader.
 */
export function anonymousReaderOf(
  rows: ReaderRows,
  visitPage: number,
  visitPageSize: number,
): AnonymousReaderDetail | undefined {
  const head = rows.seen.map(readerOf).find((reader) => reader !== undefined);
  if (head === undefined) return undefined;
  const visits = visitsOf(rows.visits);
  const taps = rows.taps.flatMap(({ key, count }) => {
    const parts = headAndRest(key);
    return parts === undefined ? [] : [{ screen: parts[0], control: parts[1], count }];
  });
  const eventsByDay = rows.eventsByDay
    .flatMap(({ key, count }) => {
      const parts = headAndRest(key);
      return parts === undefined || !DAY.test(parts[0])
        ? []
        : [{ day: parts[0], event: parts[1], count }];
    })
    .sort((a, b) => b.day.localeCompare(a.day) || a.event.localeCompare(b.event));
  return {
    ...head,
    visitPage: {
      visits: visits.slice((visitPage - 1) * visitPageSize, visitPage * visitPageSize),
      total: visits.length,
    },
    screens: mostFirst(
      rows.screens
        .filter(({ key }) => key !== '')
        .map(({ key, count }) => ({ screen: key, count })),
      ({ screen }) => screen,
    ),
    taps: mostFirst(taps, ({ screen, control }) => `${screen} ${control}`),
    games: gamesOf(rows.games),
    eventsByDay,
    device: deviceOf(rows.device),
    variants: rows.variants
      .flatMap(({ key }) => {
        const parts = headAndRest(key);
        return parts === undefined || parts[1].trim() === ''
          ? []
          : [{ feature: parts[0], variant: parts[1] }];
      })
      .sort((a, b) => a.feature.localeCompare(b.feature)),
  };
}
