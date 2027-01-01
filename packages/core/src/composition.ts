import { createAnalytics, createVisit } from './analytics/analytics';
import { createWeeklySnapshot } from './analytics/weekly-snapshot';
import { countingGameAnswers, countingShellUses } from './community-counters/counted-uses';
import { countersTurnOf, openCommunityCounters } from './community-counters/counter-deltas';
import { createEntryEvents, shellAnalytics } from './composition-analytics';
import { createChangedOutside } from './composition-changed-outside';
import { closable } from './composition-closable';
import { openCollectionLinks } from './composition-collection-links';
import { createAppOpenings, withLinkOpening } from './composition-opening';
import { openDashboardParts } from './composition-dashboard';
import { openDayParts } from './composition-day';
import type { CompositionDependencies } from './composition-dependencies';
import { createEntryCards } from './composition-entry-card';
import { openFeedParts } from './composition-feed';
import { coreGameModes } from './composition-game-modes';
import { openCompositionKnowledge } from './composition-knowledge';
import type { Composition } from './composition-interface';
import { openProgressParts } from './composition-progress';
import { openOwnWords } from './own-words/own-words';
import { createCompositionSubjects } from './composition-parts';
import { buildDataExport } from './data-export/data-export';
import { noFeedNotices } from './feed/feed-notices';
import { openDailyCrossword } from './game/daily-crossword';
import { openFlashcards } from './game/flashcards';
import { openGame } from './game/game';
import { createGameHubPick, openGameHub } from './game/game-hub';
import { seededRandomOf } from './game/seeded-random';
import { openDueQuiz } from './due-quiz/due-quiz';
import { createMemoryDueQuizPicks } from './due-quiz/held-picks';
import { openChosenMix } from './mix/chosen-mix';
import { createHiding } from './mix/hiding';
import { openEligibility, setBeforeFollowed } from './mix/open-eligibility';
import { createRarityTest } from './mix/rarity-test';
import { createVocabularySize } from './vocabulary-size/vocabulary-size';
import { openOnboarding } from './onboarding/onboarding';
import { openStoreReview } from './store-review/store-review';
import { openStreakBreak } from './progress/streak-break';
import { openStreakReturn } from './progress/streak-return';
import { moveToReplacingWords } from './replaced-words/replaced-words';
import { leaveUnhandled } from './report-error';
import { createRecentQueries } from './search/recent-queries';
import { createSearch, withNoResultEvent, withNotFoundQuery } from './search/search';
import { openProgressShareCards } from './share/progress-share-cards';
import { createReservedWords } from './feed/reserved-words';
import { createDailyWallpaper } from './share/daily-wallpaper';
import { createSpotlight } from './spotlight/spotlight';
import { createTextComparison } from './text/text-comparison';
import { holdRefusedWrites } from './user-state/held-writes';
import { createWidget } from './widget/widget';

export type { Composition } from './composition-interface';
export type { CompositionDependencies } from './composition-dependencies';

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
 * tests of other features, only on `resume`. A device that takes no write,
 * such as one with a full disk, holds no opening up: what the opening writes
 * is then reported and held in memory for the app run, and so is what the Feed
 * writes as the reader reads on. Close it with `close`
 * once another opens over the same user state.
 */
export async function openComposition({
  content,
  edition,
  clock,
  random,
  starterWords = [],
  reservedCollectionNames = [],
  gameModes = [],
  feedNotices = noFeedNotices,
  backend,
  analytics: analyticsSink,
  consent,
  visit = createVisit(),
  signedIn,
  reportError = leaveUnhandled,
  reportDueQuizError = reportError,
  writeWidgetSnapshot,
  written,
  homeScreenWidgets,
  dueQuizPicks = createMemoryDueQuizPicks(),
  gameHubPick = createGameHubPick(),
  ...ports
}: CompositionDependencies): Promise<Composition> {
  const opening = holdRefusedWrites({ userState: ports.userState, clock, reportError });
  const { userState, alwaysHeld, neverHeld, scheduling, schedule, stopped, close } = closable({
    ...ports,
    userState: opening.userState,
    alwaysHeld: opening.alwaysHeld,
    neverHeld: opening.neverHeld,
    ...(written === undefined ? {} : { written }),
  });
  /**
   * The turns long work runs in, such as what Search builds and the Game's
   * offers, so the app draws between its slices: a timer of 0 ms on the
   * device's schedule, unwrapped, since a pause the closing cancelled would
   * hold a query of a screen still drawn over this composition for good. Without a schedule, as in tools and tests, in one piece.
   */
  const { schedule: deviceSchedule } = ports;
  const turns =
    deviceSchedule === undefined
      ? undefined
      : {
          clock,
          pause: () =>
            new Promise<void>((resolve) => {
              deviceSchedule(resolve, 0);
            }),
        };
  /** Search, sending the backend each query that found nothing while there is one. */
  const searchSendingMisses = () => {
    const search = createSearch({
      content,
      edition,
      comparison,
      userState,
      ownWords,
      turns,
    });
    return backend === undefined
      ? search
      : withNotFoundQuery(search, { edition, backend, userState, consent });
  };
  /** The Edition's text comparison, built once and handed to every module that compares text. */
  const comparison = createTextComparison(edition);
  const subjects = createCompositionSubjects();
  const { eligibility, seen, dayTurned, returned } = subjects;
  // Before any module reads the user state: the records of a Retired Word move
  // to the Word that replaces it (ADR 0214). The composition opens after the
  // pack does, after each Patch and after each sync that wrote, so each runs it.
  await moveToReplacingWords({ content, userState });
  // The Entries read the reader's choices live; the Mix opens before the
  // Feed, whose turns follow its kind weights.
  const { entries, rows, mix, rarityRange, hiddenEntries, hold } = await openEligibility({
    content,
    edition,
    comparison,
    userState,
    clock,
    eligibility,
    reportError,
  });
  const analytics = createAnalytics({
    edition,
    userState,
    sink: analyticsSink,
    consent,
    signedIn,
  });
  const session = {
    edition,
    userState,
    alwaysHeld,
    clock,
    random,
    comparison,
    analytics,
    subjects,
    reportError,
  };
  const { cycle, wordOfTheDay, history, recorder, xpLog, readerName, activeDays, day } =
    await openDayParts({
      session,
      starterWords,
      entries,
      rows,
    });
  const communityCounters = openCommunityCounters({
    edition,
    userState,
    // The turn of the user state as it was handed over, which the counters' sending is opened over too.
    inTurn: countersTurnOf(ports.userState),
    consent,
  });
  const entryEvents = createEntryEvents({ entries, analytics });
  const openings = createAppOpenings({ analytics, visit, clock });
  const { entryEvent } = entryEvents;
  seen.subscribe((entryId) => entryEvent('seen', entryId));
  seen.subscribe((entryId) => communityCounters.countUse(entryId, 'seen').catch(() => undefined));
  const knowledge = await openCompositionKnowledge({
    session,
    rows,
    hiddenEntries,
    xpLog,
    communityCounters,
    entryEvents,
  });
  // Before the notification plan, the Feed and the Game, which show Own Words where the reader chose.
  const ownWords = await openOwnWords({
    edition,
    userState,
    clock,
    random,
    comparison: session.comparison,
    dayStarted: session.subjects.dayStarted,
    xp: xpLog,
    analytics,
    // Search is made after the Own Words it also finds; it answers only once the app is open.
    editionWord: async (text) => {
      const found = await search.wordOf(text);
      return found === undefined ? undefined : { entryId: found.id, lemma: found.lemma };
    },
  });
  const modes = [...coreGameModes, ...gameModes];
  let favoriteIds = (): readonly string[] => [];
  const { notifications, later, mood, wordOfTheDayArchive, feed } = await openFeedParts({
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
    entryEvents,
    scheduling,
    feedNotices,
    backend,
    signedIn,
    // The Weekly Recap opens below, once Favorites and Progress it reads are
    // open; the Feed asks for a day's Feed Notices only for a card after the
    // first, which none asks for before the composition opens.
    weeklyRecap: () => weeklyRecap,
    // Favorites open below; until then the notifications take no Favorites.
    favoriteIds: () => favoriteIds(),
    modes,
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
    knowledge: countingGameAnswers(knowledge, communityCounters),
    ownWords,
    xp: xpLog,
    level: () => xpLog.state.level?.level,
    userState,
    clock,
    random,
    ...(schedule === undefined ? {} : { schedule }),
    turns,
    modes,
    eligibility,
    dayTurned,
    returned,
    analytics,
  });
  const flashcards = openFlashcards({ edition, entries, history, knowledge, random });
  const gameHub = await openGameHub({
    edition,
    game,
    flashcards,
    userState,
    eligibility,
    pick: gameHubPick,
    reportError,
  });
  const { favorites, collections, badges, progress, weeklyRecap } = await openProgressParts({
    session,
    rows,
    history,
    game,
    knowledge,
    ownWords,
    xpLog,
    activeDays,
    communityCounters,
    entryEvent,
    reservedCollectionNames,
  });
  favoriteIds = () => favorites.list.map(({ entryId }) => entryId);
  const streakReturn = await openStreakReturn({ edition, userState, clock, xpLog, activeDays });
  const weeklySnapshot = createWeeklySnapshot({
    userState,
    clock,
    analytics,
    numbers: () => {
      const { streak, favorites: favoriteCount, known } = progress.state;
      return {
        streak,
        level: xpLog.state.level?.level ?? null,
        favorites: favoriteCount,
        collections: collections.list.length,
        known: Object.values(known).reduce((sum, count) => sum + count, 0),
      };
    },
  });
  await day.resume();
  // Once the day is turned to, so its hero is today's Word of the Day.
  const { correctionTypes, curatedCollections, dashboard } = await openDashboardParts({
    session,
    content,
    entries,
    cycle,
    wordOfTheDay,
    feed,
    mood,
    archive: wordOfTheDayArchive,
    collections,
    hiddenEntries,
    knowledge,
  });
  // Once the day is turned to, so the welcome shows today's Word of the Day.
  const rarityTest = createRarityTest({ edition, entries, rarityRange, random });
  const vocabularySize = createVocabularySize({
    edition,
    entries,
    rarityRange: setBeforeFollowed({ rarityRange, hold, pause: turns?.pause }),
    userState,
    clock,
    random,
    analytics,
  });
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
    reportError,
    homeScreenWidgets,
  });
  const { entryCard, openedFromOutside } = createEntryCards({
    entries,
    wordOfTheDay,
    knowledge,
    day,
  });
  const reservedWords = createReservedWords({ userState });
  const widget = createWidget({
    edition,
    comparison,
    entries,
    favorites,
    collections,
    history,
    ownWords,
    onboarding,
    progress,
    activeDays,
    userState,
    xpLog,
    clock,
    random,
    opened: openings.from('widget', openedFromOutside),
  });
  const search = withNoResultEvent(searchSendingMisses(), analytics);
  opening.opened();
  return {
    feed,
    dashboard,
    correctionTypes,
    curatedCollections,
    mood,
    favorites,
    collections,
    ...withLinkOpening(
      openings,
      openCollectionLinks({ backend, edition, rows, collections, schedule, random, stopped }),
    ),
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
      ownWords,
      entries,
      hiddenEntries,
      comparison,
      clock,
      seeded: seededRandomOf,
      analytics,
      picks: dueQuizPicks,
      reportError: reportDueQuizError,
      // Asks its Words in the turns Search builds in, so a long due list never holds a frame.
      turns,
    }),
    communityCounters,
    progress,
    xpLog,
    badges,
    streakBreak: openStreakBreak({ edition, userState, clock, xpLog, analytics }),
    streakReturn,
    readerName,
    weeklyRecap,
    progressShareCards: openProgressShareCards({ edition, clock, xpLog, badges, activeDays }),
    storeReview: openStoreReview({ edition, clock, userState, activeDays }),
    resume: () => day.resume(),
    notifications,
    game,
    flashcards,
    gameHub,
    onboarding,
    questionnaire: later.questionnaire,
    search,
    recentQueries: createRecentQueries({ comparison, userState }),
    rarityTest,
    vocabularySize,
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
    ownWords,
    ...createHiding({ rows, hiddenEntries, mix }),
    entryCard,
    openedFromNotification: openings.from('notification', openedFromOutside),
    // Opened from inside the app: nothing Seen.
    openedFromSearch: entryCard,
    entryRow: (entryId) => rows.row(entryId),
    categoryEntries: (of, categoryId) => entries.ofCategory(of, categoryId),
    widget,
    spotlight: createSpotlight({ edition, entries, favorites, collections, wordOfTheDayArchive }),
    dailyWallpaper: createDailyWallpaper({
      edition,
      clock,
      wordOfTheDay,
      morningWordOf: (date) => reservedWords.morningWordOf(date),
      planned: subjects.planned,
      entryCard,
    }),
    analytics: countingShellUses(
      shellAnalytics({
        analytics,
        entryEvents,
        edition,
        userState,
        visit,
        clock,
        openings,
        weeklySnapshot,
      }),
      communityCounters,
    ),
    changedOutside: createChangedOutside({
      content,
      userState,
      // Those that decide eligibility first: the Cycle, the Feed and the Game follow them.
      // The XP log before the Active Days, and both before the Progress that counts them.
      modules: [
        mix,
        rarityRange,
        hiddenEntries,
        cycle,
        favorites,
        collections,
        history,
        knowledge,
        ownWords,
        mood,
        xpLog,
        activeDays,
        progress,
        wordOfTheDayArchive,
        readerName,
        gameHub,
      ],
      game,
      onboarding,
      hold,
      widget,
      writeWidgetSnapshot,
      reportError,
    }),
    close,
  };
}
