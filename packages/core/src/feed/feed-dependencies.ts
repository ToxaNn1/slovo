import type { Entries } from '../entries/entries';
import type { Mix } from '../entries/mix';
import type { QuickQuestion } from '../game/quick-question';
import type { Knowledge } from '../knowledge/knowledge';
import type { LocalDate } from '../local-date';
import type { MoodCheckIns } from '../mood/mood';
import type { Clock } from '../ports';
import type { XpLog } from '../progress/xp-log';
import type { HistoryRecorder } from '../saved/history';
import type { WordOfTheDayArchiveRecorder } from '../saved/word-of-the-day-archive';
import type { Subject } from '../subject';
import type { UserState } from '../user-state/user-state';
import type { OwnWords } from '../own-words/own-words';
import type { Cycle } from './cycle';
import type { OpenedEntry } from './day-change';
import type { FeedNoticeQueue } from './feed-notices';
import type { WordOfTheDay } from './word-of-the-day';

/**
 * What `openFeed` opens the Feed over: the Entries, the Cycle and the Word
 * of the Day the Core composition opened and shares with every other
 * feature, the records it writes to, and the subjects it follows.
 */
export interface FeedDependencies {
  entries: Entries;
  userState: UserState;
  clock: Clock;
  cycle: Cycle;
  knowledge: Pick<Knowledge, 'state' | 'set'>;
  /** The reader's Own Words, a card of which comes now and then while they have them shown here. */
  ownWords: Pick<OwnWords, 'shownIn' | 'subscribe'>;
  wordOfTheDay: WordOfTheDay;
  history: HistoryRecorder;
  /** Whether the Entry is in History (Seen in this or an earlier Cycle) or Hidden: a Category's Feed then makes it Seen no more. */
  seenBefore: (entryId: string) => boolean;
  /** The XP log, whose XP of an Entry becoming Seen is kept in the write that makes it Seen. */
  xpLog: Pick<XpLog, 'seen'>;
  archive: WordOfTheDayArchiveRecorder;
  notices: FeedNoticeQueue;
  /** The Mix, whose kind weights and Quick Question frequency in effect the next card follows, read for each card. */
  mix: Pick<Mix, 'kindWeightsInEffect' | 'quickQuestionEveryInEffect'>;
  /** The Mood check-in, whose Feed parameters for today the next card follows, read for each card. */
  mood: Pick<MoodCheckIns, 'feedParameters'>;
  eligibility: Pick<Subject<void>, 'subscribe'>;
  seen: Pick<Subject<string>, 'publish'>;
  dayTurned: Pick<Subject<LocalDate>, 'subscribe'>;
  opened: Pick<Subject<OpenedEntry>, 'subscribe'>;
  /**
   * The Quick Question: one card in the Mix's frequency in effect that is no
   * Feed Notice, nothing while it is off.
   */
  quickQuestion?: Pick<QuickQuestion, 'build' | 'answer'>;
}
