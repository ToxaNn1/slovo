import type { AnalyticsPlatform, AnalyticsReaders } from '@slovo/contracts/admin-api';
import { queryOptions } from '@tanstack/react-query';

import { adminApi } from './api';

/*
 * The reads more than one screen makes. A failed read shows its notice at
 * once (no retries): the backend caches and queues its own upstream reads.
 */

/** The Editions the admin manages. */
export const editionsQuery = queryOptions({
  queryKey: ['editions'],
  queryFn: () => adminApi.editions(),
  retry: false,
});

/**
 * The input of a PostHog read of Аналітика: one Edition or all of them, the
 * days, the readers and the platform, none named for «Усі» as before the
 * filters.
 */
export interface PostHogScope {
  readonly editionId: string;
  readonly from: string;
  readonly to: string;
  readonly readers?: Exclude<AnalyticsReaders, 'all'>;
  readonly platform?: Exclude<AnalyticsPlatform, 'all'>;
}

/** The scope of a PostHog read over an Edition, the days, the readers and the platform chosen. */
export const postHogScopeOf = (
  editionId: string,
  days: { from: string; to: string },
  readers: AnalyticsReaders,
  platform: AnalyticsPlatform,
): PostHogScope => ({
  editionId,
  ...days,
  ...(readers === 'all' ? {} : { readers }),
  ...(platform === 'all' ? {} : { platform }),
});

/** «Огляд» of the Аналітика over a scope. */
export const analyticsOverviewQuery = (scope: PostHogScope) =>
  queryOptions({
    queryKey: ['analyticsOverview', scope],
    queryFn: () => adminApi.analyticsOverview(scope),
    retry: false,
  });

/** The reader counts of one Edition, or of all of them, over the given days (ADR 0163). */
export const readerCountsQuery = (editionId: string, days: { from: string; to: string }) =>
  queryOptions({
    queryKey: ['readerCounts', editionId, days],
    queryFn: () => adminApi.readerCounts({ editionId, ...days }),
    retry: false,
  });

/** The landing site's visits over the given days, from Cloudflare Web Analytics. */
export const landingVisitsQuery = (days: { from: string; to: string }) =>
  queryOptions({
    queryKey: ['landingVisits', days],
    queryFn: () => adminApi.landingVisits(days),
    retry: false,
  });

/** Якість of the filtered Edition over a Quality period. */
export const qualityQuery = (input: Parameters<typeof adminApi.quality>[0]) =>
  queryOptions({
    queryKey: ['quality', input.editionId, input.period],
    queryFn: () => adminApi.quality(input),
    retry: false,
  });

/** Розробка: GitHub and EAS, read by Розробка and Огляд. */
export const developmentQuery = queryOptions({
  queryKey: ['development'],
  queryFn: () => adminApi.development(),
  retry: false,
});

/** The latest alerts the owner was told of. */
export const latestAlertsQuery = queryOptions({
  queryKey: ['alerts'],
  queryFn: () => adminApi.latestAlerts(),
  retry: false,
});
