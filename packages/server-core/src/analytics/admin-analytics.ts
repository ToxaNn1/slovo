import {
  ANONYMOUS_READER_VISITS_PAGE_SIZE,
  ANONYMOUS_READERS_PAGE_SIZE,
  COLLECTION_LINKS_PAGE_SIZE,
  FAVORITES_ADDS_PER_WEEK,
  SNAPSHOT_BANDS,
  type AdminApiOutputs,
  type AnalyticsAudience,
  type AnalyticsContent,
  type AnalyticsContentUse,
  type AnalyticsFavoritesAdds,
  type AnalyticsGames,
  type AnalyticsHabits,
  type AnalyticsOnboarding,
  type AnalyticsOverview,
  type AnalyticsScreens,
  type AnalyticsSnapshots,
  type CollectionLinksPage,
  type GameModeCounts,
  type MarkCounts,
  type ReaderCounts,
  type ScreenTaps,
  type VariantResults,
  type AnalyticsPlatform,
} from '@slovo/contracts/admin-api';
import type {
  AnalyticsPeriod,
  AnalyticsQuery,
  AnalyticsRow,
  AnalyticsScope,
  Authenticator,
  Clock,
  CollectionLinkStore,
  CounterStore,
  PostHogPort,
  UserRecords,
} from '../ports';
import { isoWeekOf } from '../counters/iso-week';
import { lastKyivDays } from '../kyiv-days';
import { anonymousReaderOf } from './anonymous-reader';
import { anonymousReadersOf } from './anonymous-readers';
import { createQueryQueue, QueueFull, type Wait } from './query-queue';
import { markKey } from './keys/mark-key';
import { retentionKey } from './keys/retention-key';
import { createSourceCache } from './source-cache';
import {
  funnelOf,
  notificationHoursOf,
  npsOf,
  settingsOf,
  SETTING_ROWS,
  type OnboardingChoices,
} from './onboarding-choices';
import { pickChoicesOf, type PickChoices } from './pick-choices';

/** How long a PostHog answer is kept before it is read again (spec #1709). */
export const POSTHOG_FRESH_FOR_MS = 10 * 60_000;
/** PostHog's query API takes 3 queries at once and 240 a minute; the backend stays under. */
const POSTHOG_CONCURRENCY = 3;
const POSTHOG_PER_MINUTE = 239;
/** How many queries wait for PostHog at most, and how long: past either it can't answer now. */
const POSTHOG_MAX_WAITING = 1000;
const POSTHOG_MAX_WAIT_MS = 2 * 60_000;
/** How many rows of PostHog's answers are kept in memory at most. */
const POSTHOG_KEPT_ROWS = 200_000;

/** How many screens and features the Аналітика names. */
const TOP_SCREENS = 15;

/** How many screens the taps name, and how many controls of each. */
const TOP_TAPPED_SCREENS = 10;
const TOP_CONTROLS = 5;

/** How many screen and control pairs the taps read from PostHog. */
const TAP_ROWS = 500;

/** The most rows a card of one reader's page reads from PostHog. */
const READER_ROWS = 10_000;

/** The parts of the tabs some reads build on their own. */
type RetentionCohort = AnalyticsOverview['retention'][number];
type DayAverage = AnalyticsOverview['entriesPerVisitByDay'][number];
type NotificationPermission = NonNullable<AnalyticsAudience['notificationPermission']>;
type DailyCrosswordTime = NonNullable<AnalyticsHabits['dailyCrosswordTime']>;

/** A PostHog tab's answer as the contract gives it, before the time it was read. */
export type Tab<Answer extends { readonly fetchedAt: string }> = Omit<Answer, 'fetchedAt'>;

/** A read from PostHog, with when its oldest part was read, or that PostHog can't answer. */
export type PostHogRead<T> =
  { readonly ok: true; readonly value: T; readonly fetchedAt: Date } | { readonly ok: false };

/** How many Words of each mark the Лічильники name. */
const TOP_WORDS = 10;

/** How many words Search found nothing for «Вміст» names. */
const WORDS_NOT_FOUND = 100;

/** How many Entries of each use, and how many hardest Words, «Вміст» names. */
const TOP_ENTRIES = 10;

/** How many option rows each read of the pick Rounds' choices reads from PostHog, the most first. */
const PICK_ROWS = 10_000;

/** The Game answers a Word needs in the period to be among the hardest. */
const HARDEST_MIN_ANSWERS = 10;

/**
 * The admin's Аналітика reads (ADR 0088), one per tab, each running only the
 * queries of its own cards: PostHog through a cache and a queue, the Counters
 * from the store.
 */
export interface AdminAnalytics {
  overview(scope: AnalyticsScope): Promise<PostHogRead<Tab<AnalyticsOverview>>>;
  /** The time zones as PostHog counts them; the backend estimates the countries from them. */
  audience(scope: AnalyticsScope): Promise<PostHogRead<Omit<Tab<AnalyticsAudience>, 'countries'>>>;
  /** The Games of each Game Mode, the most started first. */
  games(scope: AnalyticsScope): Promise<PostHogRead<Tab<AnalyticsGames>>>;
  screens(scope: AnalyticsScope): Promise<PostHogRead<Tab<AnalyticsScreens>>>;
  /** Badges and Moods by their ids; the backend names them. */
  habits(scope: AnalyticsScope): Promise<PostHogRead<Tab<AnalyticsHabits>>>;
  /** The readers by band of each number of the weekly snapshot, on «Звички й поступ». */
  snapshots(scope: AnalyticsScope): Promise<PostHogRead<Tab<AnalyticsSnapshots>>>;
  /** People active in each Variant of an A/B Feature Switch. */
  variants(
    scope: Pick<AnalyticsScope, 'editionIds' | 'readers' | 'platform'>,
    feature: string,
  ): Promise<PostHogRead<Tab<VariantResults>>>;
  /** How readers mark, use and share Entries, for «Вміст»; Categories and Narrator Voices by their ids. */
  contentUse(scope: AnalyticsScope): Promise<PostHogRead<Tab<AnalyticsContentUse>>>;
  content(editionIds: readonly string[], period: AnalyticsPeriod): Promise<AnalyticsContent>;
  /** The onboarding funnel, the settings chosen and the NPS, for «Онбординг і налаштування». */
  onboardingChoices(scope: AnalyticsScope): Promise<PostHogRead<OnboardingChoices>>;
  /** Each mode's pick Rounds and the Distractors the players' choices mark, for «Вибір відповіді». */
  pickChoices(scope: AnalyticsScope): Promise<PostHogRead<PickChoices>>;
  /** The questionnaire answers counted, for «Онбординг і налаштування». */
  onboarding(editionIds: readonly string[], period: AnalyticsPeriod): Promise<AnalyticsOnboarding>;
  readers(editionIds: readonly string[], period: AnalyticsPeriod): Promise<ReaderCounts>;
  /** The Words most added to Favorites in each ISO week that meets the period, the newest week first. */
  favoritesAdds(
    editionIds: readonly string[],
    period: AnalyticsPeriod,
  ): Promise<AnalyticsFavoritesAdds>;
  /** The page, from 1, of the Collection Links, newest first. */
  collectionLinks(editionIds: readonly string[], page: number): Promise<CollectionLinksPage>;
  /** The words Search found nothing for in the period, the most first, for «Вміст». */
  searchNotFound(
    editionIds: readonly string[],
    period: AnalyticsPeriod,
  ): Promise<AdminApiOutputs['analyticsSearchNotFound']>;
  /**
   * The page, from 1, of the readers PostHog keeps by their Install id,
   * newest last seen first, for Безпека; with a Support code as typed, only
   * the reader of that code, and none for text that is no code.
   */
  anonymousReaders(
    editionIds: readonly string[],
    page: number,
    supportCode?: string,
  ): Promise<PostHogRead<Tab<AdminApiOutputs['anonymousReaders']>>>;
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
  ): Promise<PostHogRead<Tab<AdminApiOutputs['anonymousReader']>>>;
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
    maxWaiting: POSTHOG_MAX_WAITING,
    maxWaitMs: POSTHOG_MAX_WAIT_MS,
  });
  const cache = createSourceCache<readonly AnalyticsRow[]>({
    clock,
    freshForMs: POSTHOG_FRESH_FOR_MS,
    maxSize: POSTHOG_KEPT_ROWS,
    // An answer of no row takes room too.
    sizeOf: (rows) => rows.length + 1,
  });

  const read = (query: AnalyticsQuery) =>
    cache.read(JSON.stringify({ ...query, editionIds: [...query.editionIds].sort() }), async () => {
      const answer = await queue.run(() => posthog.query(query));
      if (!answer.ok) throw new Unavailable();
      return answer.rows;
    });

  /**
   * Answers what the body builds from its reads, with when the oldest of them
   * was read, or that PostHog can't answer when one of them can't or finds
   * the queue full.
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
      if (error instanceof Unavailable || error instanceof QueueFull) return { ok: false };
      throw error;
    }
  }

  return {
    overview: (scope) =>
      guarded(async (rows) => {
        const [
          activeByDay,
          visitsByDay,
          visitSeconds,
          secondsByDay,
          retention,
          seenByDay,
          openings,
        ] = await Promise.all([
          rows({ kind: 'activeByDay', ...scope }),
          rows({ kind: 'visitsByDay', ...scope }),
          rows({ kind: 'visitSeconds', ...scope }),
          rows({ kind: 'secondsByDay', ...scope }),
          rows({ kind: 'retention', ...scope }),
          rows({ kind: 'seenByDay', ...scope }),
          rows({ kind: 'appOpenings', ...scope }),
        ]);
        const median = visitSeconds.find(({ key }) => key === 'median')?.count ?? 0;
        return {
          activeByDay: everyDayOf(scope.period, activeByDay),
          visitsByDay: everyDayOf(scope.period, visitsByDay),
          medianVisitSeconds: Math.round(median),
          minutesByDay: everyDayOf(scope.period, secondsByDay).map(({ key, count }) => ({
            key,
            count: Math.round(count / 60),
          })),
          minutesPerReader: minutesPerReader(secondsByDay, activeByDay),
          retention: cohortsOf(retention, scope.period, lastKyivDays(clock.now(), 2)[0] ?? ''),
          entriesPerVisit:
            seenByDay.length === 0 ? null : tenthOf(sumOf(seenByDay), sumOf(visitsByDay)),
          entriesPerVisitByDay: entriesPerVisitByDay(scope.period, seenByDay, visitsByDay),
          openings: byCount(openings),
        };
      }),

    audience: (scope) =>
      guarded(async (rows) => {
        const [devices, appVersions] = await Promise.all([
          rows({ kind: 'devices', ...scope }),
          rows({ kind: 'appVersions', ...scope }),
        ]);
        const [
          languages,
          timeZones,
          osVersions,
          screenSizes,
          signIns,
          permission,
          notificationsOpened,
        ] = await Promise.all([
          rows({ kind: 'languages', ...scope }),
          rows({ kind: 'timeZones', ...scope }),
          rows({ kind: 'osVersions', ...scope }),
          rows({ kind: 'screenSizes', ...scope }),
          rows({ kind: 'signIns', ...scope }),
          rows({ kind: 'notificationPermission', ...scope }),
          rows({ kind: 'notificationsOpened', ...scope }),
        ]);
        return {
          devices: [...devices],
          appVersions: [...appVersions],
          languages: byCount(languages),
          timeZones: byCount(timeZones),
          osVersions: byCount(osVersions),
          screenSizes: byCount(screenSizes),
          signIns: byCount(signIns),
          notificationPermission: notificationPermissionOf(permission),
          notificationsOpened: byCount(notificationsOpened),
        };
      }),

    games: (scope) =>
      guarded(async (rows) => {
        const [started, finished, won, medians, totals, abandoned] = await Promise.all([
          rows({ kind: 'gamesStarted', ...scope }),
          rows({ kind: 'gamesFinished', ...scope }),
          rows({ kind: 'gamesWon', ...scope }),
          rows({ kind: 'gameMedianSeconds', ...scope }),
          rows({ kind: 'gameTotalSeconds', ...scope }),
          rows({ kind: 'gameAbandonedSeconds', ...scope }),
        ]);
        return { games: gamesOf({ started, finished, won, medians, totals, abandoned }) };
      }),

    screens: (scope) =>
      guarded(async (rows) => {
        const [screens, features, taps] = await Promise.all([
          rows({ kind: 'screens', ...scope, limit: TOP_SCREENS }),
          rows({ kind: 'features', ...scope, limit: TOP_SCREENS }),
          rows({ kind: 'taps', ...scope, limit: TAP_ROWS }),
        ]);
        return { screens: mostFirst(screens), features: mostFirst(features), taps: tapsOf(taps) };
      }),

    habits: (scope) =>
      guarded(async (rows) => {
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
          rows({ kind: 'dailyGoalsChosen', ...scope }),
          rows({ kind: 'dailyGoalsMetByDay', ...scope }),
          rows({ kind: 'streaksBrokenByDay', ...scope }),
          rows({ kind: 'freezesUsedByDay', ...scope }),
          rows({ kind: 'breaksStartedByDay', ...scope }),
          rows({ kind: 'levelsReached', ...scope }),
          rows({ kind: 'badgesEarned', ...scope }),
          rows({ kind: 'dailyCrosswordsByDay', ...scope }),
          rows({ kind: 'reviewAnswers', ...scope }),
          rows({ kind: 'quickQuestionAnswers', ...scope }),
          rows({ kind: 'moodsChosen', ...scope }),
          rows({ kind: 'moodsUnpickedByDay', ...scope }),
          rows({ kind: 'moodsSkippedByDay', ...scope }),
          rows({ kind: 'dailyCrosswordSeconds', ...scope }),
        ]);
        return {
          dailyGoalsChosen: byNumber(dailyGoalsChosen),
          dailyGoalsMetByDay: everyDayOf(scope.period, dailyGoalsMetByDay),
          streaksBrokenByDay: everyDayOf(scope.period, streaksBrokenByDay),
          freezesUsedByDay: everyDayOf(scope.period, freezesUsedByDay),
          breaksStartedByDay: everyDayOf(scope.period, breaksStartedByDay),
          levelsReached: byNumber(levelsReached),
          badgesEarned: mostFirstOf(badgesEarned),
          dailyCrosswordsByDay: everyDayOf(scope.period, dailyCrosswordsByDay),
          dailyCrosswordTime: dailyCrosswordTimeOf(dailyCrosswordSeconds),
          reviewAnswers: [...reviewAnswers].sort((a, b) => a.key.localeCompare(b.key)),
          quickQuestions: quickQuestionsOf(quickQuestionAnswers),
          moodsChosen: mostFirstOf(moodsChosen),
          moodsUnpickedByDay: everyDayOf(scope.period, moodsUnpickedByDay),
          moodsSkippedByDay: everyDayOf(scope.period, moodsSkippedByDay),
        };
      }),

    snapshots: (scope) =>
      guarded(async (rows) => {
        const [streak, favorites, collections, known] = await Promise.all([
          rows({ kind: 'snapshotStreak', ...scope }),
          rows({ kind: 'snapshotFavorites', ...scope }),
          rows({ kind: 'snapshotCollections', ...scope }),
          rows({ kind: 'snapshotKnown', ...scope }),
        ]);
        return {
          streak: bandsOf(SNAPSHOT_BANDS.streak, streak),
          favorites: bandsOf(SNAPSHOT_BANDS.favorites, favorites),
          collections: bandsOf(SNAPSHOT_BANDS.collections, collections),
          known: bandsOf(SNAPSHOT_BANDS.known, known),
        };
      }),

    variants: ({ editionIds, readers, platform }, feature) =>
      guarded(async (rows) => ({
        variants: [...(await rows({ kind: 'variants', editionIds, readers, platform, feature }))],
      })),

    contentUse: (scope) =>
      guarded(async (rows) => {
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
          rows({ kind: 'marksByRarity', ...scope }),
          rows({ kind: 'marksByCategory', ...scope }),
          rows({ kind: 'marksByEntryKind', ...scope }),
          rows({ kind: 'pronunciationsByEntryKind', ...scope }),
          rows({ kind: 'historyOpensByEntryKind', ...scope }),
          rows({ kind: 'favoritesAddedByEntryKind', ...scope }),
          rows({ kind: 'favoritesRemovedByEntryKind', ...scope }),
          rows({ kind: 'sharesByCard', ...scope }),
          rows({ kind: 'searchesWithoutResultByLength', ...scope }),
          rows({ kind: 'pronunciationsByNarratorVoice', ...scope }),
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
      return { ...totals, top, entries, hardest, countedFrom: countedFrom ?? null };
    },

    onboardingChoices: (scope) =>
      guarded(async (rows) => {
        const [steps, finished, settings, nps, hours] = await Promise.all([
          rows({ kind: 'onboardingSteps', ...scope }),
          rows({ kind: 'onboardingFinished', ...scope }),
          rows({ kind: 'settingChoices', ...scope, limit: SETTING_ROWS }),
          rows({ kind: 'npsScores', ...scope }),
          rows({ kind: 'notificationHours', ...scope }),
        ]);
        return {
          funnel: funnelOf(steps, finished),
          settings: settingsOf(settings),
          nps: npsOf(nps),
          notificationHours: notificationHoursOf(hours),
        };
      }),

    pickChoices: (scope) =>
      guarded(async (rows) => {
        const [shows, choices, rounds] = await Promise.all([
          rows({ kind: 'pickOptionShows', ...scope, limit: PICK_ROWS }),
          rows({ kind: 'pickChoices', ...scope, limit: PICK_ROWS }),
          rows({ kind: 'pickRounds', ...scope }),
        ]);
        return pickChoicesOf({ shows, choices, rounds });
      }),

    async onboarding(editionIds, period) {
      const [answers, countedFrom] = await Promise.all([
        counters.answers(editionIds, period),
        counters.countedFrom(editionIds, 'answers'),
      ]);
      return { answers, countedFrom: countedFrom ?? null };
    },

    searchNotFound: async (editionIds, period) => ({
      words: await counters.searchNotFound(editionIds, period, WORDS_NOT_FOUND),
    }),

    favoritesAdds: async (editionIds, { from, to }) => ({
      weeks: await counters.weeklyAdds(
        editionIds,
        isoWeekOf(new Date(`${from}T00:00:00Z`)),
        isoWeekOf(new Date(`${to}T00:00:00Z`)),
        FAVORITES_ADDS_PER_WEEK,
      ),
    }),

    async collectionLinks(editionIds, page) {
      const { links: rows, total } = await links.page(
        editionIds,
        (page - 1) * COLLECTION_LINKS_PAGE_SIZE,
        COLLECTION_LINKS_PAGE_SIZE,
      );
      return {
        links: rows.map(({ name, entries, createdAt }) => ({
          name,
          entries,
          createdAt: createdAt.toISOString(),
        })),
        total,
      };
    },

    anonymousReaders: (editionIds, page, supportCode) =>
      guarded(async (rows) =>
        anonymousReadersOf(
          await rows({ kind: 'anonymousReaders', editionIds }),
          page,
          ANONYMOUS_READERS_PAGE_SIZE,
          supportCode,
        ),
      ),

    anonymousReader: (editionIds, installId, features, visitPage) =>
      guarded(async (rows) => {
        const reader = { editionIds, installId };
        const seen = await rows({ kind: 'readerSeen', ...reader, limit: 1 });
        if (seen.length === 0) return { reader: null };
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
        const detail = anonymousReaderOf(
          { seen, visits, screens, taps, games, eventsByDay, device, variants },
          visitPage,
          ANONYMOUS_READER_VISITS_PAGE_SIZE,
        );
        return { reader: detail ?? null };
      }),

    async readers(editionIds, period) {
      // Yesterday, the last full Kyiv day, whatever the period: today has
      // only begun. A day with no row had no one active.
      const activeYesterday = (platform: AnalyticsPlatform) =>
        guarded(async (rows) => {
          const [yesterday = ''] = lastKyivDays(clock.now(), 2);
          const day = { from: yesterday, to: yesterday };
          const days = await rows({
            kind: 'activeByDay',
            editionIds,
            period: day,
            readers: 'all',
            platform,
          });
          return days.find(({ key }) => key === yesterday)?.count ?? 0;
        });
      const [registered, active, ios, android, statisticsOff, syncing] = await Promise.all([
        accounts.accountCount(),
        activeYesterday('all'),
        activeYesterday('ios'),
        activeYesterday('android'),
        counters.statisticsOffs(editionIds, period),
        records.accountsWithRecords(editionIds),
      ]);
      return {
        registered,
        unregisteredAtLeast: active.ok ? Math.max(0, active.value - registered) : null,
        activeByPlatform: ios.ok && android.ok ? { ios: ios.value, android: android.value } : null,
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
const byCount = (rows: readonly AnalyticsRow[]): AnalyticsRow[] =>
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
    const parsed = markKey.parse(key);
    if (parsed === undefined) continue;
    const { mark, of } = parsed;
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
