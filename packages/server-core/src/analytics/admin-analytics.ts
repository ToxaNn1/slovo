import type {
  AnalyticsPeriod,
  AnalyticsQuery,
  AnalyticsRow,
  AnswerCount,
  Authenticator,
  Clock,
  CounterStore,
  CounterTotals,
  PostHogPort,
  TopWords,
  UserRecords,
} from '../ports';
import { lastKyivDays } from '../kyiv-days';
import { createQueryQueue, type Wait } from './query-queue';
import { createSourceCache } from './source-cache';

/** How long a PostHog answer is kept before it is read again (spec #1709). */
export const POSTHOG_FRESH_FOR_MS = 10 * 60_000;
/** PostHog's query API takes 3 queries at once and 240 a minute; the backend stays under. */
const POSTHOG_CONCURRENCY = 3;
const POSTHOG_PER_MINUTE = 239;

/** «Огляд» of some Editions over a period: aggregates only. */
export interface AnalyticsOverview {
  readonly activeByDay: readonly AnalyticsRow[];
  readonly visitsByDay: readonly AnalyticsRow[];
  /** The median length of a Відвідини, in whole seconds; 0 when none. */
  readonly medianVisitSeconds: number;
  /** The whole minutes in the app on each day, from the ended Відвідини. */
  readonly minutesByDay: readonly AnalyticsRow[];
  /** The minutes in the app per active reader per day, to a tenth; none without time or readers. */
  readonly minutesPerReader: number | null;
}

/** «Аудиторія» of some Editions over a period. */
export interface AnalyticsAudience {
  readonly devices: readonly AnalyticsRow[];
  readonly appVersions: readonly AnalyticsRow[];
}

/** «Екрани» of some Editions over a period. */
export interface AnalyticsScreens {
  /** The most viewed screens, the most first, at most {@link TOP_SCREENS}. */
  readonly screens: readonly AnalyticsRow[];
  /** The most used Feature Switch screens, the most first, at most {@link TOP_SCREENS}. */
  readonly features: readonly AnalyticsRow[];
  /** The screens with the most taps of named controls, each with its most tapped controls. */
  readonly taps: readonly ScreenTaps[];
}

/** The taps of one screen: all of them, and its most tapped controls, the most first. */
export interface ScreenTaps {
  readonly screen: string;
  readonly count: number;
  /** At most {@link TOP_CONTROLS}, keyed by the control's id. */
  readonly controls: readonly AnalyticsRow[];
}

/** The Games of one Game Mode over a period. */
export interface GameModeCounts {
  readonly mode: string;
  readonly started: number;
  readonly finished: number;
  /** Started and not finished; never below 0. */
  readonly unfinished: number;
  /** The share of the finished Games won, in whole percent; none when none finished. */
  readonly wonPercent: number | null;
  /** The median length of a finished Game, in whole seconds; none when none finished. */
  readonly medianSeconds: number | null;
  /** The seconds of the finished and the abandoned Games together. */
  readonly totalSeconds: number;
  /** The seconds of the Games left before their end. */
  readonly abandonedSeconds: number;
}

/** How many screens and features the Аналітика names. */
export const TOP_SCREENS = 15;

/**
 * «Звички й поступ» of some Editions over a period. A card whose event never
 * came in the period has no rows, never a 0.
 */
export interface AnalyticsHabits {
  /** The readers of each Daily Goal chosen, `none` (no goal) first, then the smallest goal. */
  readonly dailyGoalsChosen: readonly AnalyticsRow[];
  readonly dailyGoalsMetByDay: readonly AnalyticsRow[];
  readonly streaksBrokenByDay: readonly AnalyticsRow[];
  readonly freezesUsedByDay: readonly AnalyticsRow[];
  readonly breaksStartedByDay: readonly AnalyticsRow[];
  /** The readers who reached each Level, the lowest first. */
  readonly levelsReached: readonly AnalyticsRow[];
  /** The readers who earned each Badge, the most first. */
  readonly badgesEarned: readonly AnalyticsRow[];
  readonly dailyCrosswordsByDay: readonly AnalyticsRow[];
  /** The Review answers of each mark, `known` first. */
  readonly reviewAnswers: readonly AnalyticsRow[];
  /** The Quick Question answers and the share right, in whole percent; none without answers. */
  readonly quickQuestions: { readonly answered: number; readonly rightPercent: number } | null;
  /** The times each Mood was chosen, the most first. */
  readonly moodsChosen: readonly AnalyticsRow[];
  readonly moodsUnpickedByDay: readonly AnalyticsRow[];
  readonly moodsSkippedByDay: readonly AnalyticsRow[];
}

/** How many screens the taps name, and how many controls of each. */
export const TOP_TAPPED_SCREENS = 10;
export const TOP_CONTROLS = 5;

/** How many screen and control pairs the taps read from PostHog. */
const TAP_ROWS = 500;

/** A read from PostHog, with when its oldest part was read, or that PostHog can't answer. */
export type PostHogRead<T> =
  { readonly ok: true; readonly value: T; readonly fetchedAt: Date } | { readonly ok: false };

/** How many Words of each mark the Лічильники name. */
const TOP_WORDS = 10;

/** «Вміст»: the Community Counters sums and top Words of some Editions. */
export interface AnalyticsContent {
  readonly totals: CounterTotals;
  readonly top: TopWords;
}

/**
 * How many people read the Editions (ADR 0163): the Accounts, of every
 * Edition; the people active on the newest day of the period beyond them, a
 * lower estimate, none while PostHog can't answer; the switch-offs of
 * anonymous statistics over the period.
 */
export interface ReaderCounts {
  readonly registered: number;
  readonly unregisteredAtLeast: number | null;
  readonly statisticsOff: number;
  /** The Accounts with Sync records in the Editions, which follows the Edition filter. */
  readonly syncing: number;
}

/**
 * The admin's Аналітика reads (ADR 0088), one per tab, each running only the
 * queries of its own cards: PostHog through a cache and a queue, the Counters
 * from the store.
 */
export interface AdminAnalytics {
  overview(
    editionIds: readonly string[],
    period: AnalyticsPeriod,
  ): Promise<PostHogRead<AnalyticsOverview>>;
  audience(
    editionIds: readonly string[],
    period: AnalyticsPeriod,
  ): Promise<PostHogRead<AnalyticsAudience>>;
  /** The Games of each Game Mode, the most started first. */
  games(
    editionIds: readonly string[],
    period: AnalyticsPeriod,
  ): Promise<PostHogRead<readonly GameModeCounts[]>>;
  screens(
    editionIds: readonly string[],
    period: AnalyticsPeriod,
  ): Promise<PostHogRead<AnalyticsScreens>>;
  habits(
    editionIds: readonly string[],
    period: AnalyticsPeriod,
  ): Promise<PostHogRead<AnalyticsHabits>>;
  /** People active in each Variant of an A/B Feature Switch. */
  variants(
    editionIds: readonly string[],
    feature: string,
  ): Promise<PostHogRead<readonly AnalyticsRow[]>>;
  content(editionIds: readonly string[]): Promise<AnalyticsContent>;
  /** The questionnaire answers counted, for «Онбординг і налаштування». */
  onboarding(editionIds: readonly string[]): Promise<readonly AnswerCount[]>;
  readers(editionIds: readonly string[], period: AnalyticsPeriod): Promise<ReaderCounts>;
}

/** PostHog answered that it can't answer now. */
class Unavailable extends Error {}

export function createAdminAnalytics({
  posthog,
  counters,
  accounts,
  records,
  clock,
  wait,
}: {
  posthog: PostHogPort;
  counters: CounterStore;
  accounts: Pick<Authenticator, 'accountCount'>;
  records: Pick<UserRecords, 'accountsWithRecords'>;
  clock: Clock;
  /** How the queue waits out PostHog's minute budget. */
  wait: Wait;
}): AdminAnalytics {
  const queue = createQueryQueue({
    clock,
    wait,
    concurrency: POSTHOG_CONCURRENCY,
    perMinute: POSTHOG_PER_MINUTE,
  });
  const cache = createSourceCache<readonly AnalyticsRow[]>({
    clock,
    freshForMs: POSTHOG_FRESH_FOR_MS,
  });

  const read = (query: AnalyticsQuery) =>
    cache.read(JSON.stringify({ ...query, editionIds: [...query.editionIds].sort() }), async () => {
      const answer = await queue.run(() => posthog.query(query));
      if (!answer.ok) throw new Unavailable();
      return answer.rows;
    });

  /**
   * Answers what the body builds from its reads, with when the oldest of them
   * was read, or that PostHog can't answer when one of them can't.
   */
  async function guarded<T>(
    body: (rows: (query: AnalyticsQuery) => Promise<readonly AnalyticsRow[]>) => Promise<T>,
  ): Promise<PostHogRead<T>> {
    const times: number[] = [];
    const rows = async (query: AnalyticsQuery) => {
      const { value, fetchedAt } = await read(query);
      times.push(fetchedAt.getTime());
      return value;
    };
    try {
      const value = await body(rows);
      return { ok: true, value, fetchedAt: new Date(Math.min(...times)) };
    } catch (error) {
      if (error instanceof Unavailable) return { ok: false };
      throw error;
    }
  }

  return {
    overview: (editionIds, period) =>
      guarded(async (rows) => {
        const over = { editionIds, period };
        const [activeByDay, visitsByDay, visitSeconds, secondsByDay] = await Promise.all([
          rows({ kind: 'activeByDay', ...over }),
          rows({ kind: 'visitsByDay', ...over }),
          rows({ kind: 'visitSeconds', ...over }),
          rows({ kind: 'secondsByDay', ...over }),
        ]);
        const median = visitSeconds.find(({ key }) => key === 'median')?.count ?? 0;
        return {
          activeByDay: everyDayOf(period, activeByDay),
          visitsByDay: everyDayOf(period, visitsByDay),
          medianVisitSeconds: Math.round(median),
          minutesByDay: everyDayOf(period, secondsByDay).map(({ key, count }) => ({
            key,
            count: Math.round(count / 60),
          })),
          minutesPerReader: minutesPerReader(secondsByDay, activeByDay),
        };
      }),

    audience: (editionIds, period) =>
      guarded(async (rows) => {
        const [devices, appVersions] = await Promise.all([
          rows({ kind: 'devices', editionIds, period }),
          rows({ kind: 'appVersions', editionIds, period }),
        ]);
        return { devices, appVersions };
      }),

    games: (editionIds, period) =>
      guarded(async (rows) => {
        const over = { editionIds, period };
        const [started, finished, won, medians, totals, abandoned] = await Promise.all([
          rows({ kind: 'gamesStarted', ...over }),
          rows({ kind: 'gamesFinished', ...over }),
          rows({ kind: 'gamesWon', ...over }),
          rows({ kind: 'gameMedianSeconds', ...over }),
          rows({ kind: 'gameTotalSeconds', ...over }),
          rows({ kind: 'gameAbandonedSeconds', ...over }),
        ]);
        return gamesOf({ started, finished, won, medians, totals, abandoned });
      }),

    screens: (editionIds, period) =>
      guarded(async (rows) => {
        const over = { editionIds, period };
        const [screens, features, taps] = await Promise.all([
          rows({ kind: 'screens', ...over, limit: TOP_SCREENS }),
          rows({ kind: 'features', ...over, limit: TOP_SCREENS }),
          rows({ kind: 'taps', ...over, limit: TAP_ROWS }),
        ]);
        return { screens: mostFirst(screens), features: mostFirst(features), taps: tapsOf(taps) };
      }),

    habits: (editionIds, period) =>
      guarded(async (rows) => {
        const over = { editionIds, period };
        const [
          dailyGoalsChosen,
          dailyGoalsMetByDay,
          streaksBrokenByDay,
          freezesUsedByDay,
          breaksStartedByDay,
          levelsReached,
          badgesEarned,
          dailyCrosswordsByDay,
          reviewAnswers,
          quickQuestionAnswers,
          moodsChosen,
          moodsUnpickedByDay,
          moodsSkippedByDay,
        ] = await Promise.all([
          rows({ kind: 'dailyGoalsChosen', ...over }),
          rows({ kind: 'dailyGoalsMetByDay', ...over }),
          rows({ kind: 'streaksBrokenByDay', ...over }),
          rows({ kind: 'freezesUsedByDay', ...over }),
          rows({ kind: 'breaksStartedByDay', ...over }),
          rows({ kind: 'levelsReached', ...over }),
          rows({ kind: 'badgesEarned', ...over }),
          rows({ kind: 'dailyCrosswordsByDay', ...over }),
          rows({ kind: 'reviewAnswers', ...over }),
          rows({ kind: 'quickQuestionAnswers', ...over }),
          rows({ kind: 'moodsChosen', ...over }),
          rows({ kind: 'moodsUnpickedByDay', ...over }),
          rows({ kind: 'moodsSkippedByDay', ...over }),
        ]);
        return {
          dailyGoalsChosen: byNumber(dailyGoalsChosen),
          dailyGoalsMetByDay: everyDayOf(period, dailyGoalsMetByDay),
          streaksBrokenByDay: everyDayOf(period, streaksBrokenByDay),
          freezesUsedByDay: everyDayOf(period, freezesUsedByDay),
          breaksStartedByDay: everyDayOf(period, breaksStartedByDay),
          levelsReached: byNumber(levelsReached),
          badgesEarned: mostFirstOf(badgesEarned),
          dailyCrosswordsByDay: everyDayOf(period, dailyCrosswordsByDay),
          reviewAnswers: [...reviewAnswers].sort((a, b) => a.key.localeCompare(b.key)),
          quickQuestions: quickQuestionsOf(quickQuestionAnswers),
          moodsChosen: mostFirstOf(moodsChosen),
          moodsUnpickedByDay: everyDayOf(period, moodsUnpickedByDay),
          moodsSkippedByDay: everyDayOf(period, moodsSkippedByDay),
        };
      }),

    variants: (editionIds, feature) =>
      guarded((rows) => rows({ kind: 'variants', editionIds, feature })),

    async content(editionIds) {
      const [totals, top] = await Promise.all([
        counters.totals(editionIds),
        counters.topWords(editionIds, TOP_WORDS),
      ]);
      return { totals, top };
    },

    onboarding: (editionIds) => counters.answers(editionIds),

    async readers(editionIds, period) {
      const [registered, active, statisticsOff, syncing] = await Promise.all([
        accounts.accountCount(),
        // Yesterday, the last full Kyiv day, whatever the period: today has
        // only begun. A day with no row had no one active.
        guarded(async (rows) => {
          const [yesterday = ''] = lastKyivDays(clock.now(), 2);
          const day = { from: yesterday, to: yesterday };
          const days = await rows({ kind: 'activeByDay', editionIds, period: day });
          return days.find(({ key }) => key === yesterday)?.count ?? 0;
        }),
        counters.statisticsOffs(editionIds, period),
        records.accountsWithRecords(editionIds),
      ]);
      return {
        registered,
        unregisteredAtLeast: active.ok ? Math.max(0, active.value - registered) : null,
        statisticsOff,
        syncing,
      };
    },
  };
}

/**
 * A chart by day over every day of the period, oldest first, a day without a
 * row as 0: PostHog answers only the days with events. No day while it
 * answers none, which the admin shows as «Немає даних».
 */
function everyDayOf(period: AnalyticsPeriod, rows: readonly AnalyticsRow[]): AnalyticsRow[] {
  if (rows.length === 0) return [];
  const counts = new Map(rows.map(({ key, count }) => [key, count]));
  const days: AnalyticsRow[] = [];
  const day = new Date(`${period.from}T00:00:00Z`);
  for (let key = period.from; key <= period.to; key = day.toISOString().slice(0, 10)) {
    days.push({ key, count: counts.get(key) ?? 0 });
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return days;
}

const sumOf = (rows: readonly AnalyticsRow[]) => rows.reduce((sum, { count }) => sum + count, 0);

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

/** The Games of each mode any of the reads names, the most started first. */
function gamesOf(reads: {
  started: readonly AnalyticsRow[];
  finished: readonly AnalyticsRow[];
  won: readonly AnalyticsRow[];
  medians: readonly AnalyticsRow[];
  totals: readonly AnalyticsRow[];
  abandoned: readonly AnalyticsRow[];
}): GameModeCounts[] {
  const of = (rows: readonly AnalyticsRow[]) => new Map(rows.map(({ key, count }) => [key, count]));
  const started = of(reads.started);
  const finished = of(reads.finished);
  const won = of(reads.won);
  const medians = of(reads.medians);
  const totals = of(reads.totals);
  const abandoned = of(reads.abandoned);
  const modes = new Set([...started.keys(), ...finished.keys(), ...abandoned.keys()]);
  return [...modes]
    .map((mode) => {
      const begun = started.get(mode) ?? 0;
      const ended = finished.get(mode) ?? 0;
      const median = medians.get(mode);
      const finishedSeconds = Math.round(totals.get(mode) ?? 0);
      const abandonedSeconds = Math.round(abandoned.get(mode) ?? 0);
      return {
        mode,
        started: begun,
        finished: ended,
        unfinished: Math.max(0, begun - ended),
        wonPercent: ended === 0 ? null : Math.round(((won.get(mode) ?? 0) / ended) * 100),
        medianSeconds: ended === 0 || median === undefined ? null : Math.round(median),
        totalSeconds: finishedSeconds + abandonedSeconds,
        abandonedSeconds,
      };
    })
    .sort((a, b) => b.started - a.started || a.mode.localeCompare(b.mode));
}

/** The rows the most first, at most {@link TOP_SCREENS}. */
const mostFirst = (rows: readonly AnalyticsRow[]) =>
  [...rows].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key)).slice(0, TOP_SCREENS);

/**
 * The taps of each screen from the rows of screen and control pairs: the
 * screens with the most taps first, each with its most tapped controls. A row
 * whose key holds no control is no tap and is dropped.
 */
function tapsOf(rows: readonly AnalyticsRow[]): ScreenTaps[] {
  const screens = new Map<string, AnalyticsRow[]>();
  for (const { key, count } of rows) {
    const space = key.indexOf(' ');
    if (space <= 0 || space === key.length - 1) continue;
    const screen = key.slice(0, space);
    const controls = screens.get(screen) ?? [];
    controls.push({ key: key.slice(space + 1), count });
    screens.set(screen, controls);
  }
  return [...screens]
    .map(([screen, controls]) => ({
      screen,
      count: sumOf(controls),
      controls: [...controls]
        .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
        .slice(0, TOP_CONTROLS),
    }))
    .sort((a, b) => b.count - a.count || a.screen.localeCompare(b.screen))
    .slice(0, TOP_TAPPED_SCREENS);
}

/** The rows the most first, all of them. */
const mostFirstOf = (rows: readonly AnalyticsRow[]) =>
  [...rows].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));

/** The rows by their number key, the smallest first; a key that is no number (`none`) before them. */
function byNumber(rows: readonly AnalyticsRow[]): AnalyticsRow[] {
  const numberOf = (key: string) => {
    const value = Number(key);
    return key === '' || Number.isNaN(value) ? -Infinity : value;
  };
  return [...rows].sort((a, b) => numberOf(a.key) - numberOf(b.key) || a.key.localeCompare(b.key));
}

/** The Quick Question answers and the share right, from the rows of `true` and `false`. */
function quickQuestionsOf(
  rows: readonly AnalyticsRow[],
): { answered: number; rightPercent: number } | null {
  const answered = sumOf(rows);
  if (answered === 0) return null;
  const right = rows.find(({ key }) => key === 'true')?.count ?? 0;
  return { answered, rightPercent: Math.round((right / answered) * 100) };
}
