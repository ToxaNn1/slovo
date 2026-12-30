import { z } from 'zod';

import { CONTENT_RECORD_KINDS, ENTRY_KINDS } from '../record-kinds';
import { ContentTargetsSchema } from '../content-targets';
import { CorrectionTypeSchema } from '../correction';
import {
  CategorySchema,
  EditionIdSchema,
  FeatureSwitchesSchema,
  LevelsSchema,
  OnboardingNotificationTimesSchema,
  QuestionnaireSchema,
  WordCategorySchema,
} from '../edition';
import {
  ForceUpdateMinimumSchema,
  ForceUpdateMinimumsSchema,
  PlatformSchema,
  RuleSchema,
  RuleTargetsSchema,
  RuleVerdictSchema,
} from '../feature-switch-rules';
import { IdiomTypeSchema } from '../idiom';
import { WordIdSchema } from '../word';
import { FeedbackKindSchema } from '../feedback';
import { MistakeTypeSchema, ReportedRoundSchema } from '../mistake-report';
import { SupportCodeSchema } from '../support-code';
import { ADMIN_ERRORS } from './admin-errors';
import { procedure } from './procedure';
import { ReasonSchema } from './reason';
import { keepsAsText } from '../sync';
import { servicesContract } from './services';
import { AdminStudioActionSchema, AdminStudioLimitSchema, AdminStudioStateSchema } from '../studio';
import { RecordChangeSchema } from './sync';

/** An Edition the admin's global Edition filter offers. */
export const AdminEditionSchema = z.object({
  id: EditionIdSchema,
  /** The Edition's `displayName` from its config. */
  displayName: z.string().min(1),
});
export type AdminEdition = z.infer<typeof AdminEditionSchema>;

/** The periods of the admin's global period filter, shortest first. */
export const ADMIN_PERIODS = ['1d', '7d', '30d', '90d'] as const;
export const AdminPeriodSchema = z.enum(ADMIN_PERIODS);
export type AdminPeriod = z.infer<typeof AdminPeriodSchema>;

/** How many days each period covers. */
export const PERIOD_DAYS: Readonly<Record<AdminPeriod, number>> = {
  '1d': 1,
  '7d': 7,
  '30d': 30,
  '90d': 90,
};

/** One Sentry number of Якість, or none while Sentry can't be read. */
const QualityKpiSchema = z.discriminatedUnion('state', [
  z.object({
    state: z.literal('ok'),
    /** `null` while Sentry keeps no data for it. */
    value: z.number().nullable(),
    /** The same number a day earlier. */
    yesterday: z.number().nullable(),
    /** `value` is only a floor: Sentry has more than the backend counted (shown as «N+»). */
    atLeast: z.boolean(),
    /** When the backend read it of Sentry: its freshness. */
    fetchedAt: z.iso.datetime(),
    /** The latest read of Sentry failed and this is the last good number. */
    stale: z.boolean(),
  }),
  z.object({ state: z.literal('unavailable') }),
]);
export type QualityKpi = z.infer<typeof QualityKpiSchema>;

/** One CI run on `main`, as CI pushes it. */
export const CiRunSchema = z.object({
  runId: z.number().int().positive(),
  at: z.iso.datetime(),
  sha: z.string().regex(/^[0-9a-f]{7,40}$/),
  tests: z.number().int().nonnegative(),
  failedTests: z.array(z.string().min(1).max(500)).max(1000),
  coverage: z
    .array(
      z.object({
        package: z.string().min(1).max(100),
        lines: z.number().min(0).max(100),
        branches: z.number().min(0).max(100),
      }),
    )
    .max(100),
  jobs: z
    .array(
      z.object({
        name: z.string().min(1).max(200),
        seconds: z.number().nonnegative(),
        /** When the job ran; missing on the runs kept before 2026-11-13. */
        span: z.object({ startedAt: z.iso.datetime(), completedAt: z.iso.datetime() }).optional(),
      }),
    )
    .max(100),
});
export type CiRunInput = z.infer<typeof CiRunSchema>;

/**
 * The custom header every admin write carries (a CSRF guard, ADR 0088): a
 * page of another site cannot set it on a request that sends the cookie.
 */
export const ADMIN_WRITE_HEADER = 'x-slovo-admin';

/** The cookie of an admin session: `HttpOnly`, `Secure`, `SameSite=Strict`, under the admin API's path. */
export const ADMIN_SESSION_COOKIE = 'slovo_admin_session';

/** What an Аналітика read from PostHog may refuse with: the errors of every admin procedure, and PostHog down. */
const ANALYTICS_ERRORS = {
  ...ADMIN_ERRORS,
  ANALYTICS_UNAVAILABLE: { status: 503, message: 'PostHog недоступний' },
} as const;

/** The Edition id an Аналітика read takes for every Edition the backend serves, summed. */
export const ALL_EDITIONS = 'all';

/** The Edition an Аналітика read is of, or `all`. */
const AnalyticsEditionSchema = EditionIdSchema;

/**
 * Whose events a PostHog-backed Аналітика read counts, by the event's
 * `signedIn`: every event (an event sent before `signedIn` existed included),
 * or only those sent signed in or signed out.
 */
export const ANALYTICS_READERS = ['all', 'signedIn', 'signedOut'] as const;
export const AnalyticsReadersSchema = z.enum(ANALYTICS_READERS);
export type AnalyticsReaders = z.infer<typeof AnalyticsReadersSchema>;

/**
 * Which platform's events a PostHog-backed Аналітика read counts, by the
 * event's `platform`, or PostHog's own `$os_name` or `$os` for an event sent
 * before it existed: every platform, iOS or Android.
 */
export const ANALYTICS_PLATFORMS = ['all', 'ios', 'android'] as const;
export const AnalyticsPlatformSchema = z.enum(ANALYTICS_PLATFORMS);
export type AnalyticsPlatform = z.infer<typeof AnalyticsPlatformSchema>;

/**
 * The readers and platform filters of a PostHog-backed Аналітика read's
 * input: every reader of every platform when none.
 */
const readersFilter = {
  readers: AnalyticsReadersSchema.default('all'),
  platform: AnalyticsPlatformSchema.default('all'),
};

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
const overDays = <Before extends z.core.$ZodLooseShape, After extends z.core.$ZodLooseShape>(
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
const FetchedAtSchema = z.iso.datetime();

const CountSchema = z.number().int().min(0);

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
const AnalyticsOverviewSchema = z.object({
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
const AnalyticsAudienceSchema = z.object({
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
const AnalyticsGamesSchema = z.object({
  /** The Games of each Game Mode, the most started first. */
  games: z.array(GameModeCountsSchema),
  fetchedAt: FetchedAtSchema,
});
export type AnalyticsGames = z.infer<typeof AnalyticsGamesSchema>;

/** «Екрани» of an Edition over a period, from PostHog. */
const AnalyticsScreensSchema = z.object({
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
const AnalyticsHabitsSchema = z.object({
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
const AnalyticsSnapshotsSchema = z.object({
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
const AnalyticsOnboardingChoicesSchema = z.object({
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
const AnalyticsPickChoicesSchema = z.object({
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
const AnalyticsContentUseSchema = z.object({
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
const postHogTab = ({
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
const VariantResultsSchema = z.object({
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
const AnalyticsContentSchema = z.object({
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
const AnalyticsSearchNotFoundSchema = z.object({
  words: z.array(z.object({ word: z.string(), count: z.number().int().min(1) })),
});
export type AnalyticsSearchNotFound = z.infer<typeof AnalyticsSearchNotFoundSchema>;

/** How many Words of each week «Вміст» names among the most added to Favorites. */
export const FAVORITES_ADDS_PER_WEEK = 5;

/**
 * «Вміст»: the Favorites adds of each ISO week (by its Monday, UTC) that meets
 * the period, the newest first, each with the Words most added that week.
 */
const AnalyticsFavoritesAddsSchema = z.object({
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
const CollectionLinksPageSchema = z.object({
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
const AnalyticsOnboardingSchema = z.object({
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
  /**
   * The people active on the newest day of the period on each platform, by
   * the event's `platform` (older events: `$os_name` or `$os`). `null` while PostHog can't
   * answer.
   */
  activeByPlatform: z
    .object({ ios: z.number().int().min(0), android: z.number().int().min(0) })
    .nullable(),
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

/** A role of an Admin user: Власник (`owner`) or Адмін (`admin`). */
const AdminRoleSchema = z.enum(['owner', 'admin']);

/** The signed-in Admin user. */
const SignedInAdminSchema = z.object({ email: z.string(), role: AdminRoleSchema });

/** The data of a wrong sign-in code: the attempts left. */
export const WrongCodeSchema = z.object({ attemptsLeft: z.number().int().min(0) });

/** The data of a blocked sign-in email: how long it stays blocked. */
export const SignInBlockedSchema = z.object({ retryAfterSeconds: z.number().int().positive() });

/**
 * What a sign-in step may refuse with: a wrong code with the attempts left,
 * the email blocked, or a TOTP that is on but that this Deployment's
 * `AUTH_SECRET` does not open, which only `pnpm admin totp reset` sets up again.
 */
const SIGN_IN_ERRORS = {
  NOT_FOUND: ADMIN_ERRORS.NOT_FOUND,
  FORBIDDEN: ADMIN_ERRORS.FORBIDDEN,
  UNAUTHORIZED: { message: 'The code is wrong or has expired', data: WrongCodeSchema },
  TOO_MANY_REQUESTS: {
    message: 'Too many failed attempts: the email is blocked for a while',
    data: SignInBlockedSchema,
  },
  CONFLICT: { message: 'The TOTP cannot be read here: a server command resets it' },
} as const;

const EmailSchema = z.string().trim().max(320).pipe(z.email());
const CodeSchema = z.string().trim().min(1).max(20);

/** A role given to a person. */
const PersonRoleSchema = z.strictObject({
  email: EmailSchema,
  role: AdminRoleSchema,
  /** A fresh TOTP of the caller, which the role Власник takes. */
  totp: CodeSchema.optional(),
  reason: ReasonSchema,
});

/** Why the backend refuses a write of the switches, with the name it refuses. */
export const SwitchRefusalSchema = z.object({
  refusal: z.enum(['unknown-edition', 'unknown-feature', 'unavailable-feature', 'dependency-off']),
  /** The feature refused: the one written, or the switch it depends on that is off for everyone. */
  feature: z.string(),
});

/** The errors of a write of the switches. */
const SWITCH_WRITE_ERRORS = {
  ...ADMIN_ERRORS,
  BAD_REQUEST: { message: 'The switch is refused', data: SwitchRefusalSchema },
} as const;

/** Why the backend refuses a write of people or Агент tokens, by name. */
export const AccessRefusalSchema = z.object({
  refusal: z.enum(['taken', 'self', 'unknown', 'name-taken']),
});

/** The errors of a Безпека write: a refusal by name answers 409. */
const ACCESS_WRITE_ERRORS = {
  ...ADMIN_ERRORS,
  CONFLICT: { message: 'The write is refused', data: AccessRefusalSchema },
} as const;

/**
 * The errors of a change of a person's role or access: those of every
 * Безпека write, and the one active Власник left, whom no one demotes or removes.
 */
const OWNER_WRITE_ERRORS = {
  ...ACCESS_WRITE_ERRORS,
  PRECONDITION_FAILED: { message: 'The last active Власник keeps their role and access' },
} as const;

/** What giving the role Власник may refuse with: it takes a fresh TOTP of the caller. */
const OWNER_GRANT_ERRORS = {
  TOTP_REQUIRED: { status: 400, message: 'The role Власник is given with a fresh TOTP' },
  WRONG_CODE: {
    status: 400,
    message: 'The TOTP code is wrong or already used',
    data: WrongCodeSchema,
  },
  TOO_MANY_REQUESTS: {
    message: 'Too many wrong codes: the TOTP is blocked for a while',
    data: SignInBlockedSchema,
  },
} as const;

/** An Агент's name: lower-case letters, digits and hyphens. */
const AgentNameSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9-]{1,40}$/);

/**
 * What an Edition declares of each feature, its Rules and its force-update
 * minimums. An output, so `states` is a plain object that stays open to a new
 * Feature Switch (ADR 0031).
 */
const SwitchesOfEditionSchema = z.object({
  states: z.object(FeatureSwitchesSchema.shape),
  rules: z.array(RuleSchema),
  minimums: ForceUpdateMinimumsSchema,
});

/** The kinds of record the content write API writes. */
const ContentRecordKindSchema = z.enum(CONTENT_RECORD_KINDS);

/**
 * The kinds of record a flag names. A Crossword day takes no flag, so the
 * Content queue's flags keep their kinds (ADR 0031).
 */
const FlaggableKindSchema = ContentRecordKindSchema.exclude(['crosswordDay']);

/** What every content procedure can be refused with. */
const contentProcedure = procedure.errors({
  /** No Власник yet, an Edition the backend doesn't serve, or an unknown or reviewed batch, or an unknown record. */
  NOT_FOUND: { message: 'Not found' },
  /** No Агент token, an unknown or revoked one, or the app's Session. */
  UNAUTHORIZED: { message: 'Content is written by an Агент token or an admin session' },
  /** An admin session's write without the admin header. */
  FORBIDDEN: { message: 'An admin session writes content with the admin header' },
  NOT_IMPORTED: { status: 409, message: "The Edition's content is not imported" },
});

/** The data of a REFUSED write: each refusal names the content rule it breaks. */
export const ContentRefusalsSchema = z.object({
  refusals: z.array(
    z.object({
      rule: z.string(),
      entryId: z.string().optional(),
      field: z.string().optional(),
      message: z.string(),
    }),
  ),
});

/** The data of a STALE write: the record's version now. */
export const StaleWriteSchema = z.object({ currentVersion: z.number().int().positive() });

/** What a write is refused with besides the common refusals. */
const writeErrors = {
  /** The save breaks the content rules: each refusal names its rule. */
  REFUSED: {
    status: 422,
    message: 'The record breaks a content rule',
    data: ContentRefusalsSchema,
  },
  /** The record changed after the version the write saw. */
  STALE: {
    status: 409,
    message: 'The record changed since the version the write saw',
    data: StaleWriteSchema,
  },
} as const;

const recordPath = '/admin/content/{editionId}/records/{kind}';

/** A Word's live Illustration, as the content editor shows it (ADR 0099). */
const LiveIllustrationSchema = z.object({
  hash: z.string(),
  /** The file in the Media Store. */
  url: z.url(),
});

/**
 * An Illustration file in base64: room for a file somewhat over the 150 KB
 * limit, so the backend refuses it by the rule's name.
 */
const IllustrationFileSchema = z.base64().max(1_000_000);

/** The Words list's filter by Recordings: in every declared Narrator Voice, or in fewer (ADR 0195). */
export const RecordingsFilterSchema = z.enum(['complete', 'incomplete']);
export type RecordingsFilter = z.infer<typeof RecordingsFilterSchema>;

/** A record as the content editor lists it. */
const ContentRecordSummarySchema = z.object({
  id: z.string(),
  kind: ContentRecordKindSchema,
  /** The lemma, expression, form, title, name or date the record is known by. */
  label: z.string(),
  /** Words and Corrections only: the Category the record belongs to. */
  categoryId: z.string().optional(),
  retired: z.boolean(),
  recordVersion: z.number().int().positive(),
  /** Words only: its Recordings as «N з M» (ADR 0195). */
  recordings: z
    .object({
      /** The declared Narrator Voices the Word has every Recording Kind of live in. */
      live: z.number().int().nonnegative(),
      /** The Edition's declared Narrator Voices. */
      of: z.number().int().positive(),
      /** Whether the Word is on the list of Words in all voices: the job records the missing ones. */
      allVoices: z.boolean(),
    })
    .optional(),
});

/** A count on one Kyiv day `YYYY-MM-DD`, as the charts of the admin draw them. */
const DayCountSchema = z.object({
  date: z.iso.date(),
  count: z.number().int().nonnegative(),
});

/**
 * The sign-in limits of the public API whose refusals Безпека counts, in the
 * order a request meets them: a Sign-in code request, a check, Google, Apple.
 */
export const SIGN_IN_LIMITS = [
  'codeRequestsPerIp',
  'codesPerEmail',
  'codesPerEmailPerDay',
  'codeChecksPerIp',
  'codeChecksPerEmailPerDay',
  'googleSignInsPerIp',
  'appleSignInsPerIp',
] as const;
export const SignInLimitSchema = z.enum(SIGN_IN_LIMITS);
export type SignInLimit = z.infer<typeof SignInLimitSchema>;

/** The limits of the public API besides signing in whose refusals Безпека counts: the Words not found by Search. */
export const COUNTER_LIMITS = ['searchNotFoundPerIp'] as const;
export type CounterLimit = (typeof COUNTER_LIMITS)[number];
/** A limit whose refusals Безпека counts. */
export type CountedLimit = SignInLimit | CounterLimit;

/** One reader Account in the Безпека list. */
export const AccountRowSchema = z.object({
  id: z.string(),
  email: z.string(),
  createdAt: z.string(),
  /** The Google and Apple sign-in methods recorded for it; a Sign-in code reaches every Account. */
  signInMethods: z.array(z.enum(['google', 'apple'])),
});
export type AccountRow = z.infer<typeof AccountRowSchema>;

/** An Entry as the content database keeps it now: its kind, its fields and whether it is retired. */
const KeptEntrySchema = z.object({
  kind: z.enum(ENTRY_KINDS),
  fields: z.record(z.string(), z.unknown()),
  retired: z.boolean(),
});

/**
 * One reader Account on its own page in Безпека: its row and, for
 * every Edition it syncs, the records Sync keeps of it, as a pull answers
 * them, in the order they were kept, a tombstone left out, and the Entries
 * its Favorites, Collections, Hidden Entries and «Знаю» / «Не знаю» marks
 * name, as the content database keeps them now; an id the Edition has no
 * record of has none. Its Sessions, newest first, are when each began and
 * was last used, with no id, token, IP address or user agent.
 */
export const AccountDetailSchema = AccountRowSchema.extend({
  sessions: z.array(z.object({ startedAt: z.string(), lastUsedAt: z.string() })),
  editions: z.array(
    z.object({
      editionId: z.string(),
      records: z.array(RecordChangeSchema),
      entries: z.array(KeptEntrySchema.extend({ id: z.string() })),
    }),
  ),
});
export type AccountDetail = z.infer<typeof AccountDetailSchema>;

/** How many Accounts Безпека lists on one page. */
export const ACCOUNTS_PAGE_SIZE = 50;

/** How many anonymous readers Безпека lists on one page. */
export const ANONYMOUS_READERS_PAGE_SIZE = 50;

/**
 * One reader as PostHog keeps them, by the Install id alone: never an
 * Account id, an email or a Session, and nothing that leads to an Account.
 */
export const AnonymousReaderSchema = z.object({
  installId: z.string(),
  /** The reader's Support code, derived from the Install id as the app shows it (ADR 0245). */
  supportCode: SupportCodeSchema,
  /** The Editions the reader's Analytics events came from, in order. */
  editionIds: z.array(z.string()),
  firstSeenAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
  /** The Відвідини the reader began. */
  visits: z.number().int().nonnegative(),
  /** Every Analytics event of the reader. */
  events: z.number().int().nonnegative(),
  /** The platform of the reader's newest event, or null when it said none. */
  platform: PlatformSchema.nullable(),
});
export type AnonymousReader = z.infer<typeof AnonymousReaderSchema>;

/** How many Visits one anonymous reader's page lists at a time. */
export const ANONYMOUS_READER_VISITS_PAGE_SIZE = 20;

/**
 * One anonymous reader's own page in Безпека, by the Install id alone: the
 * head of `AnonymousReaderSchema`, then a card each of the reader's path.
 * Never an Account id, an email or a Session, and nothing that leads to an
 * Account.
 */
export const AnonymousReaderDetailSchema = AnonymousReaderSchema.extend({
  /** The page of the reader's Відвідини asked, newest first, with how many there are. */
  visitPage: z.object({
    visits: z.array(
      z.object({
        beganAt: z.iso.datetime(),
        /** How long the Visit lasted. */
        seconds: CountSchema,
      }),
    ),
    total: CountSchema,
  }),
  /** The screens the reader opened (key: the screen's route), the most first. */
  screens: z.array(z.object({ screen: z.string(), count: CountSchema })),
  /** The reader's taps of each named control on each screen, the most first. */
  taps: z.array(z.object({ screen: z.string(), control: z.string(), count: CountSchema })),
  /** The reader's Games by Game Mode. */
  games: z.array(
    z.object({
      mode: z.string(),
      started: CountSchema,
      finished: CountSchema,
      won: CountSchema,
    }),
  ),
  /** The reader's events of each name on each Kyiv day, the newest day first. */
  eventsByDay: z.array(z.object({ day: z.iso.date(), event: z.string(), count: CountSchema })),
  /** The device facts of the reader's newest event; none without one. Each fact is null when the event lacked it. */
  device: z
    .object({
      device: z.string().nullable(),
      osVersion: z.string().nullable(),
      appVersion: z.string().nullable(),
      language: z.string().nullable(),
      timeZone: z.string().nullable(),
      screenSize: z.string().nullable(),
    })
    .nullable(),
  /** The Variant the reader is in of each A/B Feature Switch, by feature. */
  variants: z.array(z.object({ feature: z.string(), variant: z.string() })),
});
export type AnonymousReaderDetail = z.infer<typeof AnonymousReaderDetailSchema>;

/** How many records the content editor lists on one page. */
export const CONTENT_PAGE_SIZE = 50;

/** How many rows of the Action log Безпека lists on one page. */
export const ACTION_PAGE_SIZE = 50;

/** The Edition card: what the Edition registry holds of an Edition, shown read-only (story 44). */
const EditionCardSchema = z.object({
  id: EditionIdSchema,
  displayName: z.string().min(1),
  locale: z.string(),
  /** The Categories of Words with their Subcategories (ADR 0239), which the Word editor offers. */
  categories: z.array(WordCategorySchema),
  correctionCategories: z.array(CategorySchema),
  levels: LevelsSchema,
  /** The onboarding questions and their options, which name the counted answers in Аналітика. */
  questionnaire: QuestionnaireSchema,
  /** The Notification times «Коли нагадати?» offers, which name its counted buckets. */
  onboardingNotificationTimes: OnboardingNotificationTimesSchema,
  /** The Badges the Edition chooses, which name an Account's earned Badges. */
  badges: z.array(z.object({ id: z.string(), name: z.string() })),
  /** The Moods the Edition offers, which name an Account's chosen Moods. */
  moods: z.array(z.object({ id: z.string(), name: z.string() })),
  /** The Narrator Voices the Edition offers, which name an Account's chosen voice. */
  narratorVoices: z.array(z.object({ id: z.string(), name: z.string() })),
  /** The lowercase vowels a Stress may fall on; none for a language that marks no Stress. */
  stressVowels: z.array(z.string()),
  /** The Game Modes' titles in the Edition's strings, which name the Games in Аналітика. */
  gameModes: z.array(z.object({ id: z.string(), name: z.string() })),
});

/**
 * What a write answers (ADR 0090, 0220): `published` at once, an Admin
 * user's write, with the content version it published; or `held` as a Draft
 * of its Batch, an Агент's, with the record version it will publish at and
 * the Edition's content version, which it left unchanged. One object with a
 * status, not a union: the description of `/v1` (ADR 0031) keeps every field.
 */
const WrittenSchema = z.object({
  status: z.enum(['published', 'held']),
  id: z.string(),
  recordVersion: z.number().int().positive(),
  contentVersion: z.number().int().positive(),
  batchId: z.string(),
  /** Words only, published only: whether the Word's Recordings no longer read its text. */
  needsNewRecording: z.boolean().optional(),
});

/** Every batch's writes name it: one CLI run, or one admin save. */
const BatchIdSchema = z.uuid();

/** A Batch's short description, which the Content queue shows on its card. */
const BatchDescriptionSchema = z.string().trim().min(1).max(200);

/** The content report: counts of the live records per kind and Category. */
const ContentReportSchema = z.object({
  words: z.number().int(),
  retiredWords: z.number().int(),
  wordsPerCategory: z.array(
    z.object({ categoryId: z.string(), displayName: z.string(), words: z.number().int() }),
  ),
  rarity: z.array(z.object({ rarity: z.number().int(), words: z.number().int() })),
  coverage: z.object({
    examples: z.number().int(),
    synonyms: z.number().int(),
    etymology: z.number().int(),
    stress: z.number().int(),
    region: z.number().int(),
  }),
  corrections: z.number().int(),
  retiredCorrections: z.number().int(),
  correctionsPerType: z.array(
    z.object({ correctionType: CorrectionTypeSchema, corrections: z.number().int() }),
  ),
  correctionsPerCategory: z.array(
    z.object({ categoryId: z.string(), displayName: z.string(), corrections: z.number().int() }),
  ),
  idioms: z.number().int(),
  retiredIdioms: z.number().int(),
  idiomsPerType: z.array(z.object({ idiomType: IdiomTypeSchema, idioms: z.number().int() })),
  /**
   * The media gaps (ADR 0099): live Words without a live Recording per Narrator Voice,
   * the live Words awaiting recording (missing in at least one Voice), and without an Illustration.
   */
  media: z.object({
    withoutRecording: z.array(z.object({ narratorVoice: z.string(), words: z.number().int() })),
    awaitingRecording: z.number().int(),
    withoutIllustration: z.number().int(),
  }),
});

/**
 * The content write API (ADR 0090, 0220): every write is checked by the
 * shared content rules; an Admin user's is published at once as a new content
 * version, an Агент's is held as a Draft of its Batch.
 */
const contentWriteContract = {
  openBatch: contentProcedure
    .route({
      method: 'POST',
      path: '/admin/content/{editionId}/batches',
      summary: 'Open a batch of content writes',
      description:
        "An Агент's Batch is held: its writes are Drafts until the owner publishes or rejects it in the Content queue (ADR 0220). An Агент with too many open Batches is REFUSED by the rule `limit`.",
      tags: ['admin'],
    })
    .errors({ REFUSED: writeErrors.REFUSED })
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        /** What the Batch is about, shown on its card in the Content queue. */
        description: BatchDescriptionSchema.optional(),
      }),
    )
    .output(z.object({ batchId: BatchIdSchema })),
  create: contentProcedure
    .route({
      method: 'POST',
      path: recordPath,
      summary: 'Create a record; the backend issues its id',
      tags: ['admin'],
    })
    .errors(writeErrors)
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        kind: ContentRecordKindSchema,
        batchId: BatchIdSchema,
        /** The record's fields without its id. */
        fields: z.record(z.string(), z.unknown()),
        reason: ReasonSchema.optional(),
      }),
    )
    .output(WrittenSchema),
  uploadIllustration: contentProcedure
    .route({
      method: 'PUT',
      path: '/admin/content/{editionId}/records/word/{id}/illustration',
      summary: "Upload a Word's Illustration: checked, kept in the Media Store and published",
      description:
        'A PNG, square, at most 150 KB. It becomes the live Illustration, retires the one it replaces and raises the content version (ADR 0099).',
      tags: ['admin'],
    })
    .errors({ REFUSED: writeErrors.REFUSED })
    .input(
      z.strictObject({ editionId: EditionIdSchema, id: z.string(), png: IllustrationFileSchema }),
    )
    .output(
      z.object({
        contentVersion: z.number().int().positive(),
        illustration: LiveIllustrationSchema,
      }),
    ),
  addOtherVoices: contentProcedure
    .route({
      method: 'POST',
      path: '/admin/content/{editionId}/records/word/{id}/voices',
      summary:
        'Put a Word on the list of Words in all voices: the next run of the Recordings job records it in the missing Narrator Voices',
      description:
        'An Admin user only, at one confirmation and no reason; an Агент token is refused. It leaves an Action log row. The request stays, so a later change of the Lemma or Stress records the Word again in every voice (ADR 0195).',
      tags: ['admin'],
    })
    .errors({
      /** The Word is retired or gone, or it is on the list already. */
      NOT_ADDABLE: {
        status: 409,
        message: 'The Word is not live, or it is on the list of Words in all voices already',
        data: z.object({ reason: z.enum(['not-live', 'listed']) }),
      },
    })
    .input(z.strictObject({ editionId: EditionIdSchema, id: z.string().min(1).max(200) }))
    .output(z.object({ id: z.string() })),
  edit: contentProcedure
    .route({
      method: 'PUT',
      path: `${recordPath}/{id}`,
      summary: "Replace a record's fields",
      tags: ['admin'],
    })
    .errors(writeErrors)
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        kind: ContentRecordKindSchema,
        id: z.string(),
        batchId: BatchIdSchema,
        /** The record version the edit was made from. */
        recordVersion: z.number().int().positive(),
        fields: z.record(z.string(), z.unknown()),
        reason: ReasonSchema.optional(),
      }),
    )
    .output(WrittenSchema),
  retire: contentProcedure
    .route({
      method: 'POST',
      path: `${recordPath}/{id}/retire`,
      summary: 'Retire a record: it stays, marked retired',
      tags: ['admin'],
    })
    .errors(writeErrors)
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        kind: ContentRecordKindSchema,
        id: z.string(),
        batchId: BatchIdSchema,
        recordVersion: z.number().int().positive(),
        /**
         * The Word that replaces a Retired Word, so the reader's records move
         * to it (ADR 0214): a live Word of the Edition, never the Word itself.
         */
        replacedBy: WordIdSchema.optional(),
        reason: ReasonSchema.optional(),
      }),
    )
    .output(WrittenSchema),
  flag: contentProcedure
    .route({
      method: 'POST',
      path: `${recordPath}/{id}/flag`,
      summary: 'Flag a record for the Content queue',
      description:
        'A flag changes no content: it is an Action log row the Content queue lists. The same flag of the caller still open is kept as it is; an Агент with too many open flags is REFUSED by the rule `limit`.',
      tags: ['admin'],
    })
    .errors({ REFUSED: writeErrors.REFUSED })
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        kind: FlaggableKindSchema,
        id: z.string(),
        batchId: BatchIdSchema,
        reason: ReasonSchema,
      }),
    )
    .output(z.object({ id: z.string(), batchId: z.string() })),
  record: contentProcedure
    .route({
      method: 'GET',
      path: `${recordPath}/{id}`,
      summary: "A record's fields and its record version, which an edit is made from",
      tags: ['admin'],
    })
    .input(
      z.strictObject({ editionId: EditionIdSchema, kind: ContentRecordKindSchema, id: z.string() }),
    )
    .output(
      z.object({
        fields: z.record(z.string(), z.unknown()),
        recordVersion: z.number().int().positive(),
        retired: z.boolean(),
        /** Words only: whether the Word's Recordings no longer read its text. */
        needsNewRecording: z.boolean().optional(),
        /** Words only: the live Illustration, when the Word has one. */
        illustration: LiveIllustrationSchema.optional(),
        /**
         * Curated Collections only: when the collection appears on the rail.
         * Once it has passed, a change of its publish date is refused.
         */
        appearedAt: z.iso.datetime().optional(),
        /**
         * Entries only: the first source refused the quote check's fetch (a
         * 403, 429 or 5xx), when; the check asks it again a day later and the
         * record stays unchecked until it answers.
         */
        sourceRefused: z.object({ status: z.number().int(), at: z.iso.datetime() }).optional(),
      }),
    ),
  records: contentProcedure
    .route({
      method: 'GET',
      path: recordPath,
      summary:
        'The records of a kind, for the content editor: by a text query and a Category, retired ones on request, a page of 50 at a time with the count of every match',
      tags: ['admin'],
    })
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        kind: ContentRecordKindSchema,
        query: z.string().max(200).optional(),
        retired: z.stringbool().optional(),
        /** Only the records of this Category; a kind without Categories then lists none. */
        categoryId: z.string().min(1).max(200).optional(),
        /** Only the records of these ids, at most a page of them; an unknown id lists none. */
        ids: z.array(z.string().min(1).max(200)).max(CONTENT_PAGE_SIZE).optional(),
        /** Words only: those recorded in every declared Narrator Voice, or in fewer (ADR 0195); another kind then lists none. */
        recordings: RecordingsFilterSchema.optional(),
        /** The page from 1, of `CONTENT_PAGE_SIZE` records in label order; past the last one it lists none. */
        page: z.coerce.number<number>().int().positive().optional(),
      }),
    )
    .output(
      z.object({
        records: z.array(ContentRecordSummarySchema),
        /** How many records match, on every page. */
        total: z.number().int().nonnegative(),
      }),
    ),
  unchecked: contentProcedure
    .route({
      method: 'GET',
      path: '/admin/content/{editionId}/unchecked/{kind}',
      summary:
        'The next live record of a kind not checked yet, for «Перегляд», with the count of them all',
      description:
        'Records whose last change came in the newest batch come first. A record is checked at the record version an Admin user marked; any later write leaves it unchecked again.',
      tags: ['admin'],
    })
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        kind: ContentRecordKindSchema,
        /** How many of them the reader passed by in «Перегляд» with no answer; the record after them comes. */
        skip: z.coerce.number<number>().int().nonnegative().optional(),
      }),
    )
    .output(
      z.object({
        /** How many live records of the kind are not checked. */
        total: z.number().int().nonnegative(),
        /** The first of them after `skip`; none when every record is checked or skipped. */
        record: z
          .object({
            id: z.string(),
            fields: z.record(z.string(), z.unknown()),
            recordVersion: z.number().int().positive(),
          })
          .optional(),
      }),
    ),
  check: contentProcedure
    .route({
      method: 'POST',
      path: `${recordPath}/{id}/check`,
      summary: 'Mark a record checked at its record version: no content changes, an Action log row',
      description: 'An Admin user only, with no reason; an Агент token is refused.',
      tags: ['admin'],
    })
    .errors({ STALE: writeErrors.STALE })
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        kind: ContentRecordKindSchema,
        id: z.string(),
        recordVersion: z.number().int().positive(),
      }),
    )
    .output(z.object({ id: z.string(), recordVersion: z.number().int().positive() })),
  checkAll: contentProcedure
    .route({
      method: 'POST',
      path: '/admin/content/{editionId}/unchecked/{kind}/check',
      summary:
        'Mark every live record of a kind not checked yet checked at its record version, at one confirmation',
      description:
        'An Admin user only, with a reason; an Агент token is refused. Each record leaves the Action log row of a single check, with the reason; `total` is the count the confirmation named, and a different count now is refused.',
      tags: ['admin'],
    })
    .errors({
      CHANGED: {
        status: 409,
        message: 'The records not checked changed since the count the confirmation named',
        data: z.object({ total: z.number().int().nonnegative() }),
      },
    })
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        kind: ContentRecordKindSchema,
        /** How many records the confirmation named. */
        total: z.number().int().positive(),
        /** Why, kept in each record's Action log row. */
        reason: ReasonSchema,
      }),
    )
    .output(z.object({ checked: z.number().int().nonnegative() })),
  report: contentProcedure
    .route({
      method: 'GET',
      path: '/admin/content/{editionId}/report',
      summary: "Counts of the content against the Edition's content targets",
      tags: ['admin'],
    })
    .input(z.strictObject({ editionId: EditionIdSchema }))
    .output(
      z.object({
        contentVersion: z.number().int().positive(),
        report: ContentReportSchema,
        targets: ContentTargetsSchema,
        /** Each target the content falls short of. */
        missed: z.array(z.object({ target: z.string(), message: z.string() })),
        /**
         * The quote check: records changed since their last check, and
         * records whose quote was not found on their source page.
         */
        quoteCheck: z.object({
          unverified: z.number().int().nonnegative(),
          failed: z.number().int().nonnegative(),
        }),
      }),
    ),
};

/** A batch of the Content queue's procedures is named by its id. */
const QueueBatchSchema = z.object({
  id: z.string(),
  editionId: EditionIdSchema,
  /** The Агент token's name the batch came from. */
  author: z.string(),
  createdAt: z.string(),
  /** What the Агент said the Batch is about; none when it said nothing. */
  description: z.string().nullable(),
  /** Records the batch created. */
  added: z.number().int().nonnegative(),
  /** Records the batch edited or retired. */
  changed: z.number().int().nonnegative(),
  /** Whether its records exceed the alert limit (ADR 0090): «понад поріг», else «готова». */
  overLimit: z.boolean(),
  /** What its held Drafts are now: it changes with every write, edit or withdrawal of one. */
  revision: z.string(),
});

/** What a Draft writes, as one short text: the same while its write is the same. */
const DraftRevisionSchema = z.string().min(1).max(100);

/** The Drafts a call names that are not as the caller saw them. */
const ChangedDraftsSchema = z.object({
  records: z.array(z.object({ kind: ContentRecordKindSchema, id: z.string() })),
});

/** A Draft changed since the caller read it; nothing is written. */
const draftsChanged = {
  CHANGED: {
    status: 409,
    message: 'A Draft changed since it was read: read the Batch again',
    data: ChangedDraftsSchema,
  },
} as const;

/** A record's fields, as a Draft or the live content keeps them. */
const RecordFieldsSchema = z.record(z.string(), z.unknown());

/** What every record a batch wrote shows in the Batch window. */
const queueBatchRecordBase = {
  kind: ContentRecordKindSchema,
  id: z.string(),
  /** The lemma, expression, form, title, name or date the record is known by after the batch. */
  label: z.string(),
  /** A short line: the Definition, meaning, Correction or the like. */
  line: z.string(),
  /** The record's fields after the batch: its Draft's, or what the batch published. */
  fields: RecordFieldsSchema,
  /**
   * A held Batch's Draft: `held` until the owner decides, then `published`,
   * `skipped` (stale or refused when published) or `returned` to the Агент.
   * A batch published before ADR 0220 has its records `published`.
   */
  outcome: z.enum(['held', 'published', 'skipped', 'returned']),
};

/** A record a batch wrote: what the batch did to it, by its first and last write. */
const QueueBatchRecordSchema = z.object({
  ...queueBatchRecordBase,
  /** `added`: the batch created it; `retired`: the batch retired it; `changed`: it edited it. */
  change: z.enum(['added', 'changed', 'retired']),
  /**
   * For a changed or retired record, its live fields beside the Draft's (for a
   * batch published before ADR 0220, its fields before the batch); none for an added one.
   */
  before: RecordFieldsSchema.nullable(),
  /** A held Draft's revision, which its publish and its edit name; none once it is not held. */
  revision: DraftRevisionSchema.optional(),
});

/** An open flag: an Агент's or the quote check's note on a record. */
const QueueFlagSchema = z.object({
  /** The flag's Action log row. */
  id: z.number().int().positive(),
  editionId: EditionIdSchema,
  kind: FlaggableKindSchema,
  recordId: z.string(),
  /** The Агент's name, or `quote-check`. */
  author: z.string(),
  explanation: z.string(),
  at: z.string(),
});

/** A Mistake Report still to check. */
const QueueReportSchema = z.object({
  id: z.string(),
  editionId: EditionIdSchema,
  entryId: z.string(),
  type: MistakeTypeSchema,
  comment: z.string(),
  /** For a report of type `options`, the pick Round as the reader saw it; none for another type. */
  round: ReportedRoundSchema.nullable(),
  appVersion: z.string(),
  contentVersion: z.number().int(),
  receivedAt: z.string(),
  /** The Entry reported as the content database keeps it now; none when the Edition has no record of its id. */
  entry: KeptEntrySchema.nullable(),
  /** The email of the signed-in reader's Account; none for an anonymous report or a deleted Account. */
  accountEmail: z.string().nullable(),
});

const queuePath = '/admin/content-queue';

/**
 * The Content queue (ADR 0090, 0220): the Агент Batches held for the owner,
 * the open flags and the Mistake Reports. Every write takes the
 * admin header and a reason; an Агент token is refused. An Агент reads the
 * records of its own batches; a Batch reader token (the local Агент) reads
 * every batch and its records.
 */
const contentQueueContract = {
  batches: procedure
    .route({
      method: 'GET',
      path: `${queuePath}/batches`,
      summary: 'The Агент batches held for the owner, oldest first',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ editionId: EditionIdSchema.optional() }))
    .output(z.object({ batches: z.array(QueueBatchSchema) })),
  batchRecords: procedure
    .route({
      method: 'GET',
      path: `${queuePath}/batches/{batchId}/records`,
      summary: 'The records a batch created, edited or retired, in the order it first wrote them',
      description:
        "A held Batch's Drafts, kept after it is published or rejected; a batch published before ADR 0220 is read from its Action log rows. An unknown batch is NOT_FOUND.",
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ batchId: BatchIdSchema }))
    .output(
      z.object({
        records: z.array(QueueBatchRecordSchema),
        /** The held Batch's revision these records are of, as `batches` lists it; none for a batch not held. */
        revision: z.string().optional(),
      }),
    ),
  publishBatch: procedure
    .route({
      method: 'POST',
      path: `${queuePath}/batches/{batchId}/publish`,
      summary: "Publishes a held Batch's ticked Drafts as one content version and returns the rest",
      description:
        'Each ticked Draft, in the Batch order, goes through the ordinary save; one whose record changed since or which the checks now refuse is skipped. Each ticked Draft names the revision it was read at: when one still held changed since, or names none, the publish is CHANGED and writes nothing. The unticked Drafts return to the Агент and the Batch closes (ADR 0220). A Batch not held or closed is NOT_FOUND.',
      tags: ['admin'],
    })
    .errors({ ...ADMIN_ERRORS, ...draftsChanged })
    .input(
      z.strictObject({
        batchId: BatchIdSchema,
        /** The ticked Drafts, by record, each at the revision `batchRecords` answered. */
        records: z
          .array(
            z.strictObject({
              kind: ContentRecordKindSchema,
              id: z.string().min(1).max(200),
              revision: DraftRevisionSchema.optional(),
            }),
          )
          .max(10_000),
        reason: ReasonSchema,
      }),
    )
    .output(
      z.object({
        /** The Edition's content version after the publish; unchanged when nothing was published. */
        contentVersion: z.number().int().positive(),
        published: z.array(z.string()),
        skipped: z.array(z.string()),
        returned: z.array(z.string()),
      }),
    ),
  rejectBatch: procedure
    .route({
      method: 'POST',
      path: `${queuePath}/batches/{batchId}/reject`,
      summary: 'Returns every Draft of a held Batch to the Агент and closes it',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ batchId: BatchIdSchema, reason: ReasonSchema }))
    .output(z.object({ returned: z.array(z.string()) })),
  withdrawDrafts: procedure
    .route({
      method: 'POST',
      path: `${queuePath}/batches/{batchId}/withdraw`,
      summary: 'Returns the named Drafts of a held Batch before it is published',
      description:
        "The Агент withdraws from its own held Batch, an Admin user from any: each named Draft still held returns, as an unticked one does on a publish; a name not held is left out of `returned`. The Batch closes once it holds no Draft. A Batch not held, closed or another Агент's is NOT_FOUND.",
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(
      z.strictObject({
        batchId: BatchIdSchema,
        records: z
          .array(z.strictObject({ kind: ContentRecordKindSchema, id: z.string().min(1).max(200) }))
          .max(10_000),
        reason: ReasonSchema,
      }),
    )
    .output(z.object({ returned: z.array(z.string()), closed: z.boolean() })),
  editDraft: procedure
    .route({
      method: 'PUT',
      path: `${queuePath}/batches/{batchId}/drafts/{kind}/{id}`,
      summary: "Replaces a held Draft's fields, checked as a write; it stays unpublished",
      description:
        'The edit names the revision the Draft was read at: when it changed since, or none is named, the edit is CHANGED and writes nothing.',
      tags: ['admin'],
    })
    .errors({ ...ADMIN_ERRORS, REFUSED: writeErrors.REFUSED, ...draftsChanged })
    .input(
      z.strictObject({
        batchId: BatchIdSchema,
        kind: ContentRecordKindSchema,
        id: z.string().min(1).max(200),
        fields: RecordFieldsSchema,
        /** The revision of the Draft the edit was made from. */
        revision: DraftRevisionSchema.optional(),
      }),
    )
    .output(
      z.object({
        id: z.string(),
        /** The Draft's revision after the edit. */
        revision: DraftRevisionSchema,
      }),
    ),
  flags: procedure
    .route({
      method: 'GET',
      path: `${queuePath}/flags`,
      summary: 'The flags not accepted or rejected yet, the oldest 500',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ editionId: EditionIdSchema.optional() }))
    .output(z.object({ flags: z.array(QueueFlagSchema) })),
  resolveFlag: procedure
    .route({
      method: 'POST',
      path: `${queuePath}/flags/{id}`,
      summary: 'Accepts or rejects a flag; the content stays',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(
      z.strictObject({
        id: z.coerce.number().int().positive(),
        decision: z.enum(['accept', 'reject']),
        reason: ReasonSchema,
      }),
    )
    .output(z.object({ resolved: z.literal(true) })),
  reports: procedure
    .route({
      method: 'GET',
      path: `${queuePath}/reports`,
      summary: 'The Mistake Reports still to check, oldest first',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ editionId: EditionIdSchema.optional() }))
    .output(z.object({ reports: z.array(QueueReportSchema) })),
  resolveReport: procedure
    .route({
      method: 'POST',
      path: `${queuePath}/reports/{id}/resolve`,
      summary: '«Вирішено»: deletes the Mistake Report',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ id: z.uuid(), reason: ReasonSchema }))
    .output(z.object({ resolved: z.literal(true) })),
};

/** How many Feedbacks «Побажання» lists at a time. */
export const FEEDBACK_PAGE_SIZE = 50;

/** A Feedback as the owner reads it in «Побажання» (ADR 0245). */
export const KeptFeedbackSchema = z.object({
  id: z.uuid(),
  editionId: EditionIdSchema,
  kind: FeedbackKindSchema,
  text: z.string(),
  /** The address the reader asked to be answered at; none when they left none. */
  replyEmail: z.string().nullable(),
  appVersion: z.string(),
  /** The phone model; empty when the device named none. */
  deviceModel: z.string(),
  supportCode: SupportCodeSchema,
  receivedAt: z.iso.datetime(),
  /** When the owner marked it read; none while it is unread. */
  readAt: z.iso.datetime().nullable(),
});
export type KeptFeedback = z.infer<typeof KeptFeedbackSchema>;

/** «Побажання»: the Feedbacks readers sent, for the Власник alone, as they carry a reply email. */
const feedbackContract = {
  list: procedure
    .route({
      method: 'GET',
      path: '/admin/feedback',
      summary: 'The Feedbacks, newest first, a page of 50 at a time, with the count of the unread',
      description: 'A Власник only, and never logged: a Feedback may carry a reply email.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(
      z.strictObject({
        editionId: EditionIdSchema.optional(),
        /** Only the unread ones. */
        unread: z
          .enum(['true', 'false'])
          .transform((value) => value === 'true')
          .optional(),
        /** The page from 1, of `FEEDBACK_PAGE_SIZE`; past the last one it lists none. */
        page: z.coerce.number<number>().int().positive().optional(),
      }),
    )
    .output(
      z.object({
        feedback: z.array(KeptFeedbackSchema),
        /** How many Feedbacks the filter keeps, on every page. */
        total: z.number().int().nonnegative(),
        /** How many are unread, over every Edition the filter names. */
        unread: z.number().int().nonnegative(),
      }),
    ),
  markRead: procedure
    .route({
      method: 'POST',
      path: '/admin/feedback/{id}/read',
      summary: '«Прочитано»: marks the Feedback read, or unread again',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ id: z.uuid(), read: z.boolean() }))
    .output(z.object({ readAt: z.iso.datetime().nullable() })),
};

/**
 * The admin API (ADR 0088): what `apps/admin` and an Агент know of the
 * backend. Every procedure answers 404 while no Власник exists. A caller
 * signs in with an emailed code and a TOTP, and is then known by the admin
 * session cookie; every write carries the `x-slovo-admin` header. An Агент
 * token, sent as `Authorization: Bearer <token>`, is taken by the
 * content-writing procedures only: anywhere else a token answers 403, and
 * one that is unknown or revoked answers 401, as any other Bearer does.
 */
/** An open pull request on the repository, as Розробка lists it. */
const PullRequestSchema = z.object({
  number: z.number().int(),
  title: z.string(),
  author: z.string(),
  url: z.string(),
  draft: z.boolean(),
  updatedAt: z.iso.datetime(),
});

const FinishedCiSchema = z.object({
  state: z.enum(['success', 'failure']),
  url: z.string(),
  finishedAt: z.iso.datetime(),
});
const PendingCiSchema = z.object({ state: z.literal('pending'), url: z.string() });

/** One recent CI run on `main`: finished green or red, or still running. */
const RecentCiRunSchema = z.discriminatedUnion('state', [FinishedCiSchema, PendingCiSchema]);

/** The latest CI run on `main`: finished green or red, still running, or none yet. */
const MainCiSchema = z.discriminatedUnion('state', [
  FinishedCiSchema,
  PendingCiSchema,
  z.object({ state: z.literal('none') }),
]);

/** A version milestone (0.1 to 1.0) with its open and closed issues. */
const MilestoneSchema = z.object({
  title: z.string(),
  open: z.number().int(),
  closed: z.number().int(),
  dueOn: z.iso.datetime().nullable(),
});

/** A published release and its tag. */
const ReleaseSchema = z.object({
  tag: z.string(),
  name: z.string(),
  publishedAt: z.iso.datetime(),
  url: z.string(),
});

/** An EAS build of the one app (ADR 0065). */
const EasBuildSchema = z.object({
  id: z.string(),
  platform: z.enum(['ios', 'android']),
  profile: z.string(),
  status: z.enum(['finished', 'errored', 'canceled', 'in-progress']),
  appVersion: z.string().nullable(),
  buildNumber: z.string().nullable(),
  createdAt: z.iso.datetime(),
  url: z.string(),
});

/** What the backend read from GitHub, or that GitHub is unavailable. */
const GitHubBlockSchema = z.discriminatedUnion('state', [
  z.object({
    state: z.literal('ok'),
    fetchedAt: z.iso.datetime(),
    /** The latest read of GitHub failed and this is the last good answer. */
    stale: z.boolean(),
    pullRequests: z.array(PullRequestSchema),
    mainCi: MainCiSchema,
    /** The last 20 CI runs on `main`, newest first. */
    recentCi: z.array(RecentCiRunSchema),
    milestones: z.array(MilestoneSchema),
    releases: z.array(ReleaseSchema),
  }),
  z.object({ state: z.literal('unavailable') }),
]);

/** What the backend read from EAS, or that EAS is unavailable. */
const EasBlockSchema = z.discriminatedUnion('state', [
  z.object({
    state: z.literal('ok'),
    fetchedAt: z.iso.datetime(),
    /** The latest read of EAS failed and this is the last good answer. */
    stale: z.boolean(),
    builds: z.array(EasBuildSchema),
    /** How many builds started on each of the last 6 Kyiv days, oldest first, today last. */
    buildsPerDay: z.array(DayCountSchema),
  }),
  z.object({ state: z.literal('unavailable') }),
]);

/** The Розробка section: GitHub and EAS, each with the time of its data. */
export const DevelopmentSchema = z.object({ github: GitHubBlockSchema, eas: EasBlockSchema });
export type Development = z.infer<typeof DevelopmentSchema>;
export type PullRequest = z.infer<typeof PullRequestSchema>;
export type MainCi = z.infer<typeof MainCiSchema>;
export type RecentCiRun = z.infer<typeof RecentCiRunSchema>;
export type Milestone = z.infer<typeof MilestoneSchema>;
export type Release = z.infer<typeof ReleaseSchema>;
export type EasBuild = z.infer<typeof EasBuildSchema>;

/** A milestone `0.1` to `1.0`: the version an Owner check belongs to. */
const OwnerCheckVersionSchema = z.string().regex(/^\d+\.\d+$/);

/** An Owner check; who added or ticked it is an email, an Агент or a server command. */
const OwnerCheckSchema = z.object({
  id: z.number().int(),
  version: OwnerCheckVersionSchema,
  text: z.string(),
  addedBy: z.string(),
  addedAt: z.iso.datetime(),
  ticked: z.object({ at: z.iso.datetime(), by: z.string() }).nullable(),
});

/** The alert thresholds the owner sets in Безпека (Round 14, 5A). */
export const ALERT_THRESHOLD_KEYS = [
  'crashFree',
  'issueEvents',
  'apiErrors',
  'batchRecords',
  'activityDrop',
] as const;
export const AlertThresholdKeySchema = z.enum(ALERT_THRESHOLD_KEYS);
export type AlertThresholdKey = z.infer<typeof AlertThresholdKeySchema>;

/** One alert threshold: its value and the default it falls back to. */
const AlertThresholdSchema = z.object({
  key: AlertThresholdKeySchema,
  value: z.number(),
  default: z.number(),
});

/** An alert the owner was told of, or is still to be told of while `sentAt` is null. */
const SentAlertSchema = z.object({
  id: z.number().int(),
  at: z.iso.datetime(),
  kind: z.string(),
  /** The message the owner reads in Telegram. */
  text: z.string(),
  sentAt: z.iso.datetime().nullable(),
});

export const adminContract = {
  requestCode: procedure
    .route({
      method: 'POST',
      path: '/admin/sign-in/code',
      summary: 'Emails a sign-in code to an Admin user',
      description:
        'The code lives 10 minutes. The answer is the same whether the email has an Admin user or not.',
      tags: ['admin'],
    })
    .errors({ NOT_FOUND: ADMIN_ERRORS.NOT_FOUND, FORBIDDEN: ADMIN_ERRORS.FORBIDDEN })
    .input(z.strictObject({ email: EmailSchema }))
    .output(z.object({ sent: z.literal(true) })),

  verifyCode: procedure
    .route({
      method: 'POST',
      path: '/admin/sign-in/code/verify',
      summary: 'Checks the emailed code and answers the next step',
      description:
        'The next step is the TOTP, or its set-up: the secret, its otpauth URL and ten recovery codes, shown this once. Three failed attempts on a code or a TOTP block the email for 15 minutes.',
      tags: ['admin'],
    })
    .errors(SIGN_IN_ERRORS)
    .input(z.strictObject({ email: EmailSchema, code: CodeSchema }))
    .output(
      z.discriminatedUnion('next', [
        z.object({ next: z.literal('totp') }),
        z.object({
          next: z.literal('enrol'),
          secret: z.string(),
          otpauthUrl: z.string(),
          recoveryCodes: z.array(z.string()),
        }),
      ]),
    ),

  signIn: procedure
    .route({
      method: 'POST',
      path: '/admin/sign-in',
      summary: 'Signs in with the emailed code and a TOTP or a recovery code',
      description:
        'Sets the admin session cookie. A recovery code signs in once, in place of the TOTP. An Admin user whose recovery codes were derived from the TOTP secret gets new random ones, answered at each sign-in until `recoveryCodesSaved`.',
      tags: ['admin'],
    })
    .errors(SIGN_IN_ERRORS)
    .input(
      z.strictObject({
        email: EmailSchema,
        code: CodeSchema,
        factor: z.discriminatedUnion('kind', [
          z.strictObject({ kind: z.literal('totp'), totp: CodeSchema }),
          z.strictObject({ kind: z.literal('recovery'), recoveryCode: CodeSchema }),
        ]),
      }),
    )
    .output(
      SignedInAdminSchema.extend({
        /** New recovery codes in place of the ones derived from the TOTP secret, shown until saved. */
        recoveryCodes: z.array(z.string()).optional(),
      }),
    ),

  me: procedure
    .route({
      method: 'GET',
      path: '/admin/me',
      summary: 'The signed-in Admin user',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(SignedInAdminSchema),

  sessions: procedure
    .route({
      method: 'GET',
      path: '/admin/sessions',
      summary: '«Мої сесії»: the sessions of the signed-in Admin user',
      description: 'A session ends after 8 idle hours, and 30 days after it began.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(
      z.object({
        sessions: z.array(
          z.object({ createdAt: z.string(), lastSeenAt: z.string(), current: z.boolean() }),
        ),
      }),
    ),

  signOut: procedure
    .route({
      method: 'POST',
      path: '/admin/sign-out',
      summary: 'Ends this session',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(z.object({ signedOut: z.literal(true) })),

  signOutEverywhere: procedure
    .route({
      method: 'POST',
      path: '/admin/sessions/sign-out',
      summary: '«Вийти всюди»: ends every session of the signed-in Admin user',
      description: "Another Admin user's sessions go on.",
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(z.object({ signedOut: z.literal(true) })),

  recoveryCodesSaved: procedure
    .route({
      method: 'POST',
      path: '/admin/recovery-codes/saved',
      summary: '«Коди збережено»: the new recovery codes are no longer shown at sign-in',
      description: 'The codes stay in force; only the signed-in Admin user’s own are marked saved.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(z.object({ saved: z.literal(true) })),

  actions: procedure
    .route({
      method: 'GET',
      path: '/admin/actions',
      summary: 'The Action log, newest first, of one Edition when one is named',
      description:
        'A Безпека procedure: a Власник only. Answers one page of `ACTION_PAGE_SIZE` rows, newest first, and the count of every row; under an Edition, only its rows.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(
      z.strictObject({
        editionId: EditionIdSchema.optional(),
        /** The page from 1, of `ACTION_PAGE_SIZE` rows newest first; past the last one it lists none. */
        page: z.coerce.number<number>().int().positive().optional(),
      }),
    )
    .output(
      z.object({
        /** The count of every row the filter matches, on every page. */
        total: z.number().int().nonnegative(),
        /** The rows the filter matches on each of the last 14 Kyiv days, oldest first, today last. */
        perDay: z.array(DayCountSchema),
        actions: z.array(
          z.object({
            at: z.string(),
            who: z.discriminatedUnion('kind', [
              z.object({ kind: z.literal('admin-user'), email: z.string() }),
              z.object({ kind: z.literal('agent'), name: z.string() }),
              z.object({ kind: z.literal('command'), command: z.string() }),
            ]),
            /** An `ActionKey` of the catalogue, or a key a row kept from before still holds. */
            what: z.string(),
            before: z.json(),
            after: z.json(),
            reason: z.string().nullable(),
            editionId: z.string().nullable(),
          }),
        ),
      }),
    ),

  people: procedure
    .route({
      method: 'GET',
      path: '/admin/people',
      summary: 'The active Admin users, by email',
      description: 'A Безпека procedure: a Власник only.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(
      z.object({
        people: z.array(
          z.object({ email: z.string(), role: AdminRoleSchema, signedInYet: z.boolean() }),
        ),
      }),
    ),

  invite: procedure
    .route({
      method: 'POST',
      path: '/admin/people',
      summary: 'Invites a person by email as a Власник or an Адмін',
      description:
        'Emails them a notice; they sign in with an emailed code and set up a TOTP. A removed person comes back afresh. Refused with `taken` for an active email. A Власник is invited with a fresh TOTP of the caller.',
      tags: ['admin'],
    })
    .errors({ ...ACCESS_WRITE_ERRORS, ...OWNER_GRANT_ERRORS })
    .input(PersonRoleSchema)
    .output(z.object({ invited: z.literal(true) })),

  setRole: procedure
    .route({
      method: 'PUT',
      path: '/admin/people/{email}/role',
      summary: "Changes a person's role",
      description:
        'Refused with `self` for the caller, `unknown` for an email with no access. The role Власник takes a fresh TOTP of the caller.',
      tags: ['admin'],
    })
    .errors({ ...OWNER_WRITE_ERRORS, ...OWNER_GRANT_ERRORS })
    .input(PersonRoleSchema)
    .output(z.object({ changed: z.literal(true) })),

  removePerson: procedure
    .route({
      method: 'POST',
      path: '/admin/people/{email}/remove',
      summary: "Removes a person's access and ends their sessions",
      description: 'Refused with `self` for the caller, `unknown` for an email with no access.',
      tags: ['admin'],
    })
    .errors(OWNER_WRITE_ERRORS)
    .input(z.strictObject({ email: EmailSchema, reason: ReasonSchema }))
    .output(z.object({ removed: z.literal(true) })),

  agentTokens: procedure
    .route({
      method: 'GET',
      path: '/admin/agent-tokens',
      summary: 'The Агент tokens by name, the revoked ones too',
      description: 'A Безпека procedure: a Власник only. A token itself is never answered again.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(
      z.object({
        tokens: z.array(
          z.object({
            name: z.string(),
            createdAt: z.string(),
            revokedAt: z.string().nullable(),
            /** The Action log rows the Агент wrote on each of the last 7 Kyiv days, oldest first. */
            actionsPerDay: z.array(DayCountSchema),
            /** The authenticated API requests the Агент made on each of the last 7 Kyiv days, oldest first. */
            requestsPerDay: z.array(DayCountSchema),
          }),
        ),
      }),
    ),

  issueAgentToken: procedure
    .route({
      method: 'POST',
      path: '/admin/agent-tokens',
      summary: 'Issues a named Агент token, answered this once',
      description: 'Refused with `name-taken` for a name issued before, revoked or not.',
      tags: ['admin'],
    })
    .errors(ACCESS_WRITE_ERRORS)
    .input(z.strictObject({ name: AgentNameSchema, reason: ReasonSchema }))
    .output(z.object({ name: z.string(), token: z.string() })),

  revokeAgentToken: procedure
    .route({
      method: 'POST',
      path: '/admin/agent-tokens/{name}/revoke',
      summary: "Revokes an Агент's token: it answers 401 from then on",
      description: 'Refused with `unknown` for a name with no token to revoke.',
      tags: ['admin'],
    })
    .errors(ACCESS_WRITE_ERRORS)
    .input(z.strictObject({ name: AgentNameSchema, reason: ReasonSchema }))
    .output(z.object({ revoked: z.literal(true) })),

  listAccounts: procedure
    .route({
      method: 'GET',
      path: '/admin/accounts',
      summary:
        "Every reader's Account, newest first, a page of 50 at a time with the count of every match",
      description:
        'A Безпека procedure: a Власник only, and never logged. A `search` keeps the Accounts whose email holds it, in any case.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(
      z.strictObject({
        search: z.string().max(200).optional(),
        /** The page from 1, of `ACCOUNTS_PAGE_SIZE` Accounts newest first; past the last one it lists none. */
        page: z.coerce.number<number>().int().positive().optional(),
      }),
    )
    .output(
      z.object({
        accounts: z.array(AccountRowSchema),
        /** How many Accounts match, on every page. */
        total: z.number().int().nonnegative(),
        /** The Accounts made on each of the last 7 Kyiv days, oldest first, the search aside. */
        signupsPerDay: z.array(DayCountSchema),
        /**
         * The Accounts of each Sign-in method, the search aside: a Sign-in code
         * reaches every Account; Apple and Google count those with one recorded.
         */
        signInMethodCounts: z.object({
          code: z.number().int().nonnegative(),
          apple: z.number().int().nonnegative(),
          google: z.number().int().nonnegative(),
        }),
      }),
    ),

  anonymousReaders: procedure
    .route({
      method: 'GET',
      path: '/admin/anonymous-readers',
      summary:
        'The readers PostHog keeps by their Install id, newest last seen first, a page of 50 at a time with the count of all',
      description:
        'A Безпека procedure: a Власник only, and never logged. Over every Edition and all the time PostHog keeps, cached for 10 minutes; no Account id, email or Session.',
      tags: ['admin'],
    })
    .errors(ANALYTICS_ERRORS)
    .input(
      z.strictObject({
        /** The page from 1, of `ANONYMOUS_READERS_PAGE_SIZE` readers; past the last one it lists none. */
        page: z.coerce.number<number>().int().positive().optional(),
        /** Lists only the reader of this Support code (ADR 0245), as typed: none, or one. */
        supportCode: z.string().max(32).optional(),
      }),
    )
    .output(
      z.object({
        readers: z.array(AnonymousReaderSchema),
        /** How many readers there are, on every page. */
        total: z.number().int().nonnegative(),
        fetchedAt: FetchedAtSchema,
      }),
    ),

  anonymousReader: procedure
    .route({
      method: 'GET',
      path: '/admin/anonymous-readers/{installId}',
      summary:
        "One anonymous reader's page by the Install id: Visits a page of 20 at a time, screens, taps, Games, events by day, device facts and A/B Variants; null for an id PostHog has no event of",
      description:
        'A Безпека procedure: a Власник only, and never logged. Over every Edition and all the time PostHog keeps, cached for 10 minutes; no Account id, email or Session.',
      tags: ['admin'],
    })
    .errors(ANALYTICS_ERRORS)
    .input(
      z.strictObject({
        installId: z.string().min(1).max(128),
        /** The page of the Visits from 1, of `ANONYMOUS_READER_VISITS_PAGE_SIZE`; past the last one it lists none. */
        page: z.coerce.number<number>().int().positive().optional(),
      }),
    )
    .output(
      z.object({
        reader: AnonymousReaderDetailSchema.nullable(),
        fetchedAt: FetchedAtSchema,
      }),
    ),

  getAccount: procedure
    .route({
      method: 'GET',
      path: '/admin/accounts/{accountId}',
      summary: "One reader's Account with its Sync records in every Edition, read only",
      description:
        'A Безпека procedure: a Власник only, and never logged. Answers the email, the date, the Google and Apple sign-in methods, when each Session began and was last used and, per Edition, the records Sync keeps, without tombstones; `null` for an id with no Account.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ accountId: z.uuid() }))
    .output(z.object({ account: AccountDetailSchema.nullable() })),

  deleteAccount: procedure
    .route({
      method: 'POST',
      path: '/admin/accounts/{email}/delete',
      summary: "Deletes a reader's Account for good, as the app's own deletion does",
      description:
        'A Власник only. Its Sessions, sign-in methods and Sync records go with it. Refused with `unknown` for an email with no Account.',
      tags: ['admin'],
    })
    .errors(ACCESS_WRITE_ERRORS)
    .input(z.strictObject({ email: EmailSchema, reason: ReasonSchema }))
    .output(z.object({ deleted: z.literal(true) })),

  signInCounts: procedure
    .route({
      method: 'GET',
      path: '/admin/sign-in-counts',
      summary:
        'The Sign-in codes sent and the refusals of each sign-in limit, by Kyiv day over a period',
      description:
        'A Безпека procedure: a Власник only, and never logged. Totals only: no email, address, key or Account.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ period: AdminPeriodSchema }))
    .output(
      z.object({
        /** The Sign-in codes sent on each Kyiv day of the period, oldest first, today last. */
        codesSent: z.array(DayCountSchema),
        /** Each sign-in limit, in `SIGN_IN_LIMITS` order, with its refusals on each Kyiv day of the period. */
        refusals: z.array(z.object({ limit: SignInLimitSchema, perDay: z.array(DayCountSchema) })),
        /** The refusals of each limit of `COUNTER_LIMITS` on each Kyiv day of the period. */
        counterRefusals: z.strictObject({ searchNotFoundPerIp: z.array(DayCountSchema) }),
      }),
    ),

  status: procedure
    .route({
      method: 'GET',
      path: '/admin/status',
      summary: 'Whether the owner admin is on',
      description: 'The admin is on once a Власник exists; until then it answers 404.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(z.object({ on: z.literal(true) })),

  switches: procedure
    .route({
      method: 'GET',
      path: '/admin/editions/{editionId}/switches',
      summary: 'The Rules and force-update minimums of an Edition',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ editionId: EditionIdSchema }))
    .output(SwitchesOfEditionSchema),

  setRules: procedure
    .route({
      method: 'PUT',
      path: '/admin/editions/{editionId}/switches/{feature}/rules',
      summary: 'Sets the Rules of one feature of an Edition',
      description:
        "The Rules given replace the feature's, tried in the order given. A Rule for an unavailable feature, or for a feature that depends on a switch off for everyone, is refused by name.",
      tags: ['admin'],
    })
    .errors(SWITCH_WRITE_ERRORS)
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        feature: z.string().min(1),
        rules: z.array(
          z.strictObject({
            /** The Rule's id, which salts the Rollout: kept, it keeps each reader's share. */
            id: z.string().min(1).max(80).refine(keepsAsText),
            verdict: RuleVerdictSchema,
            targets: RuleTargetsSchema,
          }),
        ),
        reason: ReasonSchema,
      }),
    )
    .output(SwitchesOfEditionSchema),

  setMinimum: procedure
    .route({
      method: 'PUT',
      path: '/admin/editions/{editionId}/minimums/{platform}',
      summary: 'Sets the force-update minimums of one platform of an Edition',
      tags: ['admin'],
    })
    .errors(SWITCH_WRITE_ERRORS)
    .input(
      z.strictObject({
        editionId: EditionIdSchema,
        platform: PlatformSchema,
        minimum: ForceUpdateMinimumSchema,
        reason: ReasonSchema,
      }),
    )
    .output(SwitchesOfEditionSchema),

  kill: procedure
    .route({
      method: 'POST',
      path: '/admin/switches/{feature}/kill',
      summary: 'The Kill switch: one feature off for every reader',
      description:
        'Turns the feature off over every Rule in one Edition, or in every Edition the backend serves when none is named.',
      tags: ['admin'],
    })
    .errors(SWITCH_WRITE_ERRORS)
    .input(
      z.strictObject({
        feature: z.string().min(1),
        editionId: EditionIdSchema.optional(),
        reason: ReasonSchema,
      }),
    )
    .output(z.object({ editionIds: z.array(EditionIdSchema) })),

  editions: procedure
    .route({
      method: 'GET',
      path: '/admin/editions',
      summary: 'The Editions the backend serves, for the global Edition filter',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(z.object({ editions: z.array(AdminEditionSchema) })),
  editionCard: procedure
    .route({
      method: 'GET',
      path: '/admin/editions/{editionId}',
      summary: 'The Edition card, read-only, from the Edition registry',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ editionId: EditionIdSchema }))
    .output(EditionCardSchema),

  analyticsOverview: postHogTab({
    tab: 'overview',
    summary: '«Огляд» of the Аналітика of an Edition, or of `all`, over a period, from PostHog',
    description:
      'Active people by day, Відвідини by day and their median length, the minutes in the app, the retention of each first-Visit week, the Entries seen per Відвідини: counts only, cached for 10 minutes.',
  }).output(AnalyticsOverviewSchema),
  analyticsAudience: postHogTab({
    tab: 'audience',
    summary: '«Аудиторія» of the Аналітика of an Edition, or of `all`, over a period, from PostHog',
    description: 'Devices and app versions: counts only, cached for 10 minutes.',
  }).output(AnalyticsAudienceSchema),
  analyticsGames: postHogTab({
    tab: 'games',
    summary: '«Ігри» of the Аналітика of an Edition, or of `all`, over a period, from PostHog',
    description:
      'The Games of each Game Mode: started, finished, won, their lengths. Counts only, cached for 10 minutes.',
  }).output(AnalyticsGamesSchema),
  analyticsScreens: postHogTab({
    tab: 'screens',
    summary: '«Екрани» of the Аналітика of an Edition, or of `all`, over a period, from PostHog',
    description:
      'The most viewed screens, the most used features and the most tapped controls: counts only, cached for 10 minutes.',
  }).output(AnalyticsScreensSchema),
  analyticsHabits: postHogTab({
    tab: 'habits',
    summary:
      '«Звички й поступ» of the Аналітика of an Edition, or of `all`, over a period, from PostHog',
    description:
      'Daily Goals, Streaks, Levels, Badges, Daily Crosswords, Review and Quick Question answers, Moods: counts only, cached for 10 minutes.',
  }).output(AnalyticsHabitsSchema),
  analyticsSnapshots: postHogTab({
    tab: 'snapshots',
    summary:
      'The weekly snapshots on «Звички й поступ» of the Аналітика of an Edition, or of `all`, over a period, from PostHog',
    description:
      'The readers by fixed band of the Streak, the Level and the Favorites, Collections and Known counts, from each reader’s newest weekly snapshot in the period: counts only, cached for 10 minutes.',
  }).output(AnalyticsSnapshotsSchema),

  analyticsContentUse: postHogTab({
    tab: 'content-use',
    summary:
      'How readers mark, use and share Entries, on «Вміст» of the Аналітика of an Edition, or of `all`, over a period, from PostHog',
    description:
      'Known against Unknown by Rarity, Category and Entry kind; pronunciation plays, Word history opens and Favorites by Entry kind; Share Cards by kind; searches with no result by query length. Counts only, cached for 10 minutes.',
  }).output(AnalyticsContentUseSchema),

  analyticsOnboardingChoices: postHogTab({
    tab: 'onboarding-choices',
    summary:
      '«Онбординг і налаштування» of the Аналітика of an Edition, or of `all`, over a period, from PostHog',
    description:
      'The onboarding funnel, the settings chosen and the NPS: counts only, cached for 10 minutes.',
  }).output(AnalyticsOnboardingChoicesSchema),

  analyticsPickChoices: postHogTab({
    tab: 'pick-choices',
    summary:
      '«Вибір відповіді» on «Ігри» of the Аналітика of an Edition, or of `all`, over a period, from PostHog',
    description:
      'Each mode’s pick Rounds and the share answered right, and the Distractors the players’ choices mark as likely right or not working, from `pickAnswered`. Counts only, named from the live content, cached for 10 minutes.',
  }).output(AnalyticsPickChoicesSchema),

  variantResults: procedure
    .route({
      method: 'GET',
      path: '/admin/editions/{editionId}/switches/{feature}/variants',
      summary: 'The people active in each Variant of an A/B Feature Switch, from PostHog',
      tags: ['admin'],
    })
    .errors(ANALYTICS_ERRORS)
    .input(
      z.strictObject({
        editionId: AnalyticsEditionSchema,
        feature: z.string().min(1),
        ...readersFilter,
      }),
    )
    .output(VariantResultsSchema),

  analyticsContent: procedure
    .route({
      method: 'GET',
      path: '/admin/editions/{editionId}/analytics/content',
      summary:
        '«Вміст» of the Аналітика: the Community Counters sums and the top Words of an Edition, or of `all`',
      description:
        'The deltas of the Kyiv days of the period, totals only; days before `countedFrom` were not counted by day.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(overDays({ editionId: AnalyticsEditionSchema }, {}))
    .output(AnalyticsContentSchema),
  analyticsFavoritesAdds: procedure
    .route({
      method: 'GET',
      path: '/admin/editions/{editionId}/analytics/favorites-adds',
      summary:
        '«Вміст» of the Аналітика: the Words most added to Favorites in each week of a period, of an Edition or of `all`',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(overDays({ editionId: AnalyticsEditionSchema }, {}))
    .output(AnalyticsFavoritesAddsSchema),
  analyticsSearchNotFound: procedure
    .route({
      method: 'GET',
      path: '/admin/editions/{editionId}/analytics/search-not-found',
      summary:
        '«Вміст» of the Аналітика: the Words Search found nothing for in a period, of an Edition or of `all`',
      description:
        'Each query lower-cased with its count over the Kyiv days of the period, the most first, at most 100: counts only, no reader.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(overDays({ editionId: AnalyticsEditionSchema }, {}))
    .output(AnalyticsSearchNotFoundSchema),
  collectionLinks: procedure
    .route({
      method: 'GET',
      path: '/admin/editions/{editionId}/collection-links',
      summary:
        '«Вміст» of the Аналітика: the Collection Links of an Edition or of `all`, newest first, a page of 50 at a time',
      description:
        'Each link by its name, its number of Entries and its date: no id of the link, an Entry or a reader.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(
      z.strictObject({
        editionId: AnalyticsEditionSchema,
        /** The page from 1, of `COLLECTION_LINKS_PAGE_SIZE` links newest first; past the last one it lists none. */
        page: z.coerce.number<number>().int().positive().optional(),
      }),
    )
    .output(CollectionLinksPageSchema),
  analyticsOnboarding: procedure
    .route({
      method: 'GET',
      path: '/admin/editions/{editionId}/analytics/onboarding',
      summary:
        '«Онбординг і налаштування» of the Аналітика: the questionnaire answers of an Edition, or of `all`',
      description:
        'The answers of the Kyiv days of the period, totals only; days before `countedFrom` were not counted by day.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(overDays({ editionId: AnalyticsEditionSchema }, {}))
    .output(AnalyticsOnboardingSchema),
  readerCounts: procedure
    .route({
      method: 'GET',
      path: '/admin/editions/{editionId}/reader-counts',
      summary:
        'The registered readers, the unregistered at least and the switch-offs of statistics, of an Edition or of `all`',
      description:
        'Counts only (ADR 0163). The Accounts ignore the Edition filter; the unregistered estimate is `null` while PostHog is unavailable.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(overDays({ editionId: AnalyticsEditionSchema }, {}))
    .output(ReaderCountsSchema),
  landingVisits: procedure
    .route({
      method: 'GET',
      path: '/admin/landing-visits',
      summary: "The landing site's visits over a period, from Cloudflare Web Analytics",
      description:
        'Visits, page views, visits by day, the top pages, referrers and countries, bots left out: counts only, cached for 15 minutes.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(overDays({}, {}))
    .output(LandingVisitsSchema),
  content: contentWriteContract,
  contentQueue: contentQueueContract,
  feedback: feedbackContract,
  services: servicesContract,
  development: procedure
    .route({
      method: 'GET',
      path: '/admin/development',
      summary:
        'Розробка: open pull requests, CI on main, version milestones, releases and EAS builds',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(DevelopmentSchema),
  ownerChecks: procedure
    .route({
      method: 'GET',
      path: '/admin/owner-checks',
      summary: 'The Owner checks, of one version or of all, with the open count per version',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ version: OwnerCheckVersionSchema.optional() }))
    .output(
      z.object({
        checks: z.array(OwnerCheckSchema),
        open: z.record(z.string(), z.number().int()),
      }),
    ),

  tickOwnerCheck: procedure
    .route({
      method: 'POST',
      path: '/admin/owner-checks/{id}/tick',
      summary: 'Ticks an Owner check: who and when, no reason',
      description:
        'The one admin write that takes no reason (ADR 0088). A ticked check keeps its first tick.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ id: z.coerce.number<number>().int().positive() }))
    .output(z.object({ check: OwnerCheckSchema })),

  addOwnerCheck: procedure
    .route({
      method: 'POST',
      path: '/admin/owner-checks',
      summary: 'Adds an Owner check to a version',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(
      z.strictObject({
        version: OwnerCheckVersionSchema,
        text: z.string().trim().min(1).max(2000),
      }),
    )
    .output(z.object({ check: OwnerCheckSchema })),
  quality: procedure
    .route({
      method: 'GET',
      path: '/admin/quality',
      summary: 'Якість: the Sentry numbers of a period, with the day before',
      description:
        'Crash-free rate of sessions and of users, crashes, errors, new issues, backend p95 and app start times. Sentry keeps 30 days, so a longer period is cut to 30 days and answers `capped`.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ editionId: EditionIdSchema.optional(), period: AdminPeriodSchema }))
    .output(
      z.object({
        capped: z.boolean(),
        from: z.iso.datetime(),
        to: z.iso.datetime(),
        kpis: z.object({
          crashFree: QualityKpiSchema,
          crashFreeUsers: QualityKpiSchema,
          crashes: QualityKpiSchema,
          errors: QualityKpiSchema,
          newIssues: QualityKpiSchema,
          backendP95: QualityKpiSchema,
          appStart: QualityKpiSchema,
        }),
      }),
    ),

  ciHistory: procedure
    .route({
      method: 'GET',
      path: '/admin/quality/ci',
      summary: 'Якість: the CI runs on main of a period, oldest first',
      description:
        "Each run with its coverage per package, job durations and its flaky tests: failed in it and passed in another run of the same commit in the period; and each package's coverage from the newest run that measured it.",
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ period: AdminPeriodSchema }))
    .output(
      z.object({
        runs: z.array(CiRunSchema.extend({ flakyTests: z.array(z.string()) })),
        /**
         * Each package's coverage from the newest run that measured it, whatever
         * the period, by package name: CI measures only the packages a change touches.
         */
        coverage: z.array(
          z.object({
            package: z.string(),
            lines: z.number(),
            branches: z.number(),
            /** When the run that measured it ran. */
            at: z.iso.datetime(),
          }),
        ),
      }),
    ),

  pushCiRun: procedure
    .route({
      method: 'POST',
      path: '/admin/ci-runs',
      summary: 'CI pushes a run on main to the history',
      description:
        'Called by CI after each run on main, with the CI history token as Bearer. A run already kept stays as it is. At most 60 runs an hour and 200 a day; a run is kept for 91 days, and up to a year while it holds the newest coverage of a package.',
      tags: ['admin'],
    })
    .errors({
      ...ADMIN_ERRORS,
      TOO_MANY_REQUESTS: {
        message: 'Too many runs were pushed: try again later',
        data: z.object({ retryAfterSeconds: z.number().int().positive() }),
      },
    })
    .input(z.strictObject(CiRunSchema.shape))
    .output(z.object({ kept: z.literal(true) })),

  alertThresholds: procedure
    .route({
      method: 'GET',
      path: '/admin/alert-thresholds',
      summary: 'The alert thresholds, each with its default',
      description: 'A Безпека procedure: a Власник only.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(z.object({ thresholds: z.array(AlertThresholdSchema) })),

  setAlertThreshold: procedure
    .route({
      method: 'POST',
      path: '/admin/alert-thresholds/{key}',
      summary: 'Changes an alert threshold, with a reason for the Action log',
      description: 'A Безпека write: a Власник only. The next Cron run checks with the new value.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(
      z.strictObject({
        key: AlertThresholdKeySchema,
        value: z.number().min(0).max(100_000),
        reason: ReasonSchema,
      }),
    )
    .output(z.object({ threshold: AlertThresholdSchema })),

  latestAlerts: procedure
    .route({
      method: 'GET',
      path: '/admin/alerts',
      summary: 'The newest alerts the owner was told of, newest first',
      description: 'A Власник only: what Огляд lists as the latest alerts.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(z.object({ alerts: z.array(SentAlertSchema) })),

  studio: procedure
    .route({
      method: 'GET',
      path: '/admin/studio',
      summary:
        'The «Студія» block: server render, failures in a row, signed-in devices, the monthly cap',
      description: 'A Власник only. Not found while Студія Рупора is off.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(z.object({ studio: AdminStudioStateSchema })),

  studioAction: procedure
    .route({
      method: 'POST',
      path: '/admin/studio/actions',
      summary: "One of the «Студія» block's three actions",
      description:
        'A Власник only: sign every device out, change the shared password, or turn the server render back on.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(AdminStudioActionSchema)
    .output(z.object({ studio: AdminStudioStateSchema })),

  setStudioMonthlyLimit: procedure
    .route({
      method: 'POST',
      path: '/admin/studio/monthly-limit',
      summary: "Changes the studio's monthly cap of the model's spend",
      description: 'A Власник only.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(AdminStudioLimitSchema)
    .output(z.object({ studio: AdminStudioStateSchema })),
};
