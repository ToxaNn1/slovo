import type { ReadsAgain } from './read-again';
import type { CompositionSession } from './composition-parts';
import type { RarityRangeSetting } from './entries/rarity-range';
import type { Mix } from './entries/mix';
import type { Cycle } from './feed/cycle';
import type { DayChange } from './feed/day-change';
import { openFeed, type Feed } from './feed/feed';
import type { WordOfTheDay } from './feed/word-of-the-day';
import { openMoodCheckIns, type MoodCheckIns } from './mood/mood';
import { openNotifications } from './notifications/notifications';
import type { OwnWords } from './own-words/own-words';
import { openQuestionnaire } from './questionnaire/questionnaire';
import type { History, HistoryRecorder } from './saved/history';
import { openWordOfTheDayArchive, type WordOfTheDayArchive } from './saved/word-of-the-day-archive';
import type { EntryEvents } from './composition-analytics';
import type { Entries } from './entries/entries';
import { createCommunityWord } from './feed/community-word';
import {
  noFeedNotices,
  openFeedNotices,
  type FeedNoticeQueue,
  type FeedNotices,
} from './feed/feed-notices';
import type { WeeklyRecap } from './feed/weekly-recap';
import type { GameMode } from './game/game-mode';
import { createQuickQuestion, quickQuestionSourceId } from './game/quick-question';
import type { Knowledge } from './knowledge/knowledge';
import type { HiddenEntries } from './mix/hidden-entries';
import { createNotificationExplainer } from './notifications/notification-explainer';
import type { NotificationScheduling } from './notifications/notification-plan';
import type { Notifications } from './notifications/notifications';
import type { Backend, ContentReadPort } from './ports';
import type { ActiveDays } from './progress/active-days';
import type { XpLog } from './progress/xp-log';
import type { UserState } from './user-state/user-state';

/**
 * The queue of the Feed Notices of each day: the Edition's own, the
 * Community Word while there is a backend, the questionnaire's later
 * questions and, while there is a device to ask, the notification explainer,
 * beside those the Core makes.
 */
function compositionFeedNotices({
  session: { edition, alwaysHeld, clock, comparison, analytics },
  entries,
  hiddenEntries,
  history,
  xpLog,
  activeDays,
  weeklyRecap,
  signedIn,
  feedNotices,
  backend,
  laterNotices,
  scheduling,
  notifications,
}: {
  session: CompositionSession;
  entries: Entries;
  hiddenEntries: HiddenEntries;
  history: History;
  xpLog: XpLog;
  activeDays: ActiveDays;
  /** The Weekly Recap, read only when asked: it opens after the Feed. */
  weeklyRecap: () => WeeklyRecap;
  signedIn: (() => boolean) | undefined;
  feedNotices: FeedNotices;
  backend: Pick<Backend, 'collectionLinks' | 'counters'> | undefined;
  /** The questionnaire's later questions. */
  laterNotices: FeedNotices;
  scheduling: NotificationScheduling | undefined;
  notifications: Pick<Notifications, 'state'>;
}): FeedNoticeQueue {
  return openFeedNotices({
    edition,
    userState: alwaysHeld,
    clock,
    entries,
    hiddenEntries,
    history,
    xpLog,
    activeDays,
    weeklyRecap,
    signedIn,
    comparison,
    analytics,
    sources: [
      feedNotices,
      backend === undefined
        ? noFeedNotices
        : createCommunityWord({
            edition,
            entries,
            hiddenEntries,
            userState: alwaysHeld,
            backend,
            clock,
          }),
      laterNotices,
      // Without a scheduler there is no device to ask.
      scheduling === undefined
        ? noFeedNotices
        : createNotificationExplainer({
            edition,
            userState: alwaysHeld,
            clock,
            xpLog,
            permission: () => notifications.state.permission,
          }),
    ],
  });
}

/** The Feed's Quick Question over the Game Modes, whose answer is an Analytics event. */
function compositionQuickQuestion({
  session: { edition, comparison, userState, random, analytics },
  entries,
  knowledge,
  xpLog,
  modes,
  withEntryProperties,
}: {
  session: CompositionSession;
  entries: Entries;
  knowledge: Knowledge;
  xpLog: XpLog;
  modes: readonly GameMode[];
  withEntryProperties: EntryEvents['withEntryProperties'];
}): ReturnType<typeof createQuickQuestion> {
  return createQuickQuestion({
    edition,
    comparison,
    entries,
    knowledge,
    xp: xpLog,
    userState,
    random,
    modes,
    answered: ({ entry, source }, right) =>
      withEntryProperties(entry.id, (properties) =>
        analytics.track('quickQuestionAnswered', {
          ...properties,
          right,
          mode: quickQuestionSourceId(source),
        }),
      ),
  });
}

/** The Feed and what it reads as it opens: the notification plan, the questionnaire, the Mood and the archive. */
export interface FeedParts {
  readonly notifications: Notifications;
  /** The questionnaire past the onboarding and its later questions as Feed Notices. */
  readonly later: ReturnType<typeof openQuestionnaire>;
  readonly mood: MoodCheckIns & ReadsAgain;
  readonly wordOfTheDayArchive: WordOfTheDayArchive & ReadsAgain;
  readonly feed: Feed;
}

/**
 * Opens the notification plan, the questionnaire, the daily Mood check-in,
 * the Word of the Day archive and then the Feed over them, in this order,
 * which is the order they follow a day turned to and a change of eligibility.
 */
export async function openFeedParts({
  session,
  neverHeld,
  content,
  entries,
  hiddenEntries,
  mix,
  rarityRange,
  cycle,
  wordOfTheDay,
  day,
  history,
  recorder,
  xpLog,
  activeDays,
  knowledge,
  ownWords,
  entryEvents: { withEntryProperties },
  scheduling,
  feedNotices,
  backend,
  signedIn,
  weeklyRecap,
  favoriteIds,
  modes,
}: {
  session: CompositionSession;
  /** The user state whose refused writes always reject. */
  neverHeld: UserState;
  content: ContentReadPort;
  entries: Entries;
  hiddenEntries: HiddenEntries;
  mix: Mix;
  rarityRange: RarityRangeSetting;
  cycle: Cycle;
  wordOfTheDay: WordOfTheDay;
  day: Pick<DayChange, 'takeMorningWord'>;
  history: History;
  recorder: HistoryRecorder;
  xpLog: XpLog;
  activeDays: ActiveDays;
  knowledge: Knowledge;
  ownWords: OwnWords;
  entryEvents: EntryEvents;
  scheduling: NotificationScheduling | undefined;
  feedNotices: FeedNotices;
  backend: Pick<Backend, 'collectionLinks' | 'counters'> | undefined;
  signedIn: (() => boolean) | undefined;
  /** The Weekly Recap, read only when asked: it opens after the Feed. */
  weeklyRecap: () => WeeklyRecap;
  /** The Entries in Favorites, newest first, read only when asked: Favorites open after the Feed. */
  favoriteIds: () => readonly string[];
  modes: readonly GameMode[];
}): Promise<FeedParts> {
  const {
    edition,
    userState,
    alwaysHeld,
    clock,
    random,
    comparison,
    analytics,
    subjects: {
      eligibility,
      seen,
      dayStarted,
      dayTurned,
      dayTurnFailed,
      opened,
      returned,
      planned,
    },
  } = session;
  // On a day turned to, the plan is made again before the Feed opens the day
  // and the Game plans its offers; on a change of eligibility, before the Feed
  // follows the Cycle, so the order the three open in is the order they follow in.
  const notifications = await openNotifications({
    edition,
    // A plan is handed to the device only once its Words are kept as Reserved.
    userState: neverHeld,
    cycle,
    entries,
    ownWords,
    clock,
    random,
    wordOfTheDay,
    takeMorningWord: () => day.takeMorningWord(),
    scheduling,
    eligibility,
    seen,
    dayStarted,
    dayTurned,
    dayTurnFailed,
    returned,
    planned,
    xpLog,
    activeDays,
    history,
    analytics,
    lists: { favorites: favoriteIds, learning: () => knowledge.state.learning },
  });
  const later = openQuestionnaire({
    edition,
    userState,
    alwaysHeld,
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
    { content, edition, comparison, userState, clock, dayTurned },
  );
  const feed = await openFeed({
    entries,
    userState: alwaysHeld,
    clock,
    cycle,
    knowledge,
    ownWords,
    wordOfTheDay,
    history: recorder,
    seenBefore: (entryId) =>
      hiddenEntries.has(entryId) || history.list.some((entry) => entry.entryId === entryId),
    xpLog,
    archive: archiveRecorder,
    notices: compositionFeedNotices({
      session,
      entries,
      hiddenEntries,
      history,
      xpLog,
      activeDays,
      weeklyRecap,
      signedIn,
      feedNotices,
      backend,
      laterNotices: later.notices,
      scheduling,
      notifications,
    }),
    mix,
    mood,
    eligibility,
    seen,
    dayTurned,
    opened,
    quickQuestion: compositionQuickQuestion({
      session,
      entries,
      knowledge,
      xpLog,
      modes,
      withEntryProperties,
    }),
  });
  return { notifications, later, mood, wordOfTheDayArchive, feed };
}
