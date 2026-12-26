import {
  FeatureSwitchesSchema,
  type AnalyticsEventName,
  type AnalyticsEventProperty,
  type EntryKind,
  type FeatureSwitch,
  type OnboardingStepKind,
  type QuestionnaireQuestion,
  type Rarity,
  type Variant,
} from '@slovo/contracts';

import type { Edition } from '../edition/edition';
import type { RemoteSwitches } from '../edition/remote-switches';
import type { NotificationKind } from '../ports';
import type { LaterQuestion } from '../feed-notice';
import { sharedBy, type StatisticsConsent } from '../statistics/statistics-consent';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';

/** Which Share Card the reader shared, as its Analytics event says (ADR 0068). */
/** The shape a Share Card was saved in: a story, a square, or this phone's wallpaper. */
export type ShareCardFormat = 'story' | 'square' | 'wallpaper';

export type ShareCardKind =
  'entry' | 'weeklyRecap' | 'level' | 'badge' | 'streak' | 'dailyCrossword' | 'vocabularySize';

/** What an event about one Entry tells of it: its kind, its rarity and its Category, where it has them. */
export interface EntryEventProperties {
  readonly entryKind: EntryKind;
  readonly rarity: Rarity | null;
  readonly categoryId: string | null;
}

/** The Sign-in method of a sign-in: a Sign-in code, Sign in with Google or Sign in with Apple. */
export type SignInMethod = 'signInCode' | 'google' | 'apple';

/**
 * The events of the catalogue (`ANALYTICS_EVENT_PROPERTIES` of the contracts),
 * each with properties of its own list alone: an event or a property renamed
 * there and not here, or here and not there, fails to compile.
 */
type Catalogued<
  T extends Record<AnalyticsEventName, object> & {
    readonly [E in keyof T]: E extends AnalyticsEventName
      ? { readonly [P in keyof T[E]]: P extends AnalyticsEventProperty<E> ? T[E][P] : never }
      : never;
  },
> = T;

/** The Analytics events the Core emits (ADR 0068), each with its properties. */
export type AnalyticsEvents = Catalogued<{
  readonly seen: EntryEventProperties;
  readonly known: EntryEventProperties;
  readonly unknown: EntryEventProperties;
  readonly favoriteAdded: EntryEventProperties;
  readonly favoriteRemoved: EntryEventProperties;
  /** A Pronunciation played, with the id of the Narrator Voice that spoke it. */
  readonly pronunciationPlayed: EntryEventProperties & { readonly narratorVoice: string };
  readonly wordHistoryOpened: EntryEventProperties;
  readonly screenViewed: { readonly screen: string };
  /** A Subcategory's screen viewed (ADR 0239), beside its `screenViewed`: its Category and its own id. */
  readonly subcategoryViewed: { readonly categoryId: string; readonly subcategoryId: string };
  /** A held Streak freeze covered a missed day; the freezes held after it. */
  readonly freezeUsed: { readonly freezesHeld: number };
  /** A missed day with no freeze reset the Streak; the Streak it broke. */
  readonly streakBroken: { readonly streak: number };
  /** The reader started a Break of `days`. */
  readonly breakStarted: { readonly days: number };
  /** The reader started a Game of the mode. */
  readonly gameStarted: { readonly mode: string };
  /**
   * A Game ended: its mode, how long it ran and its result. `status` is `won`
   * when the Game counts as won (`countsAsWon`), a Game whose time is up included.
   */
  readonly gameFinished: {
    readonly mode: string;
    readonly durationSeconds: number;
    readonly right: number;
    readonly played: number;
    readonly status: 'won' | 'lost';
  };
  /**
   * The reader left a Game in play before its end: its mode, how long it ran
   * and how many Rounds were answered. A Game the app was closed in sends none.
   */
  readonly gameAbandoned: {
    readonly mode: string;
    readonly durationSeconds: number;
    readonly played: number;
  };
  /**
   * The reader answered a pick Round of a Game, the Yesterday quiz or the Due
   * Quiz (ticket #2617): `mode` is the Game Mode's id, or `yesterday-quiz` or
   * `due-quiz`; `entryId` the Entry asked; `options` the key of each option
   * in the order shown and `chosen` the one picked. An option's key is the id
   * of the Entry it comes from, `own-1` to `own-3` for the asked Entry's own
   * Distractors, or an origin language's code. Nothing of the reader.
   */
  readonly pickAnswered: {
    readonly mode: string;
    readonly entryId: string;
    readonly options: string[];
    readonly chosen: string;
    readonly right: boolean;
  };
  /**
   * The reader solved the Daily Crossword of the local date, in its Solve
   * time: the whole seconds on screen, the background left out; none while
   * `crosswordSolveTime` is off.
   */
  readonly dailyCrosswordSolved: { readonly date: string; readonly durationSeconds?: number };
  /**
   * The reader finished the Vocabulary Size Test: its estimate as the result
   * shows it, rounded, and how many of its made-up words they tapped.
   */
  readonly vocabularySizeFinished: { readonly estimate: number; readonly madeUpTapped: number };
  /** The reader answered an Entry due for Review. */
  readonly reviewAnswered: EntryEventProperties & { readonly mark: 'known' | 'unknown' };
  /**
   * The reader answered a Quick Question in the Feed, right or not, about the
   * Entry it asked: `mode` is the id of the Game Mode its Round came from, or
   * `word-meaning` for the Word Meaning question.
   */
  readonly quickQuestionAnswered: EntryEventProperties & {
    readonly right: boolean;
    readonly mode: string;
  };
  /** The reader chose a Mood in the Dashboard's Mood check-in, or changed it. */
  readonly moodChosen: { readonly mood: string };
  /** The reader unpicked today's Mood with a second tap on it. */
  readonly moodUnpicked: { readonly mood: string };
  /** The reader skipped the Mood check-in with «Не сьогодні». */
  readonly moodSkipped: Record<string, never>;
  /** The reader reached a new Level (ADR 0066). */
  readonly levelReached: { readonly level: number };
  /** The reader changed the Daily Goal: `null` where «Без цілі» turned it off. */
  readonly dailyGoalChanged: { readonly goal: number | null };
  /** Today's Daily Goal was met. */
  readonly dailyGoalMet: { readonly goal: number };
  /** An onboarding step came on screen. */
  readonly onboardingStepViewed: { readonly step: OnboardingStepKind | 'rarityTest' };
  /** The onboarding finished, past its last step or skipped. */
  readonly onboardingFinished: { readonly skipped: boolean };
  /** The reader answered «Рівень» (`level`), «Навіщо» (`why`) or «Звідки?» (`source`) with an option's id. */
  readonly questionnaireAnswered: {
    readonly question: QuestionnaireQuestion;
    readonly answer: string;
  };
  /** The reader earned a Badge (ADR 0066). */
  readonly badgeEarned: { readonly badge: string };
  /** The reader sent a Share Card from the system share sheet. */
  readonly shareCardShared: { readonly card: ShareCardKind };
  /** The reader saved a Share Card to Photos, in this format. */
  readonly shareCardSaved: { readonly card: ShareCardKind; readonly format: ShareCardFormat };
  /** The reader opened the app from a notification of this kind. */
  readonly notificationOpened: { readonly kind: NotificationKind };
  /**
   * The reader answered a later question's Feed Notice: an option's
   * id, the Daily Goal, the chosen Category ids joined by commas, `open` for
   * the Rarity Test or the Mix opened, or `later` when put off.
   */
  readonly laterQuestionAnswered: { readonly question: LaterQuestion; readonly answer: string };
  /**
   * A sign-in started this device's Session, by its Sign-in method. The
   * sign-in answer tells no new Account from one there was, so this stands
   * for «Account created» of ADR 0068.
   */
  readonly signedIn: { readonly method: SignInMethod };
  /**
   * A setting changed to its value. A Notification time is sent as
   * `notificationTime.word` or `notificationTime.reminder` with its hour alone,
   * 0 to 23, never its minutes.
   */
  readonly settingChanged: { readonly setting: string; readonly value: string | number | boolean };
  /** The app came to the foreground: a Visit («Відвідини») began. */
  readonly sessionStarted: Record<string, never>;
  /** The app left the foreground: the Visit that ended and how long it ran. */
  readonly sessionEnded: { readonly durationSeconds: number };
  /**
   * The reader tapped a named control: the screen's route (e.g. `/entry/[id]`)
   * and the control's id ({@link isControlId}), never its text or where on it.
   */
  readonly controlTapped: { readonly screen: string; readonly control: string };
  /** The reader opened the screen of a Feature Switch, named by the switch. */
  readonly featureUsed: { readonly feature: FeatureSwitch };
  /** Search answered a query with nothing found; only its length goes, never the query. */
  readonly searchNoResult: { readonly queryLength: number };
  /** The reader added an Own Word; nothing of the word goes, not even its length (ADR 0242). */
  readonly ownWordAdded: Record<string, never>;
  /** The reader deleted an Own Word. */
  readonly ownWordDeleted: Record<string, never>;
  /** The reader answered the device's question to allow notifications. */
  readonly notificationPermissionAnswered: { readonly granted: boolean };
  /** The reader answered «Наскільки ймовірно, що ти порадиш застосунок?» from 0 to 10. */
  readonly npsAnswered: { readonly score: number };
  /**
   * Once per ISO week, on its first Visit: the Streak's length, the Level
   * (none with Levels off) and the Favorites, Collections and Known counts.
   * Numbers only: never a Word or a Collection's name.
   */
  readonly weeklySnapshot: {
    readonly streak: number;
    readonly level: number | null;
    readonly favorites: number;
    readonly collections: number;
    readonly known: number;
  };
  /** The app was opened, once per Visit: where from, never what it opened. */
  readonly appOpened: { readonly entryPoint: AppEntryPoint };
}>;

/** Where the app was opened from: its icon, the widget, a notification or a Collection Link. */
export type AppEntryPoint = 'icon' | OutsideEntryPoint;

/** An entry point that opens the app on something of its own, not from its icon. */
export type OutsideEntryPoint = 'widget' | 'notification' | 'collectionLink';

/**
 * How near the Visit's beginning, before or after it, an opening from outside
 * names the Visit's opening: the system hands the app its widget, notification
 * or link at about the time it comes to the foreground, in either order.
 */
const OPENING_WINDOW_MS = 10_000;

/**
 * The Feature Switch each event of the admin's Аналітика goes behind, beside
 * `analytics` (spec #1709): off, the event is not sent. An event not listed
 * goes behind `analytics` alone.
 */
const EVENT_SWITCHES: Partial<Record<AnalyticsEvent, FeatureSwitch>> = {
  sessionStarted: 'analyticsSessions',
  sessionEnded: 'analyticsSessions',
  featureUsed: 'analyticsFeatureUsed',
  searchNoResult: 'analyticsSearchNoResult',
  notificationPermissionAnswered: 'analyticsNotificationPermission',
  npsAnswered: 'analyticsNps',
  gameStarted: 'analyticsGames',
  gameFinished: 'analyticsGames',
  gameAbandoned: 'analyticsGames',
  pickAnswered: 'analyticsPickAnswers',
  controlTapped: 'analyticsTaps',
  weeklySnapshot: 'analyticsWeeklySnapshot',
  appOpened: 'analyticsAppOpened',
};

/**
 * Whether a control's id is a plain name a tap may send: words of Latin
 * letters joined by hyphens, at most 48 characters. An id with a digit, an
 * underscore or any other character (a date, an Entry id, a label's text)
 * is not, so nothing of the reader or the content leaves with a tap.
 */
export function isControlId(control: string): boolean {
  return control.length <= 48 && /^[a-z][a-zA-Z]*(?:-[a-zA-Z]+)*$/.test(control);
}

export type AnalyticsEvent = keyof AnalyticsEvents;

/** The event property that names the Variant of a Feature Switch under test (ADR 0089). */
export type VariantProperty = `variant_${FeatureSwitch}`;

/**
 * Who an event comes from (ADR 0068, 0089): the Install id as the distinct
 * id, the Edition, and the Variant of every Feature Switch on with one, as event
 * properties. Nothing else of the reader goes with it.
 */
export interface AnalyticsReader {
  readonly distinctId: string;
  /** The Edition the event comes from, so the admin reads each Edition apart. */
  readonly edition: string;
  /**
   * Whether the reader is signed in to the Account (ADR 0225): a yes or no
   * and nothing more of the Account, read at each event.
   */
  readonly signedIn: boolean;
  readonly variants: Readonly<Partial<Record<VariantProperty, Variant>>>;
}

/**
 * Where the Analytics events go: the app shell's PostHog adapter, a fake in
 * tests. The Core calls it only while the reader shares their anonymous
 * statistics and the Edition's `analytics` Feature Switch is on.
 */
export interface AnalyticsPort {
  track<E extends AnalyticsEvent>(
    event: E,
    properties: AnalyticsEvents[E],
    reader: AnalyticsReader,
  ): void;
  /** «Ділитися анонімною статистикою» was turned off: send nothing more and drop what waits. */
  stop(): void;
}

/** Analytics as the Core uses it: an event goes to the port only while sharing is allowed. */
export interface Analytics {
  track<E extends AnalyticsEvent>(event: E, properties: AnalyticsEvents[E]): Promise<void>;
  /** Whether the gate lets the event through now, so `track` would send it. */
  sends(event: AnalyticsEvent): Promise<boolean>;
  /** Tells the port sharing was turned off. */
  stop(): void;
}

/** What the Analytics events say of the reader: the Install id and the verdicts of the remote Feature Switches. */
export type AnalyticsSwitches = Pick<RemoteSwitches<Pick<Edition, 'id'>>, 'installId' | 'verdicts'>;

/** Where the Analytics events go and what they say of the reader; a port never goes without the switches. */
export interface AnalyticsSink {
  readonly port: AnalyticsPort;
  readonly switches: AnalyticsSwitches;
}

const everyFeature = FeatureSwitchesSchema.keyof().options;

/** The reader an event comes from, by the verdicts in effect now. */
function readerOf(
  edition: string,
  signedIn: boolean,
  { installId, verdicts }: AnalyticsSwitches,
): AnalyticsReader {
  const variants: Partial<Record<VariantProperty, Variant>> = {};
  for (const feature of everyFeature) {
    const verdict = verdicts[feature];
    if (verdict.on && verdict.variant !== undefined)
      variants[`variant_${feature}`] = verdict.variant;
  }
  return { distinctId: installId, edition, signedIn, variants };
}

/**
 * The one gate of Analytics (ADR 0068): an event reaches the port only while
 * the Edition's `analytics` Feature Switch is on and the reader shares their
 * anonymous statistics (`sharedBy`), both read at each event, and the event's own switch
 * of `EVENT_SWITCHES` is on; otherwise nothing is sent,
 * so neither the Install id nor a Variant leaves the device. The Variants are
 * read at each event, so a Rule's change shows on the next one.
 */
/**
 * When the Visit under way began, while the app is in the foreground. One
 * per app run: a composition reopened in a Visit (switches, a sync, a
 * content patch) ends the Visit the one it replaced began.
 */
export interface Visit {
  begin(at: Date): void;
  /** Ends the Visit under way and gives when it began; none while no Visit is under way. */
  end(): Date | undefined;
  /** The app opened on something of its own from outside at `at`, in a Visit or just before one. */
  openedFrom(entryPoint: OutsideEntryPoint, at: Date): void;
  /**
   * The Visit's opening, once it is known by `at` and only once per Visit: the
   * entry point of an opening from outside within {@link OPENING_WINDOW_MS} of
   * the Visit's beginning, or `icon` once the window passed with none; with
   * `ending`, `icon` at once. None while no Visit is under way.
   */
  opening(at: Date, ending?: 'ending'): AppEntryPoint | undefined;
}

export function createVisit(): Visit {
  let started: Date | undefined;
  let openingSent = false;
  let outside: { readonly entryPoint: OutsideEntryPoint; readonly at: Date } | undefined;
  return {
    begin: (at) => {
      started = at;
      openingSent = false;
    },
    openedFrom: (entryPoint, at) => {
      outside = { entryPoint, at };
    },
    opening: (at, ending) => {
      if (started === undefined || openingSent) return undefined;
      const began = started.getTime();
      if (outside !== undefined && Math.abs(outside.at.getTime() - began) <= OPENING_WINDOW_MS) {
        openingSent = true;
        return outside.entryPoint;
      }
      if (ending === undefined && at.getTime() - began < OPENING_WINDOW_MS) return undefined;
      openingSent = true;
      return 'icon';
    },
    end: () => {
      const began = started;
      started = undefined;
      return began;
    },
  };
}

export function createAnalytics({
  edition,
  userState,
  sink,
  consent,
  signedIn = () => false,
}: {
  edition: Pick<Edition, 'id' | 'isFeatureEnabled'>;
  userState: Pick<UserState, 'read'>;
  sink?: AnalyticsSink | undefined;
  /** The Statistics consent of this device (ADR 0210); without it, no one is asked. */
  consent?: StatisticsConsent | undefined;
  /** Whether the reader is signed in now (ADR 0225); without it, as where the app has no Account, never. */
  signedIn?: (() => boolean) | undefined;
}): Analytics {
  return {
    async track(event, properties) {
      if (sink === undefined) return;
      if (!edition.isFeatureEnabled('analytics')) return;
      const eventSwitch = EVENT_SWITCHES[event];
      if (eventSwitch !== undefined && !edition.isFeatureEnabled(eventSwitch)) return;
      // Read here, in one turn, so an event reaches the port as soon as before the consent.
      if (!sharedBy(await userState.read(userStateRecords.shareCounters), consent)) return;
      sink.port.track(event, properties, readerOf(edition.id, signedIn(), sink.switches));
    },
    async sends(event) {
      if (sink === undefined || !edition.isFeatureEnabled('analytics')) return false;
      const eventSwitch = EVENT_SWITCHES[event];
      if (eventSwitch !== undefined && !edition.isFeatureEnabled(eventSwitch)) return false;
      return sharedBy(await userState.read(userStateRecords.shareCounters), consent);
    },
    stop: () => {
      sink?.port.stop();
    },
  };
}

/** The Feature Switch whose screen each route is (spec #1709): `featureUsed` names it. */
const SCREEN_FEATURES: Readonly<Record<string, FeatureSwitch>> = {
  '/search': 'search',
  '/game': 'game',
  '/game/crossword': 'dailyCrossword',
  '/settings/badges': 'badges',
  '/settings/streak-break': 'streakBreak',
  '/settings/rarity-test': 'rarityTest',
  '/curated-collection/[collectionId]': 'curatedCollections',
  '/c/[linkId]': 'collectionLinks',
};

/** The Feature Switch of the screen at this route, if it is the screen of one. */
export function featureOfScreen(screen: string): FeatureSwitch | undefined {
  return SCREEN_FEATURES[screen];
}
