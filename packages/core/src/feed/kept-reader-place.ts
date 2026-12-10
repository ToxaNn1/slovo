import type { Entries } from '../entries/entries';
import type { Knowledge } from '../knowledge/knowledge';
import { todayKey } from '../local-date';
import type { Clock } from '../ports';
import { staged, type StagedPiece } from '../user-state/staged-write';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';
import { buildFeedCard } from './build-entry-card';
import type { Cycle } from './cycle';
import { asReviewIfDue, type FeedCard } from './feed-card';
import type { FeedDay } from './word-of-the-day-card';
import type { FeedCards } from './feed-parts';
import type { FeedSession } from './feed-session';
import type { WordOfTheDay } from './word-of-the-day';

const { feedPosition } = userStateRecords;

/**
 * How many cards before the reader's the reader's place keeps, the nearest
 * ones: enough to go back a long way after a reopen, few enough to read back
 * quickly as the Feed opens.
 */
const KEPT_BEFORE = 100;

/**
 * The Reader's Place as the Feed keeps it on `date`: the Entry of the
 * reader's card, and of the cards before it and after it, so the Feed
 * reopens on it with the same cards around it. On a landing's card, the
 * card the reader stopped on before it, and the landing's card is left out.
 * Nothing on a card that is no Entry's.
 */
export function placeToKeep(session: FeedSession, date: string): StagedPiece | undefined {
  const { cards, visit } = session;
  const at = cards[session.position] === visit ? session.position + 1 : session.position;
  const entryId = cards[at]?.entryId;
  if (entryId === undefined) return undefined;
  const before = cards
    .slice(0, at)
    .filter((card) => card !== visit && card.entryId !== undefined)
    .slice(-KEPT_BEFORE);
  const earlier = before.filter((card) => !session.inCurrentCycle(card)).length;
  return staged(
    feedPosition.change({
      entryId,
      date,
      before: before.flatMap((card) => card.entryId ?? []),
      cycleFrom: earlier,
    }),
  );
}

/**
 * Opens on the card the reader was on, if it was today and the Cycle still
 * covers its Entry, with the cards that were before it, so the reader can
 * go back to them; their Entries the Cycle no longer covers are left out.
 * Today's Word of the Day keeps its own card among them, else comes first,
 * so the reader can go back to it. Without the reader's card, such as when
 * today's Word is Hidden since, the day isn't opened, so its Word of the
 * Day, chosen again, comes next. Returns the reader's position, or nothing
 * when it doesn't open on it.
 */
export async function restorePlace({
  entries,
  userState,
  clock,
  cycle,
  knowledge,
  wordOfTheDay,
  day,
  cards: { session, tell },
}: {
  entries: Entries;
  userState: UserState;
  clock: Clock;
  cycle: Cycle;
  knowledge: Pick<Knowledge, 'state'>;
  wordOfTheDay: Pick<WordOfTheDay, 'chosen'>;
  day: Pick<FeedDay, 'card' | 'opened'>;
  cards: FeedCards;
}): Promise<number | undefined> {
  const position = await userState.read(feedPosition);
  if (position?.date !== todayKey(clock)) return undefined;
  // Today's Word of the Day, as chosen, may stay the day's out of the Cycle.
  const todays = wordOfTheDay.chosen();
  const covers = (id: string) => cycle.covers(id) || id === todays?.wordId;
  if (!covers(position.entryId)) return undefined;
  const { before = [], cycleFrom = 0 } = position;
  /** The cards of the Entries the Cycle covers, today's Word of the Day's as its card. */
  const cardsOf = async (ids: readonly string[]) =>
    (
      await Promise.all(
        ids.filter(covers).map(async (id): Promise<FeedCard | undefined> => {
          if (todays?.wordId === id) return day.card(todays);
          const card = await buildFeedCard(entries, id);
          return card && asReviewIfDue(card, knowledge);
        }),
      )
    ).filter((card) => card !== undefined);
  const [earlier, current, [reader]] = await Promise.all([
    cardsOf(before.slice(0, cycleFrom)),
    cardsOf(before.slice(cycleFrom)),
    cardsOf([position.entryId]),
  ]);
  if (reader === undefined) return undefined;
  const isTodays = (card: FeedCard) => card.entryId === todays?.wordId;
  const opensTheDay =
    todays === undefined || [...earlier, ...current, reader].some(isTodays)
      ? undefined
      : await day.card(todays);
  if (opensTheDay !== undefined) session.add(opensTheDay);
  for (const card of earlier) session.add(card);
  // The cards after an earlier Cycle's are the current Cycle's.
  if (earlier.length > 0) session.startCycle();
  for (const card of [...current, reader]) session.add(card);
  if (todays !== undefined && session.cards.some(isTodays)) day.opened(todays);
  tell();
  return session.cards.length - 1;
}
