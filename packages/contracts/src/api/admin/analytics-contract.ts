import { z } from 'zod';

import { ADMIN_ERRORS } from '../admin-errors';
import { procedure } from '../procedure';
import {
  ANALYTICS_ERRORS,
  AnalyticsAudienceSchema,
  AnalyticsContentSchema,
  AnalyticsContentUseSchema,
  AnalyticsEditionSchema,
  AnalyticsFavoritesAddsSchema,
  AnalyticsGamesSchema,
  AnalyticsHabitsSchema,
  AnalyticsOnboardingChoicesSchema,
  AnalyticsOnboardingSchema,
  AnalyticsOverviewSchema,
  AnalyticsPickChoicesSchema,
  AnalyticsScreensSchema,
  AnalyticsSearchNotFoundSchema,
  AnalyticsSnapshotsSchema,
  CollectionLinksPageSchema,
  LandingVisitsSchema,
  overDays,
  postHogTab,
  ReaderCountsSchema,
  readersFilter,
  VariantResultsSchema,
} from './analytics';

/** Аналітика: the PostHog tabs and the counts the backend keeps. */
export const analyticsContract = {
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
};
