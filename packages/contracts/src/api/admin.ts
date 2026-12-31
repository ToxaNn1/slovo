/**
 * The admin's part of the API contract, one file per area in `admin/`; the
 * code imports its schemas from here.
 */
import { accessContract } from './admin/access-contract';
import { readersContract } from './admin/readers-contract';
import { switchesContract } from './admin/switches-contract';
import { analyticsContract } from './admin/analytics-contract';
import { contentWriteContract } from './admin/content';
import { contentQueueContract } from './admin/content-queue';
import { feedbackContract } from './admin/feedback';
import { servicesContract } from './services';
import { developmentContract } from './admin/development-contract';
import { qualityContract } from './admin/quality-contract';
import { alertsContract } from './admin/alerts-contract';
import { studioContract } from './admin/studio-contract';

export {
  AdminEditionSchema,
  type AdminEdition,
  ADMIN_PERIODS,
  AdminPeriodSchema,
  type AdminPeriod,
  PERIOD_DAYS,
} from './admin/editions';
export { type QualityKpi, CiRunSchema, type CiRunInput } from './admin/quality';
export { ADMIN_WRITE_HEADER, ADMIN_SESSION_COOKIE } from './admin/session';
export {
  ALL_EDITIONS,
  ANALYTICS_READERS,
  AnalyticsReadersSchema,
  type AnalyticsReaders,
  ANALYTICS_MAX_DAYS,
  AnalyticsCountSchema,
  type AnalyticsCount,
  type ScreenTaps,
  type GameModeCounts,
  type AnalyticsOverview,
  type AnalyticsAudience,
  type AnalyticsGames,
  type AnalyticsScreens,
  type AnalyticsHabits,
  SNAPSHOT_NUMBERS,
  type SnapshotNumber,
  SNAPSHOT_BANDS,
  type AnalyticsSnapshots,
  type AnalyticsOnboardingChoices,
  type AnalyticsPickChoices,
  type SuspectDistractor,
  type MarkCounts,
  type AnalyticsContentUse,
  type VariantResults,
  type AnalyticsContent,
  type AnalyticsSearchNotFound,
  FAVORITES_ADDS_PER_WEEK,
  type AnalyticsFavoritesAdds,
  COLLECTION_LINKS_PAGE_SIZE,
  type CollectionLinksPage,
  type AnalyticsOnboarding,
  ReaderCountsSchema,
  type ReaderCounts,
  LandingVisitsSchema,
  type LandingVisits,
} from './admin/analytics';
export {
  WrongCodeSchema,
  SignInBlockedSchema,
  AccessRefusalSchema,
  ACTION_PAGE_SIZE,
} from './admin/access';
export { SwitchRefusalSchema } from './admin/switches';
export {
  ContentRefusalsSchema,
  StaleWriteSchema,
  RecordingsFilterSchema,
  type RecordingsFilter,
  CONTENT_PAGE_SIZE,
} from './admin/content';
export {
  SIGN_IN_LIMITS,
  SignInLimitSchema,
  type SignInLimit,
  COUNTER_LIMITS,
  type CounterLimit,
  type CountedLimit,
  AccountRowSchema,
  type AccountRow,
  AccountDetailSchema,
  type AccountDetail,
  ACCOUNTS_PAGE_SIZE,
  ANONYMOUS_READERS_PAGE_SIZE,
  AnonymousReaderSchema,
  type AnonymousReader,
  ANONYMOUS_READER_VISITS_PAGE_SIZE,
  AnonymousReaderDetailSchema,
  type AnonymousReaderDetail,
} from './admin/readers';
export { FEEDBACK_PAGE_SIZE, KeptFeedbackSchema, type KeptFeedback } from './admin/feedback';
export {
  DevelopmentSchema,
  type Development,
  type PullRequest,
  type MainCi,
  type RecentCiRun,
  type Milestone,
  type Release,
  type EasBuild,
} from './admin/development';
export {
  ALERT_THRESHOLD_KEYS,
  AlertThresholdKeySchema,
  type AlertThresholdKey,
} from './admin/alerts';

export const adminContract = {
  ...accessContract,
  ...readersContract,
  ...switchesContract,
  ...analyticsContract,
  content: contentWriteContract,
  contentQueue: contentQueueContract,
  feedback: feedbackContract,
  services: servicesContract,
  ...developmentContract,
  ...qualityContract,
  ...alertsContract,
  ...studioContract,
};
