import type { ReadsAgain } from './read-again';
import type { CompositionSession } from './composition-parts';
import type { Entries } from './entries/entries';
import type { EntryRows } from './entries/entry-row';
import { openCycle, type Cycle } from './feed/cycle';
import { createDayChange, type DayChange } from './feed/day-change';
import { openWordOfTheDay, type WordOfTheDay } from './feed/word-of-the-day';
import { openActiveDays, type ActiveDays } from './progress/active-days';
import { openXpLog, type XpLog } from './progress/xp-log';
import { openHistory, type History, type HistoryRecorder } from './saved/history';
import { openReaderName, type ReaderName } from './settings/reader-name';

/** The reader's days: the Cycle, the Word of the Day, History, the XP log, the Active Days and the day change. */
export interface DayParts {
  readonly cycle: Cycle & ReadsAgain;
  readonly wordOfTheDay: WordOfTheDay;
  readonly history: History & ReadsAgain;
  /** What the Feed records History through. */
  readonly recorder: HistoryRecorder;
  readonly xpLog: XpLog & ReadsAgain;
  readonly readerName: ReaderName & ReadsAgain;
  readonly activeDays: ActiveDays & ReadsAgain;
  readonly day: DayChange;
}

/**
 * Opens the Cycle over the eligible Entries, first to follow them, then the
 * Word of the Day, History, the XP log, the reader name and the Active Days,
 * and makes the day change over them.
 */
export async function openDayParts({
  session: {
    edition,
    userState,
    alwaysHeld,
    clock,
    random,
    analytics,
    subjects: { eligibility, dayStarted, opened, dayTurned, dayTurnFailed, returned },
    reportError,
  },
  starterWords,
  entries,
  rows,
}: {
  session: CompositionSession;
  starterWords: readonly string[];
  entries: Entries;
  rows: EntryRows;
}): Promise<DayParts> {
  const cycle = await openCycle({ entries, userState, random, starterWords });
  // The Cycle reads the eligible Entries first; the Feed, the plan and the Game follow it.
  eligibility.subscribe(() => cycle.readEligibleAgain());
  const wordOfTheDay = await openWordOfTheDay({
    cycle,
    entries,
    userState: alwaysHeld,
    clock,
  });
  // After the Cycle, before the Feed: a Word of the Day it keeps keeps its card.
  eligibility.subscribe(() => wordOfTheDay.followEligibility());
  const { history, recorder } = await openHistory({ rows, userState, alwaysHeld, clock });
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
    reportError,
  });
  const readerName = await openReaderName({ userState });
  const activeDays = await openActiveDays({
    edition,
    userState: alwaysHeld,
    clock,
    xpLog,
    analytics,
  });
  const day = createDayChange({
    clock,
    wordOfTheDay,
    activeDays,
    dayStarted,
    opened,
    dayTurned,
    dayTurnFailed,
    returned,
  });
  return { cycle, wordOfTheDay, history, recorder, xpLog, readerName, activeDays, day };
}
