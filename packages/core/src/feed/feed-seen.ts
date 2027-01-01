import type { LocalDate } from '../local-date';
import type { Clock } from '../ports';
import type { XpLog } from '../progress/xp-log';
import type { HistoryRecorder, Seen } from '../saved/history';
import type { WordOfTheDayArchiveRecorder } from '../saved/word-of-the-day-archive';
import type { Subject } from '../subject';
import { writeStaged, type StagedPiece } from '../user-state/staged-write';
import type { UserState } from '../user-state/user-state';
import type { Cycle } from './cycle';
import type { InTurn } from './feed-parts';
import type { WordOfTheDay } from './word-of-the-day';

/** How long a card must stay on screen before its Entry counts as Seen. */
export const SEEN_DWELL_MS = 500;

/** An Entry becoming Seen: on the Word of the Day's card of the day, if it was one. */
export type Seeing = Omit<Seen, 'wordOfTheDay'> & { readonly wordOfTheDay: LocalDate | undefined };

/**
 * The Feed's own Seen: the one way an Entry becomes Seen, from a dwell on a
 * Feed card, from an Entry opened outside the Feed or from a dwell in a
 * Category's Feed, each published to `seen` once it is kept.
 */
export interface FeedSeen {
  /**
   * Writes the `pieces` in one write with the Entry's Seen mark, History
   * entry and XP, if given and it isn't Seen yet, and the archive's day
   * for the Word of the Day's card. Returns the Entry that became Seen, if
   * one did.
   */
  keep(
    seen: Seeing | undefined,
    pieces: readonly (StagedPiece | undefined)[],
  ): Promise<string | undefined>;
  /**
   * Makes a change in turn with the others, then publishes the Entry it made
   * Seen, if any, out of turn, so following it never holds back the cards.
   */
  inTurnTelling(change: () => Promise<string | undefined>): Promise<void>;
  /**
   * Keeps an Entry opened from outside the app as `markOpened` does, in turn,
   * and resolves then: the Entry it made Seen is published without waiting, so
   * the notification plan never holds its card back. A follower that fails
   * leaves the Entry open.
   */
  keepOpened(entryId: string, activeDay: StagedPiece): Promise<void>;
  /**
   * Makes an Entry opened outside the Feed Seen, with the `activeDay` changes
   * in the same write: on the Word of the Day's card only if it is the Word
   * of the Day chosen, and only the changes for an Entry the Cycle doesn't
   * cover. Returns the Entry that became Seen, if one did.
   */
  markOpened(entryId: string, activeDay?: StagedPiece): Promise<string | undefined>;
  /** `Feed.showInCategoryFeed`. */
  showInCategoryFeed: (entryId: string | undefined) => Promise<void>;
}

export function createFeedSeen({
  userState,
  clock,
  cycle,
  wordOfTheDay,
  history,
  seenBefore,
  xpLog,
  archive,
  seen,
  inTurn,
}: {
  userState: UserState;
  clock: Clock;
  cycle: Cycle;
  wordOfTheDay: Pick<WordOfTheDay, 'chosen'>;
  history: HistoryRecorder;
  seenBefore: (entryId: string) => boolean;
  xpLog: Pick<XpLog, 'seen'>;
  archive: WordOfTheDayArchiveRecorder;
  seen: Pick<Subject<string>, 'publish'>;
  inTurn: InTurn;
}): FeedSeen {
  async function keep(
    seeing: Seeing | undefined,
    pieces: readonly (StagedPiece | undefined)[],
  ): Promise<string | undefined> {
    const mark = seeing === undefined ? undefined : cycle.markSeen(seeing.entryId);
    // An Entry that becomes Seen joins History in the same write.
    const becomesSeen = seeing !== undefined && (mark?.changes.size ?? 0) > 0;
    const archived =
      becomesSeen && seeing.wordOfTheDay !== undefined
        ? archive.record(seeing.wordOfTheDay, seeing.entryId)
        : undefined;
    if (becomesSeen) {
      // History first, then the Seen mark, the XP of the Entry Seen, then the archive's day.
      const rest = [mark, await xpLog.seen(seeing), archived, ...pieces];
      await history.record({ ...seeing, wordOfTheDay: seeing.wordOfTheDay !== undefined }, rest);
    } else await writeStaged(userState, [mark, archived, ...pieces]);
    return becomesSeen ? seeing.entryId : undefined;
  }

  async function inTurnTelling(change: () => Promise<string | undefined>): Promise<void> {
    const seenId = await inTurn(change);
    if (seenId !== undefined) await seen.publish(seenId);
  }

  /** The Entry becoming Seen at `seenAt`, on the Word of the Day's card if it is the one chosen. */
  function seeing(entryId: string, seenAt: Date): Seeing {
    const chosen = wordOfTheDay.chosen();
    return { entryId, seenAt, wordOfTheDay: chosen?.wordId === entryId ? chosen.date : undefined };
  }

  function markOpened(entryId: string, activeDay?: StagedPiece): Promise<string | undefined> {
    const opened = seeing(entryId, clock.now());
    // Today's Word of the Day stays the day's out of the Cycle, so it can still become Seen.
    const kept = cycle.covers(entryId) || opened.wordOfTheDay !== undefined;
    return keep(kept ? opened : undefined, [activeDay]);
  }

  async function keepOpened(entryId: string, activeDay: StagedPiece): Promise<void> {
    const seenId = await inTurn(() => markOpened(entryId, activeDay));
    if (seenId !== undefined) seen.publish(seenId).catch(() => undefined);
  }

  /** The card of a Category's Feed on screen, and since when, or nothing while none is. */
  let categoryCard: { readonly entryId: string; readonly since: number } | undefined;

  async function showInCategoryFeed(entryId: string | undefined): Promise<void> {
    if (entryId !== undefined && categoryCard?.entryId === entryId) return;
    const now = clock.now();
    const left = categoryCard;
    categoryCard = entryId === undefined ? undefined : { entryId, since: now.getTime() };
    if (left === undefined || now.getTime() - left.since < SEEN_DWELL_MS) return;
    await inTurnTelling(() =>
      // Only an Entry never Seen before; markSeen passes over one Seen in this Cycle.
      seenBefore(left.entryId) ? Promise.resolve(undefined) : keep(seeing(left.entryId, now), []),
    );
  }

  return { keep, inTurnTelling, keepOpened, markOpened, showInCategoryFeed };
}
