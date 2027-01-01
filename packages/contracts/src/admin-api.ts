import { createORPCClient } from '@orpc/client';
import type {
  ContractRouterClient,
  InferContractRouterInputs,
  InferContractRouterOutputs,
} from '@orpc/contract';
import type { JsonifiedClient } from '@orpc/openapi-client';
import { OpenAPILink } from '@orpc/openapi-client/fetch';

import { apiContract } from './api';
import { ADMIN_WRITE_HEADER } from './api/admin';
import { EditionIdSchema } from './edition';

export { EditionIdSchema };
export { readSupportCode, supportCodeOf, type SupportCode } from './support-code';
export { type FeedbackKind } from './feedback';
export {
  SERVICE_BLOCK,
  SERVICE_KINDS,
  SERVICE_MONEY_FIELDS,
  ServiceKindSchema,
  ServiceRefusalSchema,
  type Service,
  type ServiceCosts,
  type ServiceMoneyField,
} from './api/services';
export type {
  BilledUsage,
  LimitUsage,
  RailwaySpendPart,
  ServiceReading,
  ServiceUsage,
} from './api/services';
export { type UsdRate } from './api/services';
export { NEAR_LIMIT_SHARE, nearLimit } from './api/services';
export {
  OPEN_ENTRY_TYPES,
  SEALED_ENTRY_TYPES,
  ServiceEntryTypeSchema,
  type ServiceEntry,
  type ServiceEntryType,
} from './api/services';
export {
  ADMIN_SESSION_COOKIE,
  ADMIN_WRITE_HEADER,
  ADMIN_PERIODS,
  AccessRefusalSchema,
  AdminEditionSchema,
  ContentRefusalsSchema,
  StaleWriteSchema,
  SwitchRefusalSchema,
  SignInBlockedSchema,
  WrongCodeSchema,
  ALL_EDITIONS,
  ANALYTICS_READERS,
  AnalyticsReadersSchema,
  type AnalyticsReaders,
  ANALYTICS_PLATFORMS,
  AnalyticsPlatformSchema,
  type AnalyticsPlatform,
  DevelopmentSchema,
  type AnalyticsCount,
  type AnalyticsOverview,
  type AnalyticsAudience,
  type AnalyticsGames,
  type AnalyticsScreens,
  type AnalyticsHabits,
  type AnalyticsSnapshots,
  type SnapshotNumber,
  SNAPSHOT_NUMBERS,
  SNAPSHOT_BANDS,
  type AnalyticsContent,
  type AnalyticsContentUse,
  type MarkCounts,
  type AnalyticsOnboarding,
  type AnalyticsFavoritesAdds,
  type CollectionLinksPage,
  FAVORITES_ADDS_PER_WEEK,
  COLLECTION_LINKS_PAGE_SIZE,
  type AnalyticsOnboardingChoices,
  type AnalyticsPickChoices,
  type SuspectDistractor,
  type GameModeCounts,
  type ScreenTaps,
  type ReaderCounts,
  type LandingVisits,
  type VariantResults,
  type AdminEdition,
  type Development,
  type EasBuild,
  type MainCi,
  type RecentCiRun,
  type Milestone,
  type PullRequest,
  type Release,
  AdminPeriodSchema,
  ALERT_THRESHOLD_KEYS,
  AlertThresholdKeySchema,
  type AlertThresholdKey,
  CiRunSchema,
  ACCOUNTS_PAGE_SIZE,
  CONTENT_PAGE_SIZE,
  RecordingsFilterSchema,
  type RecordingsFilter,
  ACTION_PAGE_SIZE,
  type AccountRow,
  type AccountDetail,
  ANONYMOUS_READER_VISITS_PAGE_SIZE,
  ANONYMOUS_READERS_PAGE_SIZE,
  type AnonymousReader,
  type AnonymousReaderDetail,
  FEEDBACK_PAGE_SIZE,
  type KeptFeedback,
  PERIOD_DAYS,
  SIGN_IN_LIMITS,
  COUNTER_LIMITS,
  type CounterLimit,
  type CountedLimit,
  type SignInLimit,
  type AdminPeriod,
  type CiRunInput,
  type QualityKpi,
} from './api/admin';

/**
 * The admin API: everything `apps/admin` knows about the backend, called over
 * HTTP on the same origin, under `/v1/admin` (ADR 0088). It is the `admin`
 * router of the API contract.
 */
export const adminApiContract = apiContract.admin;

/** The admin API as `apps/admin` calls it: one function per procedure. */
export type AdminApiClient = JsonifiedClient<ContractRouterClient<typeof adminApiContract>>;

/**
 * The admin's client of the admin API. `url` is the origin the admin is served
 * from: the Deployment, Vite's proxy, or the mock handlers in development.
 */
export function createAdminApiClient(url: string): AdminApiClient {
  // The global `fetch` looked up on every call, not kept: a test or a mock
  // that replaces it after the client is made is still the one called.
  const fetch = (request: Request, init: RequestInit) => globalThis.fetch(request, init);
  // Every request carries the admin header, which the writes need; the
  // session cookie goes along on the same origin by itself.
  return createORPCClient(
    new OpenAPILink(adminApiContract, { url, fetch, headers: { [ADMIN_WRITE_HEADER]: '1' } }),
  );
}

/** What each admin API procedure answers, by procedure name. */
export type AdminApiOutputs = InferContractRouterOutputs<typeof adminApiContract>;
export type AdminApiInputs = InferContractRouterInputs<typeof adminApiContract>;
