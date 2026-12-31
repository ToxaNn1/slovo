import { z } from 'zod';

import { EditionIdSchema } from '../../edition';
import { CONTENT_RECORD_KINDS } from '../../record-kinds';
import { ADMIN_ERRORS } from '../admin-errors';
import { procedure } from '../procedure';

/** What an Аналітика read from PostHog may refuse with: the errors of every admin procedure, and PostHog down. */
export const ANALYTICS_ERRORS = {
  ...ADMIN_ERRORS,
  ANALYTICS_UNAVAILABLE: { status: 503, message: 'PostHog недоступний' },
} as const;

/** The Edition id an Аналітика read takes for every Edition the backend serves, summed. */
export const ALL_EDITIONS = 'all';

/** The Edition an Аналітика read is of, or `all`. */
export const AnalyticsEditionSchema = EditionIdSchema;

/**
 * Whose events a PostHog-backed Аналітика read counts, by the event's
 * `signedIn`: every event (an event sent before `signedIn` existed included),
 * or only those sent signed in or signed out.
 */
export const ANALYTICS_READERS = ['all', 'signedIn', 'signedOut'] as const;

export const AnalyticsReadersSchema = z.enum(ANALYTICS_READERS);

export type AnalyticsReaders = z.infer<typeof AnalyticsReadersSchema>;

/** The readers filter of a PostHog-backed Аналітика read's input: every reader when none. */
export const readersFilter = { readers: AnalyticsReadersSchema.default('all') };

const DAY_MS = 24 * 60 * 60 * 1000;

/** A day as `YYYY-MM-DD`. */
const DaySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD')
  // A day of the calendar, checked past the description: a `date` format there would break /v1 (ADR 0031).
  .refine((day) => z.iso.date().safeParse(day).success, 'Expected a day of the calendar');

/** The most days an Аналітика read covers, both ends included. */
export const ANALYTICS_MAX_DAYS = 400;

/** The input of a read over a period of whole days: its first and last day, between the other fields. */
export const overDays = <Before extends z.core.$ZodLooseShape, After extends z.core.$ZodLooseShape>(
  before: Before,
  after: After,
) =>
  z.strictObject({ ...before, from: DaySchema, to: DaySchema, ...after }).refine(
    // Over the fields' own types: a generic shape hides them.
    (input: { from?: unknown; to?: unknown }) => {
      const days = (Date.parse(String(input.to)) - Date.parse(String(input.from))) / DAY_MS;
      return days >= 0 && days < ANALYTICS_MAX_DAYS;
    },
    `Expected a period of 1 to ${String(ANALYTICS_MAX_DAYS)} days`,
  );

/** A count of one key (a day, a device, a version, a Variant): never a person or an id. */
export const AnalyticsCountSchema = z.object({ key: z.string(), count: z.number().int().min(0) });

export type AnalyticsCount = z.infer<typeof AnalyticsCountSchema>;

/** When the oldest part of a PostHog read was read, as an ISO time. */
export const FetchedAtSchema = z.iso.datetime();

export const CountSchema = z.number().int().min(0);

/** The Games of one Game Mode over a period: counts and seconds, never a person. */
const GameModeCountsSchema = z.object({
  mode: z.string(),
  started: CountSchema,
  finished: CountSchema,
  /** Started and not finished. */
  unfinished: CountSchema,
  /** The share of the finished Games won, in whole percent; null when none finished. */
  wonPercent: z.number().int().min(0).max(100).nullable(),
  /** The median length of a finished Game in seconds; null when none finished. */
  medianSeconds: CountSchema.nullable(),
  /** The seconds of the finished and the abandoned Games together. */
  totalSeconds: CountSchema,
  /** The seconds of the Games left before their end. */
  abandonedSeconds: CountSchema,
});

/** The taps of named controls on one screen: all of them and the most tapped controls, the most first. */
const ScreenTapsSchema = z.object({
  /** The screen's route, e.g. `/entry/[id]`. */
  screen: z.string(),
  count: CountSchema,
  /** At most 5, keyed by the control's id; never a label's text. */
  controls: z.array(AnalyticsCountSchema),
});

export type ScreenTaps = z.infer<typeof ScreenTapsSchema>;

export type GameModeCounts = z.infer<typeof GameModeCountsSchema>;

/*
 * Аналітика reads one answer per tab, each from only the queries of its own
 * cards: aggregates only, never a person.
 */

/** «Огляд» of an Edition over a period, from PostHog. */
export const AnalyticsOverviewSchema = z.object({
  activeByDay: z.array(AnalyticsCountSchema),
  visitsByDay: z.array(AnalyticsCountSchema),
  medianVisitSeconds: z.number().int().min(0),
  /** The whole minutes in the app on each day, from the ended Відвідини. */
  minutesByDay: z.array(AnalyticsCountSchema),
  /** The minutes in the app per active reader per day, to a tenth; null without time or readers. */
  minutesPerReader: z.number().min(0).nullable(),
  /** The first-Visit weeks of the period, oldest first; empty while no Відвідини started. */
  retention: z.array(
    z.object({
      /** The week's Monday. */
      week: DaySchema,
      readers: z.number().int().min(0),
      /** The share active that day after the first Відвідини, in whole percent; null before it is reached. */
      day1: z.number().int().min(0).max(100).nullable(),
      day7: z.number().int().min(0).max(100).nullable(),
      day30: z.number().int().min(0).max(100).nullable(),
    }),
  ),
  /** The Entries seen over the Відвідини started, to a tenth: events carry no Visit id. Null while no Entry was seen. */
  entriesPerVisit: z.number().min(0).nullable(),
  /** The same on every day of the period; empty while no Entry was seen. */
  entriesPerVisitByDay: z.array(z.object({ key: DaySchema, average: z.number().min(0) })),
  /** The openings of the app by entry point (`icon`, `widget`, `notification`, `collectionLink`), the most first; empty while the event never came. */
  openings: z.array(AnalyticsCountSchema),
  fetchedAt: FetchedAtSchema,
});

export type AnalyticsOverview = z.infer<typeof AnalyticsOverviewSchema>;

/** «Аудиторія» of an Edition over a period, from PostHog: the devices and the app versions. */
export const AnalyticsAudienceSchema = z.object({
  devices: z.array(AnalyticsCountSchema),
  appVersions: z.array(AnalyticsCountSchema),
  /** The readers of each language, time zone, OS version and screen size, the most first. */
  languages: z.array(AnalyticsCountSchema),
  timeZones: z.array(AnalyticsCountSchema),
  /** The readers of each country, estimated from the time zones; an unknown time zone as it came. */
  countries: z.array(AnalyticsCountSchema),
  osVersions: z.array(AnalyticsCountSchema),
  screenSizes: z.array(AnalyticsCountSchema),
  /** The readers who signed in by each Sign-in method, the most first. */
  signIns: z.array(AnalyticsCountSchema),
  /** Of the readers who answered the notification permission, how many allowed; null when none answered. */
  notificationPermission: z
    .object({ allowed: z.number().int().min(0), answered: z.number().int().min(1) })
    .nullable(),
  /** The notifications opened, by kind, the most first. */
  notificationsOpened: z.array(AnalyticsCountSchema),
  fetchedAt: FetchedAtSchema,
});

export type AnalyticsAudience = z.infer<typeof AnalyticsAudienceSchema>;

/** «Ігри» of an Edition over a period, from PostHog. */
export const AnalyticsGamesSchema = z.object({
  /** The Games of each Game Mode, the most started first. */
  games: z.array(GameModeCountsSchema),
  fetchedAt: FetchedAtSchema,
});

export type AnalyticsGames = z.infer<typeof AnalyticsGamesSchema>;

/** «Екрани» of an Edition over a period, from PostHog. */
export const AnalyticsScreensSchema = z.object({
  /** The most viewed screens, the most first, at most 15. */
  screens: z.array(AnalyticsCountSchema),
  /** The most used Feature Switch screens, the most first, at most 15. */
  features: z.array(AnalyticsCountSchema),
  /** The screens with the most taps of named controls, the most first, at most 10. */
  taps: z.array(ScreenTapsSchema),
  fetchedAt: FetchedAtSchema,
});

export type AnalyticsScreens = z.infer<typeof AnalyticsScreensSchema>;

/**
 * «Звички й поступ» of an Edition over a period, from PostHog. A card whose
 * event never came in the period has no rows, never a 0.
 */
export const AnalyticsHabitsSchema = z.object({
  /** The readers of each Daily Goal chosen (key: the goal, `none` for no goal), `none` first. */
  dailyGoalsChosen: z.array(AnalyticsCountSchema),
  dailyGoalsMetByDay: z.array(AnalyticsCountSchema),
  streaksBrokenByDay: z.array(AnalyticsCountSchema),
  freezesUsedByDay: z.array(AnalyticsCountSchema),
  breaksStartedByDay: z.array(AnalyticsCountSchema),
  /** The readers who reached each Level (key: the Level), the lowest first. */
  levelsReached: z.array(AnalyticsCountSchema),
  /** The readers who earned each Badge (key: the Badge's id), the most first. */
  badgesEarned: z.array(AnalyticsCountSchema),
  dailyCrosswordsByDay: z.array(AnalyticsCountSchema),
  /**
   * The median Solve time of the Daily Crosswords solved with one and its
   * spread, the middle half of the solves, in whole seconds; null while none was.
   */
  dailyCrosswordTime: z
    .object({
      solves: CountSchema,
      medianSeconds: CountSchema,
      lowerSeconds: CountSchema,
      upperSeconds: CountSchema,
    })
    .nullable(),
  /** The Review answers of each mark (key: `known` or `unknown`). */
  reviewAnswers: z.array(AnalyticsCountSchema),
  /** The Quick Question answers and the share right, in whole percent; null without answers. */
  quickQuestions: z
    .object({ answered: CountSchema, rightPercent: z.number().int().min(0).max(100) })
    .nullable(),
  /** The times each Mood was chosen (key: the Mood's id), the most first. */
  moodsChosen: z.array(AnalyticsCountSchema),
  moodsUnpickedByDay: z.array(AnalyticsCountSchema),
  moodsSkippedByDay: z.array(AnalyticsCountSchema),
  fetchedAt: FetchedAtSchema,
});

export type AnalyticsHabits = z.infer<typeof AnalyticsHabitsSchema>;

/**
 * The numbers of the weekly snapshot of a reader «Звички й поступ» shows by
 * band. The snapshot's Level is not one: «Рівні» draws it from the levels reached.
 */
export const SNAPSHOT_NUMBERS = ['streak', 'favorites', 'collections', 'known'] as const;

export type SnapshotNumber = (typeof SNAPSHOT_NUMBERS)[number];

/**
 * The fixed bands of each number of the weekly snapshot: each band by its
 * lowest number, the lowest first; a band runs up to the next one's lowest,
 * the last has no top.
 */
export const SNAPSHOT_BANDS: Readonly<Record<SnapshotNumber, readonly number[]>> = {
  streak: [0, 1, 3, 7, 14, 30, 100],
  favorites: [0, 1, 10, 50, 100],
  collections: [0, 1, 2, 5, 10],
  known: [0, 1, 50, 200, 500],
};

/**
 * The readers by band of each number, from each reader's newest weekly
 * snapshot inside the period (key: the band's lowest number, as
 * `SNAPSHOT_BANDS` gives it), every band the lowest first. A number no
 * snapshot came with has no rows, never a 0.
 */
export const AnalyticsSnapshotsSchema = z.object({
  streak: z.array(AnalyticsCountSchema),
  favorites: z.array(AnalyticsCountSchema),
  collections: z.array(AnalyticsCountSchema),
  known: z.array(AnalyticsCountSchema),
  fetchedAt: FetchedAtSchema,
});

export type AnalyticsSnapshots = z.infer<typeof AnalyticsSnapshotsSchema>;

/** One onboarding step: its readers and the share of them not seen at the next step. */
const FunnelStepSchema = z.object({
  /** The step, as `onboardingStepViewed` names it. */
  step: z.string(),
  readers: CountSchema,
  /** In whole percent; null for a side step (the Rarity test) or a step the backend doesn't know. */
  lostPercent: z.number().int().min(0).max(100).nullable(),
});

/**
 * «Онбординг і налаштування» of an Edition over a period, from PostHog: the
 * onboarding funnel, the settings chosen and the NPS. A card whose event never
 * came is null, which the admin shows as «Немає даних».
 */
export const AnalyticsOnboardingChoicesSchema = z.object({
  /** The readers, by PostHog's person, of each step in the order of the steps. */
  funnel: z
    .object({
      steps: z.array(FunnelStepSchema),
      /** The readers who finished, past the last step or skipped. */
      finished: CountSchema,
      /** The share of the readers who began that finished by skipping, in whole percent. */
      skippedPercent: z.number().int().min(0).max(100),
    })
    .nullable(),
  /**
   * The seven settings in the order of the app's Settings, each with the
   * values it was changed to and how many times, the most first.
   */
  settings: z.array(z.object({ setting: z.string(), values: z.array(AnalyticsCountSchema) })),
  /** The readers of each score from 0 to 10 and the NPS, from -100 to 100. */
  nps: z
    .object({
      scores: z.array(AnalyticsCountSchema),
      answers: CountSchema,
      score: z.number().int().min(-100).max(100),
    })
    .nullable(),
  /**
   * The hours, 0 to 23, the Word's and the Reminder's Notification time was
   * changed to, with how many times each, the earliest first; empty while none was.
   */
  notificationHours: z.array(
    z.object({ hour: z.number().int().min(0).max(23), word: CountSchema, reminder: CountSchema }),
  ),
  fetchedAt: FetchedAtSchema,
});

export type AnalyticsOnboardingChoices = z.infer<typeof AnalyticsOnboardingChoicesSchema>;

/**
 * A Distractor of a pick Round the players' choices mark (ticket #2698): the
 * Round by its Edition, mode and the Entry asked, the option by its key and
 * its text in the live content, and what the players did with it.
 */
const SuspectDistractorSchema = z.object({
  editionId: z.string(),
  /** The Game Mode's id, or `yesterday-quiz` or `due-quiz`. */
  mode: z.string(),
  entryId: z.string(),
  /** The kind of the Entry asked, which its editor opens by; null for an Entry not live. */
  entryKind: z.enum(CONTENT_RECORD_KINDS).nullable(),
  /** The Entry asked as the content editor lists it; null for an Entry not live. */
  entryLabel: z.string().nullable(),
  /** The option's key: an Entry's id, `own-1` to `own-3` or an origin language's code. */
  option: z.string(),
  /** The option's text in the live content; null when the content no longer has it. */
  optionText: z.string().nullable(),
  /** The shows of its Round. */
  rounds: CountSchema,
  /** The shows of the option. */
  shows: CountSchema,
  /** The picks of the option. */
  picks: CountSchema,
  /** The picks of its Round's right option. */
  rightPicks: CountSchema,
});

/**
 * «Вибір відповіді» of an Edition over a period, from `pickAnswered` in
 * PostHog: each mode's pick Rounds and the share answered right, the
 * Distractors picked more often than the right option in at least 20 shows of
 * the Round («likely right») and those picked in under 5 % of at least 50
 * shows («not working»).
 */
export const AnalyticsPickChoicesSchema = z.object({
  /** The most played first. */
  modes: z.array(
    z.object({
      mode: z.string(),
      rounds: CountSchema,
      rightPercent: z.number().int().min(0).max(100),
    }),
  ),
  /** The most picked first. */
  likelyRight: z.array(SuspectDistractorSchema),
  /** The most shown first. */
  notWorking: z.array(SuspectDistractorSchema),
  fetchedAt: FetchedAtSchema,
});

export type AnalyticsPickChoices = z.infer<typeof AnalyticsPickChoicesSchema>;

export type SuspectDistractor = AnalyticsPickChoices['likelyRight'][number];

/** The Known and Unknown marks of one Rarity, Category or Entry kind. */
const MarkCountsSchema = z.object({
  /** The Rarity, the Category's name or the Entry kind; empty for an Entry without it. */
  key: z.string(),
  known: CountSchema,
  unknown: CountSchema,
  /** The share of the marks that are Known, in whole percent. */
  knownPercent: z.number().int().min(0).max(100),
});

export type MarkCounts = z.infer<typeof MarkCountsSchema>;

/**
 * How readers mark, use and share Entries on «Вміст» over a period, from
 * PostHog: counts of events only. A card with no event in the period has no
 * row, which the admin shows as «Немає даних».
 */
export const AnalyticsContentUseSchema = z.object({
  /** By Rarity, the lowest first, an Entry without a Rarity last. */
  marksByRarity: z.array(MarkCountsSchema),
  /** By Category name, the most marked first. */
  marksByCategory: z.array(MarkCountsSchema),
  /** By Entry kind, the most marked first. */
  marksByEntryKind: z.array(MarkCountsSchema),
  /** Pronunciation plays by Entry kind, the most first. */
  pronunciations: z.array(AnalyticsCountSchema),
  /** Pronunciation plays by the Narrator Voice's id, the most first. */
  pronunciationsByNarratorVoice: z.array(AnalyticsCountSchema),
  /** Word history opens by Entry kind, the most first. */
  historyOpens: z.array(AnalyticsCountSchema),
  /** Favorites adds by Entry kind, the most first. */
  favoritesAdded: z.array(AnalyticsCountSchema),
  /** Favorites removes by Entry kind, the most first. */
  favoritesRemoved: z.array(AnalyticsCountSchema),
  /** Share Cards shared by card kind, the most first. */
  shares: z.array(AnalyticsCountSchema),
  /** Searches with no result by query length, the shortest first. */
  searchesWithoutResult: z.array(AnalyticsCountSchema),
  fetchedAt: FetchedAtSchema,
});

export type AnalyticsContentUse = z.infer<typeof AnalyticsContentUseSchema>;

/** A tab of the Аналітика read from PostHog over an Edition, or `all`, and a period. */
export const postHogTab = ({
  tab,
  summary,
  description,
}: {
  tab: string;
  summary: string;
  description: string;
}) =>
  procedure
    .route({
      method: 'GET',
      path: `/admin/editions/{editionId}/analytics/${tab}`,
      summary,
      description,
      tags: ['admin'],
    })
    .errors(ANALYTICS_ERRORS)
    .input(overDays({ editionId: AnalyticsEditionSchema }, readersFilter));

/** People active in each Variant of an A/B Feature Switch. */
export const VariantResultsSchema = z.object({
  variants: z.array(AnalyticsCountSchema),
  fetchedAt: FetchedAtSchema,
});

export type VariantResults = z.infer<typeof VariantResultsSchema>;

/** A Word among the most counted of a mark: its id, its Lemma and its readers. */
const TopWordSchema = z.object({
  entryId: z.string(),
  lemma: z.string(),
  count: z.number().int().min(1),
});

/** An Entry of any kind among the most used one way: its id, its text as the content database keeps it, and its count. */
const TopEntrySchema = z.object({
  entryId: z.string(),
  label: z.string(),
  count: z.number().int().min(1),
});

/** A Word among the hardest in Games: its right and wrong answers, and the share right. */
const HardWordSchema = z.object({
  entryId: z.string(),
  lemma: z.string(),
  right: z.number().int().min(0),
  wrong: z.number().int().min(0),
  rightPercent: z.number().int().min(0).max(100),
});

/**
 * The first Kyiv day the Counters of the Editions were counted by day, or
 * `null` while none was: a period starting earlier is counted from it only.
 */
const CountedFromSchema = DaySchema.nullable();

/** «Вміст»: the Community Counters sums and the top Words of an Edition, over a period. */
export const AnalyticsContentSchema = z.object({
  known: z.number().int().min(0),
  unknown: z.number().int().min(0),
  saved: z.number().int().min(0),
  /** The Words most marked Known, Unknown and kept in Favorites, the most first. */
  top: z.object({
    known: z.array(TopWordSchema),
    unknown: z.array(TopWordSchema),
    saved: z.array(TopWordSchema),
  }),
  /** The Entries most seen, listened to and shared, the most first. */
  entries: z.object({
    seen: z.array(TopEntrySchema),
    listened: z.array(TopEntrySchema),
    shared: z.array(TopEntrySchema),
  }),
  /** The Words with the lowest share of right Game answers among those with at least 10, the hardest first. */
  hardest: z.array(HardWordSchema),
  countedFrom: CountedFromSchema,
});

export type AnalyticsContent = z.infer<typeof AnalyticsContentSchema>;

/** The Words not found by Search of a period: each query with its count, the most first. */
export const AnalyticsSearchNotFoundSchema = z.object({
  words: z.array(z.object({ word: z.string(), count: z.number().int().min(1) })),
});

export type AnalyticsSearchNotFound = z.infer<typeof AnalyticsSearchNotFoundSchema>;

/** How many Words of each week «Вміст» names among the most added to Favorites. */
export const FAVORITES_ADDS_PER_WEEK = 5;

/**
 * «Вміст»: the Favorites adds of each ISO week (by its Monday, UTC) that meets
 * the period, the newest first, each with the Words most added that week.
 */
export const AnalyticsFavoritesAddsSchema = z.object({
  weeks: z.array(
    z.object({
      /** The Monday of the ISO week, `YYYY-MM-DD`. */
      week: z.string(),
      /** At most `FAVORITES_ADDS_PER_WEEK` Words, the most added first. */
      words: z.array(
        z.object({ entryId: z.string(), lemma: z.string(), adds: z.number().int().min(1) }),
      ),
    }),
  ),
});

export type AnalyticsFavoritesAdds = z.infer<typeof AnalyticsFavoritesAddsSchema>;

/** How many Collection Links «Вміст» lists on one page. */
export const COLLECTION_LINKS_PAGE_SIZE = 50;

/** «Вміст»: one page of the Collection Links, newest first: no id of the link, an Entry or a reader. */
export const CollectionLinksPageSchema = z.object({
  links: z.array(
    z.object({
      name: z.string(),
      /** How many Entries the Collection held. */
      entries: z.number().int().min(0),
      createdAt: z.iso.datetime(),
    }),
  ),
  /** How many links the Edition filter holds, on every page. */
  total: z.number().int().min(0),
});

export type CollectionLinksPage = z.infer<typeof CollectionLinksPageSchema>;

/** «Онбординг і налаштування»: the questionnaire answers counted of an Edition, over a period. */
export const AnalyticsOnboardingSchema = z.object({
  answers: z.array(
    z.object({ question: z.string(), answer: z.string(), count: z.number().int().min(0) }),
  ),
  countedFrom: CountedFromSchema,
});

export type AnalyticsOnboarding = z.infer<typeof AnalyticsOnboardingSchema>;

/** How many people read the Editions (ADR 0163). */
export const ReaderCountsSchema = z.object({
  /** The Accounts, of every Edition whatever the filter. */
  registered: z.number().int().min(0),
  /**
   * The people active on the newest day of the period beyond the Accounts,
   * never below 0: a lower estimate, since PostHog counts only the readers
   * who share statistics. `null` while PostHog can't answer.
   */
  unregisteredAtLeast: z.number().int().min(0).nullable(),
  /** The switch-offs of anonymous statistics over the period. */
  statisticsOff: z.number().int().min(0),
  /** The Accounts with Sync records in the filtered Editions, a tombstone not one. */
  syncing: z.number().int().min(0),
});

export type ReaderCounts = z.infer<typeof ReaderCountsSchema>;

/**
 * The landing site's visits from Cloudflare Web Analytics over a period,
 * bots left out: `off` while its token or account is unset, `unavailable`
 * while Cloudflare can't answer. Visits and page views are counts only;
 * pages, referrers and countries are the most frequent first.
 */
export const LandingVisitsSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('off') }),
  z.object({ state: z.literal('unavailable') }),
  z.object({
    state: z.literal('ready'),
    visits: CountSchema,
    pageViews: CountSchema,
    /** Visits by day (UTC, as Cloudflare counts them), days without a visit left out. */
    visitsByDay: z.array(AnalyticsCountSchema),
    /** Page views by path. */
    pages: z.array(AnalyticsCountSchema),
    /** Visits by the referrer's host; the empty key is a direct visit. */
    referrers: z.array(AnalyticsCountSchema),
    /** Visits by country, as an ISO 3166 code. */
    countries: z.array(AnalyticsCountSchema),
    fetchedAt: FetchedAtSchema,
  }),
]);

export type LandingVisits = z.infer<typeof LandingVisitsSchema>;
