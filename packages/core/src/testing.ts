/**
 * The Core's test entry, `@slovo/core/testing`: the fakes of its ports and the
 * Core functions, models and constants that only the tests of other workspace
 * parts use. Only a test or a test-support module imports
 * it (dependency-cruiser's `only-tests-import-the-core-testing-entry`).
 */
export {
  createFakeBackend,
  type FakeBackend,
  type FakeFailure,
  type FakeFailureReason,
  type ProcedureName,
  signInByCode,
} from './fakes/fake-backend';
export {
  createFakeAppleSignInSheet,
  type FakeAppleSignInSheet,
} from './fakes/fake-apple-sign-in-sheet';
export {
  createFakeGoogleSignInSheet,
  type FakeGoogleSignInSheet,
} from './fakes/fake-google-sign-in-sheet';
export {
  createFakeNotificationScheduler,
  type FakeNotificationScheduler,
} from './fakes/fake-notification-scheduler';
export { createMemoryDueQuizPicks } from './due-quiz/held-picks';
export { createMemoryContentPort } from './fakes/memory-content';
export { loadEdition } from './edition/edition';
export { LATER_QUESTIONS } from './feed-notice';
export {
  readFact,
  seedUserState,
  type UserStateFact,
  type UserStateFactName,
  type UserStateFacts,
} from './fakes/seeded-user-state';
export { UserStateTooNewError } from './user-state/user-state';
export { createMemoryContentStore, type MemoryContentStore } from './fakes/memory-content-store';
export { createMemoryMediaCache } from './fakes/memory-media-cache';
export { createFakeMediaFetcher, type FakeMediaFetcher } from './fakes/fake-media-fetcher';
export type { MediaSource } from './media/media';
export { fakeClock, testEdition, type TestEditionOverrides } from './test-support';
// Core functions, models and constants that only tests of other packages use.
export { buildCorrectionCard } from './entries/correction-card';
export { wordGrammarText } from './entries/part-of-speech';
export { createEntries, EVERYTHING_IN, type Entries } from './entries/entries';
export { buildEntryCard, SEEN_DWELL_MS, type Feed } from './feed/feed';
export { type IdiomFeedCard, type WordFeedCard } from './feed/feed-card';
export { type PlayingGame } from './game/game';
export { insteadOf } from './game/game-offers';
export { type GameHubGroup, type GameMode } from './game/game-mode';
export { anagramMode } from './game/anagram-mode';
export { anglicismMode } from './game/anglicism-mode';
export { byLettersMode } from './game/by-letters-mode';
export { correctionMode } from './game/correction-mode';
export { fillGapMode } from './game/fill-gap-mode';
export { guessWord } from './game/guess-word';
export { originMode } from './game/origin-mode';
export { pairsMode } from './game/pairs-mode';
export { GAME_ROUNDS } from './game/round-plan';
export { stressMode } from './game/stress-mode';
export { survivalMode } from './game/survival-mode';
export { synonymsMode } from './game/synonyms-mode';
export { timedMode } from './game/timed-mode';
export { typeWordMode } from './game/type-word-mode';
export { wordDefinitionMode } from './game/word-definition-mode';
export { relativeTimeOf } from './saved/history-time';
export { renderStress } from './entries/stress';
export { buildWordCard } from './entries/word-card';
export { createTextComparison } from './text/text-comparison';
export type { XpRecord } from './progress/records';
export { ALL_KINDS, ENTRY_KINDS } from './entries/entry-kinds';
export { NOTIFICATION_BODY_LENGTH } from './notifications/notification-text';
export { type UserStateChanges } from './ports';
