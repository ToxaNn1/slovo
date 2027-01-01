/**
 * The one catalogue of the Analytics events (ADR 0068): the name of every
 * event the Core sends and of every property it sends with it, read by both
 * the Core that sends them and the backend that counts them in PostHog. A
 * name here is the name on the wire: renaming one renames the stored data.
 */

/** A list of names, each its own value, so a typo between the two can't compile. */
function selfNamed<const T extends { readonly [K in keyof T]: K }>(names: T): T {
  return names;
}

/** The name of every Analytics event. */
export const ANALYTICS_EVENT = selfNamed({
  seen: 'seen',
  known: 'known',
  unknown: 'unknown',
  favoriteAdded: 'favoriteAdded',
  favoriteRemoved: 'favoriteRemoved',
  pronunciationPlayed: 'pronunciationPlayed',
  wordHistoryOpened: 'wordHistoryOpened',
  screenViewed: 'screenViewed',
  subcategoryViewed: 'subcategoryViewed',
  freezeUsed: 'freezeUsed',
  streakBroken: 'streakBroken',
  breakStarted: 'breakStarted',
  gameStarted: 'gameStarted',
  gameFinished: 'gameFinished',
  gameAbandoned: 'gameAbandoned',
  pickAnswered: 'pickAnswered',
  dailyCrosswordSolved: 'dailyCrosswordSolved',
  vocabularySizeFinished: 'vocabularySizeFinished',
  reviewAnswered: 'reviewAnswered',
  quickQuestionAnswered: 'quickQuestionAnswered',
  moodChosen: 'moodChosen',
  moodUnpicked: 'moodUnpicked',
  moodSkipped: 'moodSkipped',
  levelReached: 'levelReached',
  dailyGoalChanged: 'dailyGoalChanged',
  dailyGoalMet: 'dailyGoalMet',
  onboardingStepViewed: 'onboardingStepViewed',
  onboardingFinished: 'onboardingFinished',
  questionnaireAnswered: 'questionnaireAnswered',
  badgeEarned: 'badgeEarned',
  shareCardShared: 'shareCardShared',
  shareCardSaved: 'shareCardSaved',
  notificationOpened: 'notificationOpened',
  laterQuestionAnswered: 'laterQuestionAnswered',
  signedIn: 'signedIn',
  settingChanged: 'settingChanged',
  sessionStarted: 'sessionStarted',
  sessionEnded: 'sessionEnded',
  controlTapped: 'controlTapped',
  featureUsed: 'featureUsed',
  searchNoResult: 'searchNoResult',
  ownWordAdded: 'ownWordAdded',
  ownWordDeleted: 'ownWordDeleted',
  notificationPermissionAnswered: 'notificationPermissionAnswered',
  npsAnswered: 'npsAnswered',
  weeklySnapshot: 'weeklySnapshot',
  appOpened: 'appOpened',
});

export type AnalyticsEventName = keyof typeof ANALYTICS_EVENT;

/**
 * The name of every property an Analytics event carries: its own and the
 * reader's (`edition`, `signedIn`), which go with every event.
 */
export const ANALYTICS_PROPERTY = selfNamed({
  entryKind: 'entryKind',
  rarity: 'rarity',
  categoryId: 'categoryId',
  subcategoryId: 'subcategoryId',
  narratorVoice: 'narratorVoice',
  screen: 'screen',
  freezesHeld: 'freezesHeld',
  streak: 'streak',
  days: 'days',
  mode: 'mode',
  durationSeconds: 'durationSeconds',
  right: 'right',
  played: 'played',
  entryId: 'entryId',
  options: 'options',
  chosen: 'chosen',
  status: 'status',
  date: 'date',
  mark: 'mark',
  mood: 'mood',
  level: 'level',
  goal: 'goal',
  step: 'step',
  skipped: 'skipped',
  question: 'question',
  answer: 'answer',
  badge: 'badge',
  card: 'card',
  format: 'format',
  kind: 'kind',
  method: 'method',
  setting: 'setting',
  value: 'value',
  control: 'control',
  feature: 'feature',
  queryLength: 'queryLength',
  granted: 'granted',
  score: 'score',
  favorites: 'favorites',
  collections: 'collections',
  known: 'known',
  estimate: 'estimate',
  madeUpTapped: 'madeUpTapped',
  entryPoint: 'entryPoint',
  edition: 'edition',
  signedIn: 'signedIn',
  platform: 'platform',
});

export type AnalyticsPropertyName = keyof typeof ANALYTICS_PROPERTY;

/**
 * The properties of the reader that go with every event (ADR 0068, 0225): the
 * Edition, whether signed in, and the platform the app runs on (`ios`, `android`).
 */
export const ANALYTICS_READER_PROPERTIES = [
  ANALYTICS_PROPERTY.edition,
  ANALYTICS_PROPERTY.signedIn,
  ANALYTICS_PROPERTY.platform,
] as const;

/** The prefix of the property that names the Variant of a Feature Switch under test (ADR 0089). */
export const ANALYTICS_VARIANT_PREFIX = 'variant_';

/** The properties of an event about one Entry. */
const ENTRY = [
  ANALYTICS_PROPERTY.entryKind,
  ANALYTICS_PROPERTY.rarity,
  ANALYTICS_PROPERTY.categoryId,
] as const;

/** The properties each event carries of its own, beside the reader's. */
export const ANALYTICS_EVENT_PROPERTIES = {
  seen: ENTRY,
  known: ENTRY,
  unknown: ENTRY,
  favoriteAdded: ENTRY,
  favoriteRemoved: ENTRY,
  pronunciationPlayed: [...ENTRY, 'narratorVoice'],
  wordHistoryOpened: ENTRY,
  screenViewed: ['screen'],
  subcategoryViewed: ['categoryId', 'subcategoryId'],
  freezeUsed: ['freezesHeld'],
  streakBroken: ['streak'],
  breakStarted: ['days'],
  gameStarted: ['mode'],
  gameFinished: ['mode', 'durationSeconds', 'right', 'played', 'status'],
  gameAbandoned: ['mode', 'durationSeconds', 'played'],
  pickAnswered: ['mode', 'entryId', 'options', 'chosen', 'right'],
  dailyCrosswordSolved: ['date', 'durationSeconds'],
  vocabularySizeFinished: ['estimate', 'madeUpTapped'],
  reviewAnswered: [...ENTRY, 'mark'],
  quickQuestionAnswered: [...ENTRY, 'right', 'mode'],
  moodChosen: ['mood'],
  moodUnpicked: ['mood'],
  moodSkipped: [],
  levelReached: ['level'],
  dailyGoalChanged: ['goal'],
  dailyGoalMet: ['goal'],
  onboardingStepViewed: ['step'],
  onboardingFinished: ['skipped'],
  questionnaireAnswered: ['question', 'answer'],
  badgeEarned: ['badge'],
  shareCardShared: ['card'],
  shareCardSaved: ['card', 'format'],
  notificationOpened: ['kind'],
  laterQuestionAnswered: ['question', 'answer'],
  signedIn: ['method'],
  settingChanged: ['setting', 'value'],
  sessionStarted: [],
  sessionEnded: ['durationSeconds'],
  controlTapped: ['screen', 'control'],
  featureUsed: ['feature'],
  searchNoResult: ['queryLength'],
  ownWordAdded: [],
  ownWordDeleted: [],
  notificationPermissionAnswered: ['granted'],
  npsAnswered: ['score'],
  weeklySnapshot: ['streak', 'level', 'favorites', 'collections', 'known'],
  appOpened: ['entryPoint'],
} as const satisfies Record<AnalyticsEventName, readonly AnalyticsPropertyName[]>;

/** The properties an event of this name carries of its own. */
export type AnalyticsEventProperty<E extends AnalyticsEventName> =
  (typeof ANALYTICS_EVENT_PROPERTIES)[E][number];
