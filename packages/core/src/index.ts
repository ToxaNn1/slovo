/**
 * The Core's public interface. Every Edition reaches Core behaviour through
 * this module only (ADR 0006). It exports only what the non-test code of the
 * rest of the workspace imports (`scripts/core-exports.mjs`
 * checks it); what only tests need sits behind `@slovo/core/testing`.
 */
export type { Example, FeatureSwitch } from '@slovo/contracts';
export { openAccount, type Account, type AccountState } from './account/account';
export { openComposition, type Composition } from './composition';
export {
  COLLECTION_NAME_MAX_LENGTH,
  collectionNameLength,
  type Collection,
  type CollectionItem,
  type CollectionNameRefusal,
  type RenameResult,
  type Collections,
  type DeletedCollection,
} from './saved/collections';
export { type CollectionLinkPreview } from './collection-links/copy-collection';
export { type CorrectionCardModel } from './entries/correction-card';
export { type IdiomCardModel } from './entries/idiom-card';
export { type SynonymRowCardModel, type SynonymRowMemberModel } from './entries/synonym-row-card';
export { type TipCardModel } from './entries/tip-card';
export { selfCheckSynonymRowCard, selfCheckTipCard } from './entries/self-check';
export {
  buildShareCardContent,
  type ShareCardBody,
  type ShareCardContent,
  type ShareCardSubject,
} from './share/share-card';
export { type DailyWallpaperDay } from './share/daily-wallpaper';
export { type ShareCardKind } from './analytics/analytics';
export { partOfSpeechText, registerText } from './entries/part-of-speech';
export { stressLabel } from './entries/stress-label';
export { sentences } from './sentences';
export { coreDecor, loadDecor, type Decor } from './edition/decor';
export {
  linkFromOutside,
  linkPlays,
  linkShares,
  linkSourceOf,
  linkTo,
  parseLink,
  type EntryLinkSource,
} from './entries/entry-links';
export { buildEntryRow, type EntryRowModel } from './entries/entry-row';
export { OWN_WORD_PARTS_OF_SPEECH } from './own-words/records';
export {
  isOwnWordId,
  type DeletedOwnWord,
  type OwnWord,
  type OwnWordDraft,
  type OwnWordPartOfSpeech,
  type OwnWordPlace,
  type OwnWordPlaces,
  type OwnWordRefusal,
} from './own-words/own-words';
export { type Favorite, type FavoritesOrder, type RemovedFavorite } from './saved/favorites';
export {
  createReaderPlace,
  type FeedOpener,
  type LandingAsked,
  type ReaderPlace,
} from './feed/reader-place';
export { categoryFeedPage, type CategoryFeedPage } from './feed/category-feed';
export { collectionFeedPage } from './feed/collection-feed';
export {
  type AnyEntryCard,
  type EntryFeedCard,
  type FeedCard,
  type FeedNoticeCard,
  type SynonymRowFeedCard,
  type TipFeedCard,
} from './feed/feed-card';
export { entryCardTitle } from './feed/entry-feed-card';
export { type FeedNotice, type LaterQuestion } from './feed-notice';
export { ENOUGH_FOR_TODAY_SEEN, type FirstWeekDay, type YesterdayQuiz } from './feed/feed-notices';
export {
  answerBanner,
  answerOutcome,
  askedOutcome,
  gameEndOutcome,
  type GameModeOffer,
  type GameOutcome,
  type GameState,
  type OfferedBest,
} from './game/game';
export {
  type CurrentGame,
  type GameEnd,
  type GameTime,
  type GivenAnswer,
  type GridCell,
  type GridCellState,
  type PlayedRound,
  type ReportableRound,
  type Round,
  type RoundAnswer,
  type RoundBlank,
} from './game/game';
export { type FlashcardsDeck } from './game/flashcards';
export {
  createGameHubPick,
  FLASHCARDS_ROW,
  type GameHubPick,
  type GameHubPlay,
  type GameHubToast,
} from './game/game-hub';
export {
  GAME_HUB_GROUPS,
  type AnswerSheet,
  type FixedChip,
  type RoundContent,
  type RoundOption,
  type RoundPresentation,
  type TextRange,
} from './game/game-mode';
export { buildGameReview } from './game/game-review';
export { wordGameOptions } from './game/word-game-options';
export { poolCandidates } from './game/pool-candidates';
export { type QuickQuestionAnswer, type QuickQuestionRound } from './game/quick-question';
export { type SearchResults } from './search/search';
export { createGameHaptics, LIFE_LOST_DELAY, type GameHaptics } from './game/game-haptics';
export { createHaptics, type HapticEngine, type Haptics } from './game/haptics';
export {
  createInterfaceSounds,
  silentInterfaceSounds,
  type InterfaceSound,
  type InterfaceSounds,
  type SoundEngine,
} from './sounds/interface-sounds';
export { type HiddenEntry } from './mix/hidden-entries';
export { type HidingChange } from './mix/hiding';
export { HISTORY_CAP, type HistoryEntry } from './saved/history';
export { type WordOfTheDayArchiveDay } from './saved/word-of-the-day-archive';
export { type KnowledgeMark } from './knowledge/knowledge-record';
export { type KnownCounts, type LearningEntry } from './knowledge/knowledge';
export type { DueQuizState } from './due-quiz/due-quiz';
export { dueQuestionId, type DueQuestion } from './due-quiz/held-picks';
export { learningWithOwnWords, type LearningItem } from './own-words/learning-list';
export { openCounterSending } from './community-counters/counter-sending';
export {
  createAnalytics,
  createVisit,
  type Visit,
  type AnalyticsEvent,
  type AnalyticsEvents,
  type AnalyticsPort,
  type AnalyticsSink,
} from './analytics/analytics';
export {
  dateKeyOf,
  formatTimeOfDay,
  localDateAfter,
  localDayOf,
  localTimeOf,
  parseLocalDate,
  parseTimeOfDay,
  todayDate,
  untilNextLocalDay,
  type LocalDate,
} from './local-date';
export { type PuzzlePlace } from './game/crossword-puzzle';
export { type CrossingPuzzle, type CrossingWord } from './game/crossing-crossword';
export { crossingCellsOf, type CrossingPlay } from './game/crossing-play';
export {
  type CrossingCrossword,
  type CrossingCrosswordOpening,
  type CrossingReaderAction,
  type DailyCrosswordProgress,
} from './game/daily-crossword';
export { decorOf, loadSeasonalMotifs } from './decor/decor-of';
export { inEffectWithoutRules, loadShippedEdition, type Edition } from './edition/edition';
export { openRemoteSwitches, type ReaderFacts } from './edition/remote-switches';
export { evaluateSwitches } from './edition/switch-evaluator';
export { forceUpdateOf, type ForceUpdate, type ForceUpdateFacts } from './edition/force-update';
export { readInstallId } from './edition/install-id';
export {
  statisticsConsentFor,
  statisticsGoverned,
  type StatisticsConsent,
} from './statistics/statistics-consent';
export {
  colorSchemeFor,
  createSettings,
  NO_FEED_BACKGROUND,
  NO_FEED_MUSIC,
  type ColorScheme,
  type Settings,
  type SettingsDefaults,
  type UserSettings,
} from './settings/settings';
export { countersShownOf } from './settings/counters-shown';
export { READER_NAME_AT_MOST, readerNameLength } from './settings/reader-name';
export { smallerTextSize } from './settings/text-size-ladder';
export { STRESS_MARK, withoutStress } from './entries/stress';
export { createGesturesHint, type GesturesHint } from './feed/gestures-hint';
export { createWordChipsOpened } from './feed/word-chips-opened';
export { chipHop, type WordChipKind } from './entries/chip-hop';
export { chipWords, type ChipWordsLike } from './entries/chip-words';
export { type WordCardModel, type WordCardSynonym } from './entries/word-card';
export { createContentUpdate, type ContentUpdate } from './content-update/content-update';
export type {
  CachedMediaFile,
  ContentStore,
  MediaCache,
  MediaFetcher,
  PackVersion,
  WordMedia,
} from './ports';
export { createMedia, PREFETCH_CARDS, type Media, type RecordingMedia } from './media/media';
export { type ProgressState } from './progress/progress';
export { BREAK_DAYS_AT_MOST } from './progress/streak';
export type { CrosswordSolve, XpLogState } from './progress/xp-log';
export type { BadgeState } from './progress/badges';
export { totalFor, type LevelState } from './progress/levels';
export type { CalendarDay, CalendarWeek } from './progress/calendar';
export { type WeeklyRecapModel } from './feed/weekly-recap';
export { featureOfKind, type CategoryKind, type MixKind } from './entries/entry-kinds';
export {
  categoryTarget,
  kindsShown,
  mixGroupToggle,
  type CategoryShare,
  type EntryToHide,
  type HideOption,
  type HideTarget,
  type MixChip,
  type MixScreen,
  type MixState,
  type OutOfMix,
} from './entries/mix';
export { type OnboardingStep } from './onboarding/onboarding';
export type { OptionQuestion, QuestionnaireOption } from './questionnaire/questionnaire';
export {
  type RarityTestAnswer,
  type RarityTestResult,
  type RarityTestWord,
} from './mix/rarity-test';
export type {
  VocabularySizeKept,
  VocabularySizeResult,
  VocabularySizeRun,
} from './vocabulary-size/vocabulary-size';
export {
  changeText as vocabularySizeChangeText,
  estimateText as vocabularySizeEstimateText,
  totalText as vocabularySizeTotalText,
} from './vocabulary-size/vocabulary-size-texts';
// The shell keeps the Session in memory on a development client without the Keychain.
export { createMemorySessionStore } from './account/memory-session-store';
export { type CollectionShareRefusal } from './collection-links/share-collection';
export { openMistakeReports, type MistakeReports } from './mistake-reports/mistake-reports';
export { openFeedback, type FeedbackDraft, type FeedbackModule } from './feedback/feedback';
export type { StoreReviewMoment } from './store-review/store-review';
export { openSync, type Sync, type SyncState } from './sync/sync';
export {
  type NotificationChoiceRefusal,
  type NotificationSlot,
  type NotificationTimeRefusal,
  type TimesPickedAt,
  type NotificationsState,
} from './notifications/notifications';
export {
  WEEKDAYS,
  WORD_SOURCES,
  type Weekday,
  type WordSource,
} from './notifications/notification-plan';
export { WORD_NOTIFICATIONS_A_DAY_AT_MOST } from './notifications/records';
export {
  systemClock,
  systemRandom,
  type AppleSignInSheet,
  type Backend,
  type Clock,
  type ContentReadPort,
  type DueQuizPicksPort,
  type GoogleSignInSheet,
  type KeptSession,
  type NotificationPermission,
  type NotificationSchedulerPort,
  type NotificationKind,
  type PlannedNotification,
  type PlannedSound,
  type Random,
  type Schedule,
  type SessionStore,
  type UserStatePort,
} from './ports';
export { openTrackedUserState, type TrackedUserState } from './user-state/tracked-user-state';
export {
  changesOfFacts,
  type UserStateFact,
  type UserStateFacts,
} from './user-state/user-state-facts';
export { type CorrectionTypeRow, type CorrectionTypeTile } from './dashboard/correction-types';
export {
  type CuratedCollectionCard,
  type CuratedCollectionPictogram,
  type CuratedCollectionScreen,
} from './dashboard/curated-collections';
export {
  type DashboardBlock,
  type MoodBlock,
  type PreviousWordsBlock,
  type WordOfTheDayHero,
} from './dashboard/dashboard';
