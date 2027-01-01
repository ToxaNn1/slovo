import {
  ANONYMOUS_READER_VISITS_PAGE_SIZE,
  ANONYMOUS_READERS_PAGE_SIZE,
  COLLECTION_LINKS_PAGE_SIZE,
  FAVORITES_ADDS_PER_WEEK,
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
  type ReaderCounts,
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
import { resolved } from './by-name';
import { AUDIENCE } from './figures/audience';
import { CONTENT_USE } from './figures/content-use';
import {
  answerTab,
  type AskRows,
  type Figure,
  type FigureContext,
  type Tab,
  type TabFigures,
} from './figures/figure';
import { GAMES } from './figures/games';
import { HABITS } from './figures/habits';
import { OVERVIEW } from './figures/overview';
import { SCREENS } from './figures/screens';
import { SNAPSHOTS } from './figures/snapshots';
import { ONBOARDING_CHOICES, type OnboardingChoices } from './onboarding-choices';
import { PICK_CHOICES, type PickChoices } from './pick-choices';
import { createQueryQueue, QueueFull, type Wait } from './query-queue';
import { createSourceCache } from './source-cache';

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

/**
 * The cache's name of a question: the same for the same question, whatever
 * order its fields and its Editions were written in, so a figure of a tab and
 * a read outside the tabs that ask the same share one answer.
 */
const cacheKeyOf = (query: AnalyticsQuery): string =>
  JSON.stringify({ ...query, editionIds: [...query.editionIds].sort() }, (_name, value: unknown) =>
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
      : value,
  );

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
    cache.read(cacheKeyOf(query), async () => {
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

  /** A figure read over a scope. */
  const answered = <Value>(
    figure: Figure<Value>,
    scope: AnalyticsScope,
  ): Promise<PostHogRead<Value>> =>
    guarded((rows) => figure((ask) => rows({ ...scope, ...ask }), { period: scope.period, clock }));

  /** Every figure of a tab read over a scope, each under its name. */
  const tab = <Answer extends object>(figures: TabFigures<Answer>, scope: AnalyticsScope) =>
    answered((rows: AskRows, context: FigureContext) => answerTab(figures, rows, context), scope);

  return {
    overview: (scope) => tab(OVERVIEW, scope),
    audience: (scope) => tab(AUDIENCE, scope),
    games: (scope) => tab(GAMES, scope),
    screens: (scope) => tab(SCREENS, scope),
    habits: (scope) => tab(HABITS, scope),
    snapshots: (scope) => tab(SNAPSHOTS, scope),
    contentUse: (scope) => tab(CONTENT_USE, scope),
    onboardingChoices: (scope) => tab(ONBOARDING_CHOICES, scope),
    pickChoices: (scope) => answered(PICK_CHOICES, scope),

    variants: ({ editionIds, readers, platform }, feature) =>
      guarded(async (rows) => ({
        variants: [...(await rows({ kind: 'variants', editionIds, readers, platform, feature }))],
      })),

    async content(editionIds, period) {
      const { totals, top, entries, answers, countedFrom } = await resolved({
        totals: counters.totals(editionIds, period),
        top: counters.topWords(editionIds, period, TOP_WORDS),
        entries: counters.topEntries(editionIds, period, TOP_ENTRIES),
        answers: counters.gameAnswers(editionIds, period, HARDEST_MIN_ANSWERS, TOP_ENTRIES),
        countedFrom: counters.countedFrom(editionIds, 'counters'),
      });
      const hardest = answers.map((word) => ({
        ...word,
        rightPercent: Math.round((100 * word.right) / (word.right + word.wrong)),
      }));
      return { ...totals, top, entries, hardest, countedFrom: countedFrom ?? null };
    },

    async onboarding(editionIds, period) {
      const { answers, countedFrom } = await resolved({
        answers: counters.answers(editionIds, period),
        countedFrom: counters.countedFrom(editionIds, 'answers'),
      });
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
        const cards = await resolved({
          visits: rows({ kind: 'readerVisits', ...reader, limit: READER_ROWS }),
          screens: rows({ kind: 'readerScreens', ...reader, limit: READER_ROWS }),
          taps: rows({ kind: 'readerTaps', ...reader, limit: READER_ROWS }),
          games: rows({ kind: 'readerGames', ...reader, limit: READER_ROWS }),
          eventsByDay: rows({ kind: 'readerEventsByDay', ...reader, limit: READER_ROWS }),
          device: rows({ kind: 'readerDevice', ...reader, limit: 1 }),
          variants:
            features.length === 0
              ? Promise.resolve([])
              : rows({ kind: 'readerVariants', ...reader, features: [...features].sort() }),
        });
        const detail = anonymousReaderOf(
          { seen, ...cards },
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
      const { registered, active, ios, android, statisticsOff, syncing } = await resolved({
        registered: accounts.accountCount(),
        active: activeYesterday('all'),
        ios: activeYesterday('ios'),
        android: activeYesterday('android'),
        statisticsOff: counters.statisticsOffs(editionIds, period),
        syncing: records.accountsWithRecords(editionIds),
      });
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
