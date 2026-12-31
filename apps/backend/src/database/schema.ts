/**
 * The backend's tables, from which drizzle-kit generates the migrations
 * (`pnpm db:generate`), one file per area in `schema/`; the code imports them
 * from here. Tables are plural and snake_case, every time is a `timestamptz`
 * and every id a UUID (spec #333, Data model). The tables come with the
 * tickets that need them.
 */
export {
  accounts,
  signInMethods,
  sessions,
  signInCodes,
  signInCodeEditions,
  rateLimits,
  signInCounts,
} from './schema/accounts';
export { switchRules, forceUpdateMinimums } from './schema/switches';
export { userRecords, mistakeReports, feedback, collectionLinks } from './schema/readers';
export {
  communityCounters,
  favoritesAdds,
  questionnaireCounters,
  communityCounterDays,
  questionnaireAnswerDays,
  statisticsOffCounters,
  searchNotFoundCounters,
} from './schema/counters';
export {
  type ContentAuthor,
  contentBatches,
  type DraftOutcome,
  contentDrafts,
  contentWords,
  contentIdioms,
  contentCorrections,
  contentTips,
  contentSynonymRows,
  contentCuratedCollections,
  contentCrosswordDays,
  contentIds,
  contentVersions,
  recordingLeases,
  recordingStalls,
  wordsInAllVoices,
  mediaRecordings,
  mediaIllustrations,
  quoteChecks,
  sourcingCache,
} from './schema/content';
export {
  adminUsers,
  adminSessions,
  adminSignInCodes,
  recoveryCodes,
  agentTokens,
  agentRequests,
  actionLog,
  ownerChecks,
  ciRuns,
  alertThresholds,
  alerts,
  alertDigests,
} from './schema/admin';
export {
  type StoredServiceLink,
  type StoredServiceLimit,
  services,
  serviceEntries,
} from './schema/services';
export {
  studioSettings,
  studioSessions,
  studioSignInFailures,
  studioGenerations,
  studioFreestyles,
  studioSources,
  studioRenders,
  studioRatings,
  studioMusic,
  studioReferences,
  studioModelCalls,
  studioPosts,
  studioOwnerAlerts,
} from './schema/studio';
