import type { Entries } from '../entries/entries';
import type { Knowledge } from '../knowledge/knowledge';
import { dateKeyOf, todayDate, todayKey, type LocalDate } from '../local-date';
import type { Clock } from '../ports';
import { buildEntryCard } from './build-entry-card';
import { asReviewIfDue, type FeedCard, type WordFeedCard } from './feed-card';
import type { FeedCards, InTurn } from './feed-parts';
import type { WordOfTheDay, WordOfTheDayChoice } from './word-of-the-day';

/**
 * Whether a Word's card is the card of today's Word of the Day, such as for
 * its Share Card. A Feed left open over midnight still holds the day before's.
 */
export function isTodaysWordOfTheDay(card: WordFeedCard, clock: Clock): boolean {
  return card.wordOfTheDay !== undefined && dateKeyOf(card.wordOfTheDay) === todayKey(clock);
}

/**
 * The Feed's local day: the day the composition turned to last, and the
 * Word of the Day the Feed opens it with. Another feature may choose a new
 * day's Word of the Day first, such as a notification that opens its
 * morning Word, so a chosen Word of the Day alone doesn't open the day.
 */
export interface FeedDay {
  /** `Feed.today`. */
  readonly today: LocalDate;
  /** The local day the composition last turned to, whose Feed Notices the Feed shows, if any. */
  readonly noticeDay: LocalDate | undefined;
  /** Whether the composition turned to a day the Feed hasn't opened yet. */
  readonly toOpen: boolean;
  /**
   * The Word of the Day whose card opened today's Feed, which comes no second
   * time that day, Seen or not, in this Cycle or a new one.
   */
  openedToday(): string | undefined;
  /** Keeps the local day `YYYY-MM-DD` of a `show` report. */
  report(date: string): void;
  /**
   * Whether a card got ready now is stale: the Feed hasn't opened the day it
   * was last told of yet, and has had a report on that day.
   */
  readyCardStale(): boolean;
  /** Whether the card is the card of today's Word of the Day. */
  isTodays(card: FeedCard | undefined): boolean;
  /** The card of a day's Word of the Day. */
  card(choice: WordOfTheDayChoice): Promise<WordFeedCard | undefined>;
  /**
   * Today's Word of the Day, chosen first past the cards shown in this Cycle
   * but the `replaced` card; a choice that starts a new Cycle starts the
   * session's too, so the next card added is its first.
   */
  choose(replaced?: FeedCard): Promise<WordOfTheDayChoice | undefined>;
  /**
   * Adds the card of today's Word of the Day at the end, in place of the
   * `replaced` card if given, choosing it first if today has none yet: it
   * opens the day.
   */
  add(replaced?: FeedCard): Promise<FeedCard | undefined>;
  /** Keeps that the Word of the Day's card, among the cards the Feed reopened on, opened its day. */
  opened(choice: WordOfTheDayChoice): void;
  /**
   * Turns to the local day the composition turned to, telling the
   * subscribers when it is another day, then, in turn with the cards, so a
   * card added after it opens the day, makes it the day to open unless its
   * Word of the Day opened it already.
   */
  turn(day: LocalDate): Promise<void>;
}

export function createFeedDay({
  entries,
  clock,
  knowledge,
  wordOfTheDay,
  cards: { session, tell },
  inTurn,
}: {
  entries: Entries;
  clock: Clock;
  knowledge: Pick<Knowledge, 'state'>;
  wordOfTheDay: Pick<WordOfTheDay, 'today'>;
  cards: FeedCards;
  inTurn: InTurn;
}): FeedDay {
  /** The Word of the Day the Feed last opened its day with, and that day. */
  let opening: WordOfTheDayChoice | undefined;
  /** The local day `YYYY-MM-DD` the composition turned to that the Feed hasn't opened yet, if any. */
  let dayToOpen: string | undefined;
  let noticeDay: LocalDate | undefined;
  let turnedTo = todayDate(clock);
  /** The local day `YYYY-MM-DD` of the last `show` report. */
  let reportedOn: string | undefined;

  async function card(choice: WordOfTheDayChoice): Promise<WordFeedCard | undefined> {
    const entry = await entries.get(choice.wordId);
    return entry?.kind === 'word'
      ? asReviewIfDue(await buildEntryCard(entries, entry, choice.date), knowledge)
      : undefined;
  }

  async function choose(replaced?: FeedCard): Promise<WordOfTheDayChoice | undefined> {
    const today = await wordOfTheDay.today({ avoid: session.shownIds(replaced) });
    if (today?.startedCycle === true) session.startCycle();
    return today;
  }

  return {
    get today() {
      return turnedTo;
    },
    get noticeDay() {
      return noticeDay;
    },
    get toOpen() {
      return dayToOpen !== undefined;
    },
    openedToday: () =>
      opening !== undefined && dateKeyOf(opening.date) === todayKey(clock)
        ? opening.wordId
        : undefined,
    report(date) {
      reportedOn = date;
    },
    readyCardStale: () => dayToOpen !== undefined && reportedOn === dayToOpen,
    isTodays: (each) => each?.kind === 'word' && isTodaysWordOfTheDay(each, clock),
    card,
    choose,
    async add(replaced) {
      const today = await choose(replaced);
      if (today === undefined) return undefined;
      const added = await card(today);
      if (added === undefined) return undefined;
      opening = today;
      dayToOpen = undefined;
      session.add(added, replaced);
      tell();
      return added;
    },
    opened(choice) {
      opening = choice;
    },
    async turn(day) {
      if (dateKeyOf(day) !== dateKeyOf(turnedTo)) {
        turnedTo = day;
        tell();
      }
      await inTurn(() => {
        const key = dateKeyOf(day);
        noticeDay = day;
        dayToOpen = opening !== undefined && dateKeyOf(opening.date) === key ? undefined : key;
        return Promise.resolve();
      });
    },
  };
}
