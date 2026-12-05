import {
  ANONYMOUS_READER_VISITS_PAGE_SIZE,
  ANONYMOUS_READERS_PAGE_SIZE,
  COLLECTION_LINKS_PAGE_SIZE,
  FAVORITES_ADDS_PER_WEEK,
  SNAPSHOT_BANDS,
  type SnapshotNumber,
} from '@slovo/contracts/admin-api';
import type {
  AnalyticsPeriod,
  AnalyticsQuery,
  AnalyticsRow,
  AnswerCount,
  Authenticator,
  Clock,
  CollectionLinkRow,
  CollectionLinkStore,
  CounterStore,
  CounterTotals,
  PostHogPort,
  TopEntries,
  TopWords,
  UserRecords,
  WeekAdds,
  WordNotFound,
} from '../ports';
import { isoWeekOf } from '../counters/iso-week';
import { lastKyivDays } from '../kyiv-days';
import { anonymousReaderOf, type AnonymousReaderDetail } from './anonymous-reader';
import { anonymousReadersOf, type AnonymousReadersPage } from './anonymous-readers';
import { createQueryQueue, type Wait } from './query-queue';
import { createSourceCache } from './source-cache';
import {
  funnelOf,
  notificationHoursOf,
  npsOf,
  settingsOf,
  SETTING_ROWS,
  type OnboardingChoices,
} from './onboarding-choices';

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
  /** The first-Visit weeks of the period, oldest first; none while no Відвідини started. */
  readonly retention: readonly RetentionCohort[];
  /**
   * The Entries seen per Відвідини, to a tenth: events carry no Visit id, so
   * it is the Entries seen over the Відвідини started. None while no Entry was seen.
   */
  readonly entriesPerVisit: number | null;
  /** The same on every day of the period, a day without Відвідини as 0; none while no Entry was seen. */
  readonly entriesPerVisitByDay: readonly DayAverage[];
  /** The openings of the app by entry point, the most first; none while the event never came. */
  readonly openings: readonly AnalyticsRow[];
}

/** The readers whose first Відвідини was in one week, and the share of them active later. */
export interface RetentionCohort {
  /** The week's Monday. */
  readonly week: string;
  readonly readers: number;
  /** The share active on that day after their first Відвідини, in whole percent; none before every reader reached it. */
  readonly day1: number | null;
  readonly day7: number | null;
  readonly day30: number | null;
}

/** An average of one day. */
export interface DayAverage {
  readonly key: string;
  readonly average: number;
}

/** «Аудиторія» of some Editions over a period. */
export interface AnalyticsAudience {
  readonly devices: readonly AnalyticsRow[];
  readonly appVersions: readonly AnalyticsRow[];
  /** The readers of each language, time zone, OS version and screen size, the most first. */
  readonly languages: readonly AnalyticsRow[];
  readonly timeZones: readonly AnalyticsRow[];
  readonly osVersions: readonly AnalyticsRow[];
  readonly screenSizes: readonly AnalyticsRow[];
  /** The readers who signed in by each Sign-in method, the most first. */
  readonly signIns: readonly AnalyticsRow[];
  /** Of the readers who answered the notification permission, how many allowed; none when none answered. */
  readonly notificationPermission: NotificationPermission | null;
  /** The notifications opened, by kind, the most first. */
  readonly notificationsOpened: readonly AnalyticsRow[];
}

/** The readers who answered the notification permission, and those of them who allowed it. */
export interface NotificationPermission {
  readonly allowed: number;
  readonly answered: number;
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

/** The Known and Unknown marks of one Rarity, Category or Entry kind. */
export interface MarkCounts {
  /** The Rarity, the Category id or the Entry kind; empty for an Entry without it. */
  readonly key: string;
  readonly known: number;
  readonly unknown: number;
  /** The share of the marks that are Known, in whole percent. */
  readonly knownPercent: number;
}

/**
 * How readers mark, use and share Entries on «Вміст» over a period: counts of
 * events only. A card with no event in the period has no row.
 */
export interface AnalyticsContentUse {
  /** By Rarity, the lowest first, an Entry without a Rarity last. */
  readonly marksByRarity: readonly MarkCounts[];
  /** By Category id, the most marked first. */
  readonly marksByCategory: readonly MarkCounts[];
  /** By Entry kind, the most marked first. */
  readonly marksByEntryKind: readonly MarkCounts[];
  /** By Entry kind, the most first. */
  readonly pronunciations: readonly AnalyticsRow[];
  /** By the Narrator Voice's id, the most first; a play sent without its voice left out. */
  readonly pronunciationsByNarratorVoice: readonly AnalyticsRow[];
  readonly historyOpens: readonly AnalyticsRow[];
  readonly favoritesAdded: readonly AnalyticsRow[];
  readonly favoritesRemoved: readonly AnalyticsRow[];
  /** The Share Cards shared, by card kind, the most first. */
  readonly shares: readonly AnalyticsRow[];
  /** The searches with no result, by query length, the shortest first. */
  readonly searchesWithoutResult: readonly AnalyticsRow[];
}

/** How many screens and features the Аналітика names. */
const TOP_SCREENS = 15;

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
  /** The Solve time of the Daily Crosswords solved; none while none was solved with one. */
  readonly dailyCrosswordTime: DailyCrosswordTime | null;
  /** The Review answers of each mark, `known` first. */
  readonly reviewAnswers: readonly AnalyticsRow[];
  /** The Quick Question answers and the share right, in whole percent; none without answers. */
  readonly quickQuestions: { readonly answered: number; readonly rightPercent: number } | null;
  /** The times each Mood was chosen, the most first. */
  readonly moodsChosen: readonly AnalyticsRow[];
  readonly moodsUnpickedByDay: readonly AnalyticsRow[];
  readonly moodsSkippedByDay: readonly AnalyticsRow[];
}

/**
 * The weekly snapshots on «Звички й поступ»: the readers by fixed band of each
 * number, from each reader's newest snapshot in the period. A number no
 * snapshot came with has no rows, never a 0.
 */
export type AnalyticsSnapshots = Readonly<Record<SnapshotNumber, readonly AnalyticsRow[]>>;
/** The median Solve time of the Daily Crosswords solved and its spread, the middle half, in whole seconds. */
export interface DailyCrosswordTime {
  readonly solves: number;
  readonly medianSeconds: number;
  readonly lowerSeconds: number;
  readonly upperSeconds: number;
}

/** How many screens the taps name, and how many controls of each. */
const TOP_TAPPED_SCREENS = 10;
const TOP_CONTROLS = 5;

/** How many screen and control pairs the taps read from PostHog. */
const TAP_ROWS = 500;

/** The most rows a card of one reader's page reads from PostHog. */
const READER_ROWS = 10_000;

/** A read from PostHog, with when its oldest part was read, or that PostHog can't answer. */
export type PostHogRead<T> =
  { readonly ok: true; readonly value: T; readonly fetchedAt: Date } | { readonly ok: false };

/** How many Words of each mark the Лічильники name. */
const TOP_WORDS = 10;

/** How many words Search found nothing for «Вміст» names. */
const WORDS_NOT_FOUND = 100;

/** How many Entries of each use, and how many hardest Words, «Вміст» names. */
const TOP_ENTRIES = 10;

/** The Game answers a Word needs in the period to be among the hardest. */
const HARDEST_MIN_ANSWERS = 10;

/** A Word among the hardest in Games: its answers and the share right, in whole percent. */
export interface HardWord {
  readonly entryId: string;
  readonly lemma: string;
  readonly right: number;
  readonly wrong: number;
  readonly rightPercent: number;
}

/** «Вміст»: the Community Counters sums and top Words of some Editions, over a period. */
export interface AnalyticsContent {
  readonly totals: CounterTotals;
  readonly top: TopWords;
  /** The Entries most seen, listened to and shared. */
  readonly entries: TopEntries;
  /** The Words hardest in Games, the lowest share of right answers first. */
  readonly hardest: readonly HardWord[];
  /** The first Kyiv day counted by day; none before any was. */
  readonly countedFrom: string | undefined;
}

/** «Онбординг і налаштування»: the questionnaire answers of some Editions, over a period. */
export interface AnalyticsOnboarding {
  readonly answers: readonly AnswerCount[];
  /** The first Kyiv day counted by day; none before any was. */
  readonly countedFrom: string | undefined;
}

/** One page of the Collection Links, newest first, with how many there are in all. */
export interface CollectionLinksRead {
  readonly links: readonly CollectionLinkRow[];
  readonly total: number;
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
  /** The readers by band of each number of the weekly snapshot, on «Звички й поступ». */
  snapshots(
    editionIds: readonly string[],
    period: AnalyticsPeriod,
  ): Promise<PostHogRead<AnalyticsSnapshots>>;
  /** People active in each Variant of an A/B Feature Switch. */
  variants(
    editionIds: readonly string[],
    feature: string,
  ): Promise<PostHogRead<readonly AnalyticsRow[]>>;
  /** How readers mark, use and share Entries, for «Вміст». */
  contentUse(
    editionIds: readonly string[],
    period: AnalyticsPeriod,
  ): Promise<PostHogRead<AnalyticsContentUse>>;
  content(editionIds: readonly string[], period: AnalyticsPeriod): Promise<AnalyticsContent>;
  /** The onboarding funnel, the settings chosen and the NPS, for «Онбординг і налаштування». */
  onboardingChoices(
    editionIds: readonly string[],
    period: AnalyticsPeriod,
  ): Promise<PostHogRead<OnboardingChoices>>;
  /** The questionnaire answers counted, for «Онбординг і налаштування». */
  onboarding(editionIds: readonly string[], period: AnalyticsPeriod): Promise<AnalyticsOnboarding>;
  readers(editionIds: readonly string[], period: AnalyticsPeriod): Promise<ReaderCounts>;
  /** The Words most added to Favorites in each ISO week that meets the period, the newest week first. */
  favoritesAdds(
    editionIds: readonly string[],
    period: AnalyticsPeriod,
  ): Promise<readonly WeekAdds[]>;
  /** The page, from 1, of the Collection Links, newest first. */
  collectionLinks(editionIds: readonly string[], page: number): Promise<CollectionLinksRead>;
  /** The words Search found nothing for in the period, the most first, for «Вміст». */
  searchNotFound(
    editionIds: readonly string[],
    period: AnalyticsPeriod,
  ): Promise<readonly WordNotFound[]>;
  /** The page, from 1, of the readers PostHog keeps by their Install id, newest last seen first, for Безпека. */
  anonymousReaders(
    editionIds: readonly string[],
    page: number,
  ): Promise<PostHogRead<AnonymousReadersPage>>;
  /**
   * One reader's page by the Install id, with the page, from 1, of its
   * Відвідини and the Variant it is in of each A/B feature, for Безпека; none
   * when PostHog has no event of the reader.
   */
  anonymousReader(
    editionIds: readonly string[],
    installId: string,
    features: readonly string[],
    visitPage: number,
  ): Promise<PostHogRead<AnonymousReaderDetail | undefined>>;
}

/** PostHog answered that it can't answer now. */
class Unavailable extends Error {}

export function createAdminAnalytics({
  posthog,
  counters,
  links,
  accounts,
  records,
  clock,
  wait,
}: {
  posthog: PostHogPort;
  counters: CounterStore;
  links: Pick<CollectionLinkStore, 'page'>;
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
        const [
          activeByDay,
          visitsByDay,
          visitSeconds,
          secondsByDay,
          retention,
          seenByDay,
          openings,
        ] = await Promise.all([
          rows({ kind: 'activeByDay', ...over }),
          rows({ kind: 'visitsByDay', ...over }),
          rows({ kind: 'visitSeconds', ...over }),
          rows({ kind: 'secondsByDay', ...over }),
          rows({ kind: 'retention', ...over }),
          rows({ kind: 'seenByDay', ...over }),
          rows({ kind: 'appOpenings', ...over }),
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
          retention: cohortsOf(retention, period, lastKyivDays(clock.now(), 2)[0] ?? ''),
          entriesPerVisit:
            seenByDay.length === 0 ? null : tenthOf(sumOf(seenByDay), sumOf(visitsByDay)),
          entriesPerVisitByDay: entriesPerVisitByDay(period, seenByDay, visitsByDay),
          openings: byCount(openings),
        };
      }),

    audience: (editionIds, period) =>
      guarded(async (rows) => {
        const [devices, appVersions] = await Promise.all([
          rows({ kind: 'devices', editionIds, period }),
          rows({ kind: 'appVersions', editionIds, period }),
        ]);
        const over = { editionIds, period };
        const [
          languages,
          timeZones,
          osVersions,
          screenSizes,
          signIns,
          permission,
          notificationsOpened,
        ] = await Promise.all([
          rows({ kind: 'languages', ...over }),
          rows({ kind: 'timeZones', ...over }),
          rows({ kind: 'osVersions', ...over }),
          rows({ kind: 'screenSizes', ...over }),
          rows({ kind: 'signIns', ...over }),
          rows({ kind: 'notificationPermission', ...over }),
          rows({ kind: 'notificationsOpened', ...over }),
        ]);
        return {
          devices,
          appVersions,
          languages: byCount(languages),
          timeZones: byCount(timeZones),
          osVersions: byCount(osVersions),
          screenSizes: byCount(screenSizes),
          signIns: byCount(signIns),
          notificationPermission: notificationPermissionOf(permission),
          notificationsOpened: byCount(notificationsOpened),
        };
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
          dailyCrosswordSeconds,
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
          rows({ kind: 'dailyCrosswordSeconds', ...over }),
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
          dailyCrosswordTime: dailyCrosswordTimeOf(dailyCrosswordSeconds),
          reviewAnswers: [...reviewAnswers].sort((a, b) => a.key.localeCompare(b.key)),
          quickQuestions: quickQuestionsOf(quickQuestionAnswers),
          moodsChosen: mostFirstOf(moodsChosen),
          moodsUnpickedByDay: everyDayOf(period, moodsUnpickedByDay),
          moodsSkippedByDay: everyDayOf(period, moodsSkippedByDay),
        };
      }),

    snapshots: (editionIds, period) =>
      guarded(async (rows) => {
        const over = { editionIds, period };
        const [streak, level, favorites, collections, known] = await Promise.all([
          rows({ kind: 'snapshotStreak', ...over }),
          rows({ kind: 'snapshotLevel', ...over }),
          rows({ kind: 'snapshotFavorites', ...over }),
          rows({ kind: 'snapshotCollections', ...over }),
          rows({ kind: 'snapshotKnown', ...over }),
        ]);
        return {
          streak: bandsOf(SNAPSHOT_BANDS.streak, streak),
          level: bandsOf(SNAPSHOT_BANDS.level, level),
          favorites: bandsOf(SNAPSHOT_BANDS.favorites, favorites),
          collections: bandsOf(SNAPSHOT_BANDS.collections, collections),
          known: bandsOf(SNAPSHOT_BANDS.known, known),
        };
      }),

    variants: (editionIds, feature) =>
      guarded((rows) => rows({ kind: 'variants', editionIds, feature })),

    contentUse: (editionIds, period) =>
      guarded(async (rows) => {
        const over = { editionIds, period };
        const [
          byRarity,
          byCategory,
          byEntryKind,
          pronunciations,
          historyOpens,
          favoritesAdded,
          favoritesRemoved,
          shares,
          searches,
          byNarratorVoice,
        ] = await Promise.all([
          rows({ kind: 'marksByRarity', ...over }),
          rows({ kind: 'marksByCategory', ...over }),
          rows({ kind: 'marksByEntryKind', ...over }),
          rows({ kind: 'pronunciationsByEntryKind', ...over }),
          rows({ kind: 'historyOpensByEntryKind', ...over }),
          rows({ kind: 'favoritesAddedByEntryKind', ...over }),
          rows({ kind: 'favoritesRemovedByEntryKind', ...over }),
          rows({ kind: 'sharesByCard', ...over }),
          rows({ kind: 'searchesWithoutResultByLength', ...over }),
          rows({ kind: 'pronunciationsByNarratorVoice', ...over }),
        ]);
        const total = ({ known, unknown }: MarkCounts) => known + unknown;
        return {
          marksByRarity: marksOf(byRarity).sort(
            (a, b) => Number(a.key === '') - Number(b.key === '') || a.key.localeCompare(b.key),
          ),
          marksByCategory: marksOf(byCategory).sort(
            (a, b) => total(b) - total(a) || a.key.localeCompare(b.key),
          ),
          marksByEntryKind: marksOf(byEntryKind).sort(
            (a, b) => total(b) - total(a) || a.key.localeCompare(b.key),
          ),
          pronunciations: mostOf(pronunciations),
          pronunciationsByNarratorVoice: mostOf(byNarratorVoice.filter(({ key }) => key !== '')),
          historyOpens: mostOf(historyOpens),
          favoritesAdded: mostOf(favoritesAdded),
          favoritesRemoved: mostOf(favoritesRemoved),
          shares: mostOf(shares),
          searchesWithoutResult: [...searches].sort((a, b) => Number(a.key) - Number(b.key)),
        };
      }),

    async content(editionIds, period) {
      const [totals, top, entries, answers, countedFrom] = await Promise.all([
        counters.totals(editionIds, period),
        counters.topWords(editionIds, period, TOP_WORDS),
        counters.topEntries(editionIds, period, TOP_ENTRIES),
        counters.gameAnswers(editionIds, period, HARDEST_MIN_ANSWERS, TOP_ENTRIES),
        counters.countedFrom(editionIds, 'counters'),
      ]);
      const hardest = answers.map((word) => ({
        ...word,
        rightPercent: Math.round((100 * word.right) / (word.right + word.wrong)),
      }));
      return { totals, top, entries, hardest, countedFrom };
    },

    onboardingChoices: (editionIds, period) =>
      guarded(async (rows) => {
        const over = { editionIds, period };
        const [steps, finished, settings, nps, hours] = await Promise.all([
          rows({ kind: 'onboardingSteps', ...over }),
          rows({ kind: 'onboardingFinished', ...over }),
          rows({ kind: 'settingChoices', ...over, limit: SETTING_ROWS }),
          rows({ kind: 'npsScores', ...over }),
          rows({ kind: 'notificationHours', ...over }),
        ]);
        return {
          funnel: funnelOf(steps, finished),
          settings: settingsOf(settings),
          nps: npsOf(nps),
          notificationHours: notificationHoursOf(hours),
        };
      }),

    async onboarding(editionIds, period) {
      const [answers, countedFrom] = await Promise.all([
        counters.answers(editionIds, period),
        counters.countedFrom(editionIds, 'answers'),
      ]);
      return { answers, countedFrom };
    },

    searchNotFound: (editionIds, period) =>
      counters.searchNotFound(editionIds, period, WORDS_NOT_FOUND),

    favoritesAdds: (editionIds, { from, to }) =>
      counters.weeklyAdds(
        editionIds,
        isoWeekOf(new Date(`${from}T00:00:00Z`)),
        isoWeekOf(new Date(`${to}T00:00:00Z`)),
        FAVORITES_ADDS_PER_WEEK,
      ),

    collectionLinks: (editionIds, page) =>
      links.page(editionIds, (page - 1) * COLLECTION_LINKS_PAGE_SIZE, COLLECTION_LINKS_PAGE_SIZE),

    anonymousReaders: (editionIds, page) =>
      guarded(async (rows) =>
        anonymousReadersOf(
          await rows({ kind: 'anonymousReaders', editionIds }),
          page,
          ANONYMOUS_READERS_PAGE_SIZE,
        ),
      ),

    anonymousReader: (editionIds, installId, features, visitPage) =>
      guarded(async (rows) => {
        const reader = { editionIds, installId };
        const seen = await rows({ kind: 'readerSeen', ...reader, limit: 1 });
        if (seen.length === 0) return undefined;
        const [visits, screens, taps, games, eventsByDay, device, variants] = await Promise.all([
          rows({ kind: 'readerVisits', ...reader, limit: READER_ROWS }),
          rows({ kind: 'readerScreens', ...reader, limit: READER_ROWS }),
          rows({ kind: 'readerTaps', ...reader, limit: READER_ROWS }),
          rows({ kind: 'readerGames', ...reader, limit: READER_ROWS }),
          rows({ kind: 'readerEventsByDay', ...reader, limit: READER_ROWS }),
          rows({ kind: 'readerDevice', ...reader, limit: 1 }),
          features.length === 0
            ? Promise.resolve([])
            : rows({ kind: 'readerVariants', ...reader, features: [...features].sort() }),
        ]);
        return anonymousReaderOf(
          { seen, visits, screens, taps, games, eventsByDay, device, variants },
          visitPage,
          ANONYMOUS_READER_VISITS_PAGE_SIZE,
        );
      }),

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
    const [week = '', day = ''] = key.split(' ');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(week) || !/^(0|1|7|30)$/.test(day)) continue;
    const days = weeks.get(week) ?? new Map<number, number>();
    days.set(Number(day), count);
    weeks.set(week, days);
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

/** Readers most first, then by key. */
const byCount = (rows: readonly AnalyticsRow[]): readonly AnalyticsRow[] =>
  [...rows].sort((a, b) => b.count - a.count || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

/** The readers by their last answer (`true`, `false`), as who allowed of who answered. */
function notificationPermissionOf(rows: readonly AnalyticsRow[]): NotificationPermission | null {
  const of = (answer: string) => rows.find(({ key }) => key === answer)?.count ?? 0;
  const allowed = of('true');
  const answered = allowed + of('false');
  return answered === 0 ? null : { allowed, answered };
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

/** The Solve time of the rows of the `dailyCrosswordSeconds` read, rounded to whole seconds. */
function dailyCrosswordTimeOf(rows: readonly AnalyticsRow[]): DailyCrosswordTime | null {
  const of = (key: string) => rows.find((row) => row.key === key)?.count;
  const [solves, median, lower, upper] = ['solves', 'median', 'lower', 'upper'].map(of);
  if (!solves || median === undefined || lower === undefined || upper === undefined) return null;
  return {
    solves,
    medianSeconds: Math.round(median),
    lowerSeconds: Math.round(lower),
    upperSeconds: Math.round(upper),
  };
}

/** The rows the most first, every one of them. */
const mostOf = (rows: readonly AnalyticsRow[]) =>
  [...rows].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));

/**
 * The Known and Unknown marks of each key from the rows of mark and key pairs.
 * A row of another mark is dropped.
 */
function marksOf(rows: readonly AnalyticsRow[]): MarkCounts[] {
  const marks = new Map<string, { known: number; unknown: number }>();
  for (const { key, count } of rows) {
    const space = key.indexOf(' ');
    const mark = space < 0 ? key : key.slice(0, space);
    if (mark !== 'known' && mark !== 'unknown') continue;
    const of = space < 0 ? '' : key.slice(space + 1);
    const counts = marks.get(of) ?? { known: 0, unknown: 0 };
    counts[mark] += count;
    marks.set(of, counts);
  }
  return [...marks]
    .filter(([, { known, unknown }]) => known + unknown > 0)
    .map(([key, { known, unknown }]) => ({
      key,
      known,
      unknown,
      knownPercent: Math.round((known / (known + unknown)) * 100),
    }));
}

/**
 * The readers of each band, the lowest first, each band keyed by its lowest
 * number; a number below the first band or no number is left out. No band at
 * all while no reader came.
 */
function bandsOf(lows: readonly number[], rows: readonly AnalyticsRow[]): AnalyticsRow[] {
  const counts = lows.map(() => 0);
  let readers = 0;
  for (const { key, count } of rows) {
    const value = Number(key);
    if (key === '' || !Number.isFinite(value)) continue;
    const band = lows.findLastIndex((low) => low <= value);
    if (band === -1) continue;
    counts[band] = (counts[band] ?? 0) + count;
    readers += count;
  }
  return readers === 0
    ? []
    : lows.map((low, band) => ({ key: String(low), count: counts[band] ?? 0 }));
}
