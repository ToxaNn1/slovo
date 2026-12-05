import {
  createCollectionLinkCopy,
  type CollectionLinkCopy,
} from './collection-links/copy-collection';
import { openCollectionSharing, type CollectionSharing } from './collection-links/share-collection';
import { openCollections, type Collections } from './saved/collections';
import { buildDataExport, type DataExport } from './data-export/data-export';
import { anagramMode } from './game/anagram-mode';
import { anglicismMode } from './game/anglicism-mode';
import { buildIdiomMode } from './game/build-idiom-mode';
import { byLettersMode } from './game/by-letters-mode';
import { correctionMode } from './game/correction-mode';
import { openDailyCrossword, type DailyCrossword } from './game/daily-crossword';
import { openCycle } from './feed/cycle';
import { openCorrectionTypes, type CorrectionTypes } from './dashboard/correction-types';
import { openCuratedCollections, type CuratedCollections } from './dashboard/curated-collections';
import { openDashboard, type Dashboard } from './dashboard/dashboard';
import { openMoodCheckIns, type MoodCheckIns } from './mood/mood';
import { createDayChange, type OpenedEntry } from './feed/day-change';
import type { Edition } from './edition/edition';
import { createTextComparison } from './text/text-comparison';
import type { Entries } from './entries/entries';
import type { EntryRowModel } from './entries/entry-row';
import { openFavorites, type Favorites } from './saved/favorites';
import { buildEntryCard, buildFeedCard, openFeed, type Feed } from './feed/feed';
import { createCommunityWord } from './feed/community-word';
import { noFeedNotices, openFeedNotices, type FeedNotices } from './feed/feed-notices';
import { createNotificationExplainer } from './notifications/notification-explainer';
import { asReviewIfDue, type AnyEntryCard } from './feed/feed-card';
import { openGame, type Game } from './game/game';
import { createQuickQuestion, quickQuestionSourceId } from './game/quick-question';
import type { GameMode } from './game/game-mode';
import { guessWord } from './game/guess-word';
import { idiomMeaningMode } from './game/idiom-meaning-mode';
import { originMode } from './game/origin-mode';
import { pairsMode } from './game/pairs-mode';
import { stressMode } from './game/stress-mode';
import { survivalMode } from './game/survival-mode';
import { timedMode } from './game/timed-mode';
import { typeWordMode } from './game/type-word-mode';
import { openHistory, type History } from './saved/history';
import { openWordOfTheDayArchive, type WordOfTheDayArchive } from './saved/word-of-the-day-archive';
import { openDueQuiz, type DueQuiz } from './knowledge/due-quiz';
import { openKnowledge, type Knowledge } from './knowledge/knowledge';
import { moveToReplacingWords } from './replaced-words/replaced-words';
import { seededRandomOf } from './game/seeded-random';
import { openBadges, type Badges } from './progress/badges';
import {
  countersTurnOf,
  openCommunityCounters,
  type CommunityCounters,
} from './community-counters/counter-deltas';
import type { HiddenEntries } from './mix/hidden-entries';
import { createHiding, type Hiding } from './mix/hiding';
import type { Mix } from './entries/mix';
import { openChosenMix, type ChosenMix } from './mix/chosen-mix';
import { openEligibility } from './mix/open-eligibility';
import type { NotificationScheduling } from './notifications/notification-plan';
import { openNotifications, type Notifications } from './notifications/notifications';
import { openOnboarding, type Onboarding } from './onboarding/onboarding';
import { openQuestionnaire, type Questionnaire } from './questionnaire/questionnaire';
import type { LocalDate } from './local-date';
import type { Backend, Clock, ContentReadPort, NotificationKind, Random, Schedule } from './ports';
import { openActiveDays } from './progress/active-days';
import { openXpLog, type XpLog } from './progress/xp-log';
import { openStreakBreak, type StreakBreak } from './progress/streak-break';
import { openReaderName, type ReaderName } from './settings/reader-name';
import { openProgress, type Progress } from './progress/progress';
import { createWeeklyRecap, type WeeklyRecap } from './feed/weekly-recap';
import { createRarityTest, type RarityTest } from './mix/rarity-test';
import type { RarityRangeSetting } from './entries/rarity-range';
import { createRecentQueries, type RecentQueries } from './search/recent-queries';
import { createSearch, withNoResultEvent, type Search } from './search/search';
import type { UserState } from './user-state/user-state';
import { createSpotlight, type Spotlight } from './spotlight/spotlight';
import type { StatisticsConsent } from './statistics/statistics-consent';
import { createSubject, type Subject } from './subject';
import {
  createAnalytics,
  createVisit,
  type OutsideEntryPoint,
  type Visit,
  type AnalyticsSink,
  type EntryEventProperties,
  type ShareCardKind,
  featureOfScreen,
  isControlId,
} from './analytics/analytics';
import { openProgressShareCards, type ProgressShareCards } from './share/progress-share-cards';
import { createWidget, type Widget } from './widget/widget';
import { openWordOfTheDay } from './feed/word-of-the-day';

/**
 * The Core features that open once the Language Pack is open, linked to each
 * other inside the composition, so a shell subscribes to what it draws and
 * holds no rule between them. The settings open before the
 * Language Pack and stay apart. Its `hide` and `unhide` hold the rules of
 * the card's hide action and of the Hidden screen, each with its undo, so the
 * shell only shows the action sheet and the toast.
 */
export interface Composition extends Hiding {
  /** The Feed of the app session. */
  readonly feed: Feed;
  /** The Dashboard, the home's blocks for the local day. */
  readonly dashboard: Dashboard;
  /** The Correction Types, the rail's tiles and each type's Corrections; none with `correctionTypes` off. */
  readonly correctionTypes: CorrectionTypes;
  /** The Curated Collections, the «SLOVO пропонує» rail's cards; none with `curatedCollections` off. */
  readonly curatedCollections: CuratedCollections;
  /** The daily Mood check-in the Dashboard asks; asking and asking nothing with `mood` off. */
  readonly mood: MoodCheckIns;
  /** Favorites, which a heart tapped anywhere changes. */
  readonly favorites: Favorites;
  /** Collections, which the sheet and the Collections screens change. */
  readonly collections: Collections;
  /** The recipient's side of a Collection Link: its preview and «Додати собі». */
  readonly collectionLinkCopy: CollectionLinkCopy;
  /** The sender's side of a Collection Link: «Поділитися посиланням» of a Collection's menu. */
  readonly collectionSharing: CollectionSharing;
  /** History, which the Feed records in the same write as Seen. */
  readonly history: History;
  /** Builds the reader's Data export of this Edition from the user state, at the Clock's now (ADR 0135). */
  readonly dataExport: () => Promise<DataExport>;
  /**
   * The Word of the Day archive «Слова дня», the days whose Word of the Day's
   * card was Seen. Opening a Word from it makes nothing Seen: open
   * it with `entryCard`.
   */
  readonly wordOfTheDayArchive: WordOfTheDayArchive;
  /** The Hidden Entries, eligible nowhere until restored. */
  readonly hiddenEntries: HiddenEntries;
  /** The Mix, whose Categories out of it are the Hidden Categories. */
  readonly mix: Mix;
  /**
   * The Mix as the reader chose it now on «Теми», which the Mix keeps after;
   * while the reader is there, each change of the Mix, the Rarity Range or
   * the Hidden Entries stands at once and the Cycle, the plan, the Feed and
   * the Game follow them all once the reader leaves (see `Eligibility.hold`).
   */
  readonly chosenMix: ChosenMix;
  /** The Knowledge Marks, which an Entry card's «Знаю» and «Не знаю» change. */
  readonly knowledge: Knowledge;
  /** The Due Quiz «Перевір себе» on the «Вчу» list; no questions with `dueQuiz` off. */
  readonly dueQuiz: DueQuiz;
  /** The Community Counters, which the reader's own Knowledge Marks and Favorites change. */
  readonly communityCounters: CommunityCounters;
  /**
   * Progress: the Streak and the Best Streak, derived from the Active Days,
   * the stats sheet's counts, which a heart, a Collection change and a Seen
   * Entry change at once, the Game's best result and the knowledge counts.
   */
  readonly progress: Progress;
  /**
   * The XP log: the XP the Game's learning actions earn and the Daily Goals
   * set, kept per Edition, and the total, today's XP and today's Daily Goal
   * derived from it, which the XP bar shows (ADR 0066).
   */
  readonly xpLog: XpLog;
  /** The Badges: kept milestones the Edition chooses from the Core's catalogue of conditions (ADR 0066). */
  readonly badges: Badges;
  /** The Break: a pause of the Streak the reader starts, up to 7 days, once every 30 days (ADR 0066). */
  readonly streakBreak: StreakBreak;
  /** The reader's optional name on the Profile, which syncs and reaches no Analytics. */
  readonly readerName: ReaderName;
  /** The Weekly Recap, whose numbers its Feed Notice shows on a local Monday. */
  readonly weeklyRecap: WeeklyRecap;
  /** The progress Share Cards on offer today: a Level reached, a Badge earned, a Streak milestone. */
  readonly progressShareCards: ProgressShareCards;
  /**
   * Tells the composition the app is in the foreground: it came back from the
   * background, or the shell's timer fired when the next local day started
   * while it was open (see `untilNextLocalDay`). The composition decides
   * whether a new local day started and turns to it in one fixed order: the
   * morning Word becomes the Word of the Day, today an Active Day, the
   * notification plan is made again and the Feed opens the day. On the same
   * day it only reads the permission again and plans by it. It runs in turn
   * with an Entry opened from a notification or the widget, so the two never
   * run side by side. Should every try to plan the Game's offers have failed,
   * the Game tries again.
   */
  resume(): Promise<void>;
  /** The Notification times, the notification sound and the plan, kept on this device. */
  readonly notifications: Notifications;
  /**
   * The Game: the Game Modes on offer, which a hide, a restore or a Mix change
   * may stop or let start, and the Game in play, kept in memory for the session.
   */
  readonly game: Game;
  /**
   * The onboarding, which opens on launch until the reader finishes it: its
   * steps, with SLOVO ID last when the Edition has the Account, the ask for
   * permission, and its sample notification, taken from the plan.
   */
  readonly onboarding: Onboarding;
  /** The questionnaire past the onboarding: its later questions through Feed Notices and the retake in Settings. */
  readonly questionnaire: Questionnaire;
  /**
   * Search, over every live Entry that is not Hidden, the Mix and the Rarity
   * Ceiling aside; nothing while the Edition turns it off. Open
   * what it finds with `openedFromSearch`.
   */
  readonly search: Search;
  /** The last 10 queries a Search result was opened from, kept on this device. */
  readonly recentQueries: RecentQueries;
  /** The Rarity Test, which draws the Words it asks about and sets the Rarity Range by the answers. */
  readonly rarityTest: RarityTest;
  /** The Rarity Range, the one «Рідкість» setting every surface obeys. */
  readonly rarityRange: RarityRangeSetting;
  /**
   * The Daily Crossword: today's crossing one with the progress this device
   * made in it, the one its card and its screen both draw, turning with the
   * day; none on a day no pattern fills or while it is off.
   */
  readonly dailyCrossword: DailyCrossword;
  /**
   * The Entry card of any Entry, Retired or not, for a screen that opens a
   * kept Entry or the Synonym Row a Word card links back to; nothing for an id the Language Pack doesn't have. The card of
   * today's Word of the Day carries its day, and the card of an Entry due for
   * Review is a Review (`review`), as in the Feed. Opening it never
   * makes the Entry Seen: Seen comes from the Feed, a notification or the
   * widget, never from Search.
   */
  entryCard(entryId: string): Promise<AnyEntryCard | undefined>;
  /**
   * Opens a Word from a notification: its Entry card, like `entryCard`, once
   * it is Seen, in History and today is an Active Day, in one write. It joins
   * History as the Word of the Day's card only if it is today's Word of the
   * Day, which on a new day is the Word of its morning notification. A
   * Hidden or Retired Word opens as a kept Entry and is Seen only if it is
   * still eligible, so a Hidden Entry never re-enters History. Nothing for
   * an id the Language Pack doesn't have: the Feed opens instead. Opening it
   * again writes nothing new. On a new local day it turns the composition to
   * the day, as `resume` does, with today's Active Day in the Word's write.
   */
  openedFromNotification(entryId: string): Promise<AnyEntryCard | undefined>;
  /**
   * Opens an Entry from a Search result: its Entry card, like `entryCard`.
   * It writes nothing, so the Entry is not Seen and History stays as it was.
   */
  openedFromSearch(entryId: string): Promise<AnyEntryCard | undefined>;
  /** The row model of any Entry, Retired or not, for a list; nothing for an id the Language Pack doesn't have. */
  entryRow(entryId: string): Promise<EntryRowModel | undefined>;
  /**
   * The live Entries of one Category of the kind's list, Words or
   * Corrections, in the Language Pack's order, a Retired one left out and the
   * Mix aside, for the Category screens. Like Search, it makes nothing Seen
   * and writes nothing.
   */
  categoryEntries: Entries['ofCategory'];
  /**
   * The home-screen widget: the Widget Snapshot the app writes for it, and an
   * Entry opened from it.
   */
  readonly widget: Widget;
  /**
   * The Analytics events of what the shell draws and plays (ADR 0068): sent
   * only while sharing is allowed, and never failing.
   */
  readonly analytics: {
    pronunciationPlayed(entryId: string): Promise<void>;
    wordHistoryOpened(entryId: string): Promise<void>;
    screenViewed(screen: string): Promise<void>;
    /** The reader tapped the named control on the screen; a control id that is no plain name sends nothing. */
    controlTapped(screen: string, control: string): Promise<void>;
    /** The reader sent a Share Card from the system share sheet. */
    shareCardShared(card: ShareCardKind): Promise<void>;
    /** The reader opened the app from a notification of this kind. */
    notificationOpened(kind: NotificationKind): Promise<void>;
    /** The app came to the foreground: a Visit begins. */
    sessionStarted(): Promise<void>;
    /** The app left the foreground: the Visit begun last ends, with how long it ran. */
    sessionEnded(): Promise<void>;
  };
  /** The iPhone search: the Spotlight Snapshot the app hands its native module. */
  readonly spotlight: Spotlight;
  /**
   * Closes the composition, once the shell opened another over the same user
   * state: from then on it writes nothing to the user state, hands
   * the device no plan, and the Game tries no planning of its offers again.
   * What it reads stays as it was. Resolves once the writes and the plans it
   * had under way end; never rejects.
   */
  close(): Promise<void>;
}

/**
 * The ports the composition writes through, made to do nothing once it
 * closes: a write, a plan handed to the device or a planning of the Game's
 * offers tried again. `close` cancels the tries waiting and resolves once the
 * writes and the plans under way end.
 */
function closable({
  userState,
  scheduling,
  schedule,
}: {
  userState: UserState;
  scheduling?: NotificationScheduling;
  schedule?: Schedule;
}): {
  userState: UserState;
  scheduling: NotificationScheduling | undefined;
  schedule: Schedule | undefined;
  /** Settles once the composition closes, so a request waiting to try again answers. */
  stopped: Promise<void>;
  close: () => Promise<void>;
} {
  let closed = false;
  let stop: () => void = () => undefined;
  const stopped = new Promise<void>((resolve) => {
    stop = resolve;
  });
  const underWay = new Set<Promise<void>>();
  const waiting = new Set<() => void>();
  /** Runs `change` unless the composition is closed, and keeps it under way until it ends. */
  function unlessClosed(change: () => Promise<void>): Promise<void> {
    if (closed) return Promise.resolve();
    const done = change();
    underWay.add(done);
    const end = () => underWay.delete(done);
    done.then(end, end);
    return done;
  }
  return {
    userState: { ...userState, write: (changes) => unlessClosed(() => userState.write(changes)) },
    scheduling: scheduling && {
      ...scheduling,
      scheduler: {
        ...scheduling.scheduler,
        replacePlan: (plan) => unlessClosed(() => scheduling.scheduler.replacePlan(plan)),
      },
    },
    schedule:
      schedule &&
      ((run, delay) => {
        if (closed) return () => undefined;
        const cancel = schedule(() => {
          waiting.delete(cancel);
          run();
        }, delay);
        waiting.add(cancel);
        return () => {
          waiting.delete(cancel);
          cancel();
        };
      }),
    stopped,
    async close() {
      closed = true;
      stop();
      for (const cancel of waiting) cancel();
      waiting.clear();
      await Promise.allSettled(underWay);
    },
  };
}

/**
 * The Core's own Game Modes, registered through the same Extension Point as an
 * Edition's, in the order the mode screen lists them within a group.
 */
const coreGameModes: readonly GameMode[] = [
  guessWord,
  correctionMode,
  stressMode,
  pairsMode,
  anagramMode,
  byLettersMode,
  typeWordMode,
  originMode,
  anglicismMode,
  idiomMeaningMode,
  buildIdiomMode,
  survivalMode,
  timedMode,
];

/** Leaves the error unhandled, as a rejection no one awaits. */
function leaveUnhandled(error: unknown): void {
  void Promise.resolve().then(() => {
    throw error;
  });
}

/**
 * Opens the composition for a new app session, once the Language Pack is
 * open: one Entries module, one Cycle and one Word of the Day over the stored
 * user state, shared by every feature it opens. The Cycle and the Word of the
 * Day keep their state in memory for the session (ADR 0013), so open one
 * composition per app session. Opening it makes today an Active Day and
 * makes the notification plan, which `scheduling` hands to the device;
 * without it, as in tools and in tests of other features, nothing is planned.
 * The Game offers the Core's Game Modes, then `gameModes`, the ones an Edition
 * adds through the Extension Point. It tries a failed planning of their
 * offers again by `schedule`, and on each `resume`; without `schedule`, as in
 * tests of other features, only on `resume`. Close it with `close` once
 * another opens over the same user state.
 */
export async function openComposition({
  content,
  edition,
  clock,
  random,
  starterWords = [],
  gameModes = [],
  feedNotices = noFeedNotices,
  backend,
  analytics: analyticsSink,
  consent,
  visit = createVisit(),
  signedIn,
  reportError = leaveUnhandled,
  ...ports
}: {
  content: ContentReadPort;
  /** The Edition as the app runs it (the Edition in effect, ADR 0203); each module reads of it what it names. */
  edition: Edition;
  userState: UserState;
  clock: Clock;
  random: Random;
  /**
   * The ids of the Words whose media the app bundles as Starter Media (ADR
   * 0099), which the first Cycle opens with; without it, as in tools and
   * tests of other features, the first Cycle orders every Word alike.
   */
  starterWords?: readonly string[];
  scheduling?: NotificationScheduling;
  schedule?: Schedule;
  gameModes?: readonly GameMode[];
  /** Feed Notices of each day beside those the Core makes, the Weekly Recap, the first-week card, Yesterday, the offer to save progress and «Може, на сьогодні досить?»; without it, none. */
  feedNotices?: FeedNotices;
  /**
   * The backend (ADR 0064), which the Community Word the Feed shows on a
   * Monday and the Collection Links, which a link opened from outside reads
   * and sharing a Collection makes, reach; without it, as in tests of other
   * features, there is no Community Word, no link is available and none is
   * shared.
   */
  backend?: Pick<Backend, 'collectionLinks' | 'counters'>;
  /** Where the Analytics events go (ADR 0068); without it, as in tools and tests of other features, nowhere. */
  analytics?: AnalyticsSink;
  /** The Statistics consent of this device (ADR 0210); without it, no one is asked. */
  consent?: StatisticsConsent | undefined;
  /** The app run's Visit, which outlives a reopen; without it, this composition's own. */
  visit?: Visit;
  /**
   * Whether the reader is signed in to the Account, which opens apart from
   * the composition; without it, as in tools and tests of other
   * features, the Feed offers no saving of progress.
   */
  signedIn?: () => boolean;
  /**
   * Where an error goes that the Core goes on past, as one following
   * eligibility after a change already written; without it, the error is
   * left unhandled, which the app's crash reports take.
   */
  reportError?: (error: unknown) => void;
}): Promise<Composition> {
  const { userState, scheduling, schedule, stopped, close } = closable(ports);
  /** The Edition's text comparison, built once and handed to every module that compares text. */
  const comparison = createTextComparison(edition);
  // The named subjects the modules link through, made before any
  // module opens. A subject's listeners follow in the order the modules open.
  const eligibility: Subject<void> = createSubject();
  const seen: Subject<string> = createSubject();
  const dayStarted: Subject<LocalDate> = createSubject();
  const opened: Subject<OpenedEntry> = createSubject();
  const dayTurned: Subject<LocalDate> = createSubject();
  const returned: Subject<void> = createSubject();
  // Before any module reads the user state: the records of a Retired Word move
  // to the Word that replaces it (ADR 0214). The composition opens after the
  // pack does, after each Patch and after each sync that wrote, so each runs it.
  await moveToReplacingWords({ content, userState });
  // The Entries read the reader's choices live; the Mix opens before the
  // Feed, whose turns follow its kind weights.
  const { entries, rows, mix, rarityRange, hiddenEntries, hold } = await openEligibility({
    content,
    edition,
    userState,
    clock,
    eligibility,
    reportError,
  });
  const cycle = await openCycle({ entries, userState, random, starterWords });
  // The Cycle reads the eligible Entries first; the Feed, the plan and the Game follow it.
  eligibility.subscribe(() => cycle.readEligibleAgain());
  const wordOfTheDay = await openWordOfTheDay({ cycle, userState, clock });
  const analytics = createAnalytics({ edition, userState, sink: analyticsSink, consent });
  const { history, recorder } = await openHistory({ rows, userState, clock });
  const xpLog = await openXpLog({
    edition,
    userState,
    clock,
    random,
    dayTurned,
    analytics,
    history,
    rows,
    isFirstCycle: () => cycle.isFirst(),
  });
  const readerName = await openReaderName({ userState });
  const activeDays = await openActiveDays({ edition, userState, clock, xpLog, analytics });
  const day = createDayChange({
    clock,
    wordOfTheDay,
    activeDays,
    dayStarted,
    opened,
    dayTurned,
    returned,
  });
  const communityCounters = openCommunityCounters({
    edition,
    userState,
    // The turn of the user state as it was handed over, which the counters' sending is opened over too.
    inTurn: countersTurnOf(ports.userState),
    consent,
  });
  /** Emits an event about the Entry with its kind, rarity and Category; a failure is lost, never thrown. */
  async function withEntryProperties(
    entryId: string,
    track: (properties: EntryEventProperties) => Promise<void>,
  ): Promise<void> {
    try {
      const entry = await entries.get(entryId);
      if (entry === undefined) return;
      await track({
        entryKind: entry.kind,
        rarity: entry.kind === 'word' ? entry.rarity : null,
        categoryId: entry.kind === 'word' || entry.kind === 'correction' ? entry.categoryId : null,
      });
    } catch {
      // Analytics never stands in the way of what the reader does.
    }
  }
  /** Emits the event about the Entry with its kind, rarity and Category alone. */
  function entryEvent(
    event:
      | 'seen'
      | 'known'
      | 'unknown'
      | 'favoriteAdded'
      | 'favoriteRemoved'
      | 'pronunciationPlayed'
      | 'wordHistoryOpened',
    entryId: string,
  ): Promise<void> {
    return withEntryProperties(entryId, (properties) => analytics.track(event, properties));
  }
  seen.subscribe((entryId) => entryEvent('seen', entryId));
  // The Knowledge Marks leave a Hidden Entry out, and turn to a new day before anything of it is written.
  const knowledge = await openKnowledge({
    edition,
    rows,
    hiddenEntries,
    userState,
    clock,
    countMark: async (entryId, mark, write) => {
      if (mark !== undefined) void entryEvent(mark, entryId);
      return communityCounters.countMark(entryId, mark, write);
    },
    dayStarted,
    xp: xpLog,
    reviewAnswered: (entryId, mark) =>
      withEntryProperties(entryId, (properties) =>
        analytics.track('reviewAnswered', { ...properties, mark }),
      ),
  });
  // On a day turned to, the plan is made again before the Feed opens the day
  // and the Game plans its offers; on a change of eligibility, before the Feed
  // follows the Cycle, so the order the three open in is the order they follow in.
  const notifications = await openNotifications({
    edition,
    userState,
    cycle,
    entries,
    clock,
    random,
    wordOfTheDay,
    takeMorningWord: () => day.takeMorningWord(),
    scheduling,
    eligibility,
    seen,
    dayTurned,
    returned,
    xpLog,
    activeDays,
    analytics,
  });
  const later = openQuestionnaire({
    edition,
    userState,
    clock,
    mix,
    xpLog,
    analytics,
  });
  // The Feed reads the day's Mood for each card it adds; the check-in follows the day change.
  const mood = await openMoodCheckIns({
    edition,
    userState,
    clock,
    dayTurned,
    analytics,
    rarityRange,
  });
  // The Feed keeps a day in the archive, which the Dashboard and the Spotlight read.
  const { archive: wordOfTheDayArchive, recorder: archiveRecorder } = await openWordOfTheDayArchive(
    { content, edition, userState, clock, dayTurned },
  );
  const feed = await openFeed({
    entries,
    userState,
    clock,
    cycle,
    knowledge,
    wordOfTheDay,
    history: recorder,
    seenBefore: (entryId) =>
      hiddenEntries.has(entryId) || history.list.some((entry) => entry.entryId === entryId),
    xpLog,
    archive: archiveRecorder,
    notices: openFeedNotices({
      edition,
      userState,
      clock,
      entries,
      hiddenEntries,
      history,
      xpLog,
      activeDays,
      // The Weekly Recap opens below, once Favorites and Progress it reads are
      // open; the Feed asks for a day's Feed Notices only for a card after the
      // first, which none asks for before the composition opens.
      weeklyRecap: () => weeklyRecap,
      signedIn,
      comparison,
      sources: [
        feedNotices,
        backend === undefined
          ? noFeedNotices
          : createCommunityWord({ edition, entries, hiddenEntries, userState, backend, clock }),
        later.notices,
        // Without a scheduler there is no device to ask.
        scheduling === undefined
          ? noFeedNotices
          : createNotificationExplainer({
              edition,
              userState,
              clock,
              xpLog,
              permission: () => notifications.state.permission,
            }),
      ],
    }),
    mix,
    mood,
    eligibility,
    seen,
    dayTurned,
    opened,
    quickQuestion: createQuickQuestion({
      edition,
      comparison,
      entries,
      knowledge,
      xp: xpLog,
      userState,
      random,
      modes: [...coreGameModes, ...gameModes],
      answered: ({ entry, source }, right) =>
        withEntryProperties(entry.id, (properties) =>
          analytics.track('quickQuestionAnswered', {
            ...properties,
            right,
            mode: quickQuestionSourceId(source),
          }),
        ),
    }),
  });
  // The Game Modes are planned once the day is turned to, last of what follows
  // it: planning reads the whole pack, so the launch never waits for it. A
  // start or a change of eligibility waits its turn behind it, and a planning
  // that fails is tried again.
  const game = await openGame({
    edition,
    comparison,
    entries,
    history,
    knowledge,
    xp: xpLog,
    userState,
    clock,
    random,
    ...(schedule === undefined ? {} : { schedule }),
    modes: [...coreGameModes, ...gameModes],
    eligibility,
    dayTurned,
    returned,
    analytics,
  });
  const [favorites, collections] = await Promise.all([
    openFavorites({
      rows,
      userState,
      clock,
      communityCounters: {
        countSaved: async (entryId, saved, write) => {
          void entryEvent(saved ? 'favoriteAdded' : 'favoriteRemoved', entryId);
          return communityCounters.countSaved(entryId, saved, write);
        },
      },
    }),
    openCollections({ rows, userState, clock, random, comparison }),
  ]);
  const badges = await openBadges({
    edition,
    userState,
    xpLog,
    knowledge,
    activeDays,
    analytics,
  });
  const progress = openProgress({
    edition,
    clock,
    activeDays,
    history,
    favorites,
    collections,
    game,
    knowledge,
  });
  const weeklyRecap = createWeeklyRecap({
    edition,
    userState,
    clock,
    history,
    favorites,
    progress,
    activeDays,
    xpLog,
  });
  await day.resume();
  // Once the day is turned to, so its hero is today's Word of the Day.
  const correctionTypes = await openCorrectionTypes({
    edition,
    entries,
    userState,
    seen,
    hiddenEntries,
  });
  const curatedCollections = await openCuratedCollections({
    edition,
    content,
    userState,
    clock,
    dayTurned,
    entries,
    collections,
    hiddenEntries,
    knowledge,
  });
  const dashboard = await openDashboard({
    edition,
    entries,
    cycle,
    wordOfTheDay,
    feed,
    mood,
    archive: wordOfTheDayArchive,
    clock,
    correctionTypes,
    curatedCollections,
    seen,
    dayTurned,
  });
  // Once the day is turned to, so the welcome shows today's Word of the Day.
  const rarityTest = createRarityTest({ edition, entries, rarityRange, random });
  const onboarding = await openOnboarding({
    edition,
    userState,
    clock,
    entries,
    wordOfTheDay,
    feed,
    mix,
    xpLog,
    analytics,
    backend,
    notifications,
    consent,
  });
  async function entryCard(entryId: string): Promise<AnyEntryCard | undefined> {
    const entry = await entries.get(entryId);
    // Today's Word of the Day carries its day, as on its Feed card.
    const today = wordOfTheDay.chosen();
    const card =
      entry?.kind === 'word' && today?.wordId === entry.id
        ? await buildEntryCard(entries, entry, today.date)
        : await buildFeedCard(entries, entryId);
    if (card === undefined) return undefined;
    // A Review wherever its card is shown, as on the Feed.
    return asReviewIfDue(card, knowledge);
  }
  /** An Entry opened from outside the app, from a notification or the widget: one rule for both. */
  async function openedFromOutside(entryId: string): Promise<AnyEntryCard | undefined> {
    await day.opened(entryId);
    return entryCard(entryId);
  }
  /**
   * Sends the Visit's opening once it is known (ticket #2489): one per Visit,
   * with its entry point only. Never fails.
   */
  async function sendOpening(ending?: 'ending'): Promise<void> {
    const entryPoint = visit.opening(clock.now(), ending);
    if (entryPoint !== undefined)
      await analytics.track('appOpened', { entryPoint }).catch(() => undefined);
  }
  /** The app opened on something of its own from outside: it may name the Visit's opening. */
  async function openedFrom(entryPoint: OutsideEntryPoint): Promise<void> {
    visit.openedFrom(entryPoint, clock.now());
    await sendOpening();
  }
  const collectionLinkCopy = createCollectionLinkCopy({
    backend,
    edition,
    rows,
    collections,
    schedule,
    random,
    stopped,
  });
  return {
    feed,
    dashboard,
    correctionTypes,
    curatedCollections,
    mood,
    favorites,
    collections,
    collectionLinkCopy: {
      async preview(linkId) {
        await openedFrom('collectionLink');
        return collectionLinkCopy.preview(linkId);
      },
    },
    collectionSharing: openCollectionSharing({
      backend,
      edition,
      collections,
      schedule,
      random,
      stopped,
    }),
    history,
    dataExport: () => buildDataExport({ userState, clock, edition, rows }),
    wordOfTheDayArchive,
    hiddenEntries,
    mix,
    chosenMix: openChosenMix({ mix, schedule, hold }),
    knowledge,
    dueQuiz: openDueQuiz({
      edition,
      knowledge,
      entries,
      hiddenEntries,
      comparison,
      clock,
      seeded: seededRandomOf,
    }),
    communityCounters,
    progress,
    xpLog,
    badges,
    streakBreak: openStreakBreak({ edition, userState, clock, xpLog, analytics }),
    readerName,
    weeklyRecap,
    progressShareCards: openProgressShareCards({ edition, clock, xpLog, badges, activeDays }),
    resume: () => day.resume(),
    notifications,
    game,
    onboarding,
    questionnaire: later.questionnaire,
    search: withNoResultEvent(createSearch({ content, edition, comparison, userState }), analytics),
    recentQueries: createRecentQueries({ comparison, userState }),
    rarityTest,
    rarityRange,
    dailyCrossword: openDailyCrossword({
      entries,
      userState,
      clock,
      schedule,
      edition,
      xp: xpLog,
      analytics,
      dayTurned,
      eligibility,
    }),
    ...createHiding({ rows, hiddenEntries, mix }),
    entryCard,
    async openedFromNotification(entryId) {
      await openedFrom('notification');
      return openedFromOutside(entryId);
    },
    // Opened from inside the app: nothing Seen.
    openedFromSearch: entryCard,
    entryRow: (entryId) => rows.row(entryId),
    categoryEntries: (of, categoryId) => entries.ofCategory(of, categoryId),
    widget: createWidget({
      edition,
      entries,
      favorites,
      collections,
      history,
      onboarding,
      progress,
      activeDays,
      userState,
      clock,
      async opened(entryId) {
        await openedFrom('widget');
        return openedFromOutside(entryId);
      },
    }),
    spotlight: createSpotlight({
      edition,
      entries,
      favorites,
      collections,
      wordOfTheDayArchive,
    }),
    analytics: {
      pronunciationPlayed: (entryId) => entryEvent('pronunciationPlayed', entryId),
      wordHistoryOpened: (entryId) => entryEvent('wordHistoryOpened', entryId),
      async screenViewed(screen) {
        await sendOpening();
        await analytics.track('screenViewed', { screen }).catch(() => undefined);
        const feature = featureOfScreen(screen);
        if (feature !== undefined)
          await analytics.track('featureUsed', { feature }).catch(() => undefined);
      },
      async controlTapped(screen, control) {
        if (isControlId(control))
          await analytics.track('controlTapped', { screen, control }).catch(() => undefined);
      },
      shareCardShared: (card) =>
        analytics.track('shareCardShared', { card }).catch(() => undefined),
      notificationOpened: (kind) =>
        analytics.track('notificationOpened', { kind }).catch(() => undefined),
      async sessionStarted() {
        visit.begin(clock.now());
        await analytics.track('sessionStarted', {}).catch(() => undefined);
        await sendOpening();
      },
      async sessionEnded() {
        await sendOpening('ending');
        const began = visit.end();
        if (began === undefined) return;
        const durationSeconds = Math.round((clock.now().getTime() - began.getTime()) / 1000);
        await analytics.track('sessionEnded', { durationSeconds }).catch(() => undefined);
      },
    },
    close,
  };
}
