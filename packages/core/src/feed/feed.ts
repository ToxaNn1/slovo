import type { Rarity, Word } from '@slovo/contracts';

import { buildCorrectionCard } from '../entries/correction-card';
import { buildIdiomCard } from '../entries/idiom-card';
import { buildSynonymRowCard } from '../entries/synonym-row-card';
import { buildTipCard } from '../entries/tip-card';
import type { Cycle } from './cycle';
import type { Entries, EntryIds, ShownEntry } from '../entries/entries';
import { nextEntryId, takesTurns } from './card-order';
import {
  asReviewIfDue,
  type AnyEntryCard,
  type EntryFeedCard,
  type FeedCard,
  type WordFeedCard,
} from './feed-card';
import { noticesOf, type FeedNoticeQueue, type YesterdayContent } from './feed-notices';
import { createFeedSession } from './feed-session';
import type { HistoryRecorder, Seen } from '../saved/history';
import type { WordOfTheDayArchiveRecorder } from '../saved/word-of-the-day-archive';
import { createInTurn, createSubscribers } from '../in-turn';
import type { Knowledge } from '../knowledge/knowledge';
import type { KnowledgeMark } from '../knowledge/knowledge-record';
import type { Subject } from '../subject';
import type { OpenedEntry } from './day-change';
import { dateKeyOf, todayDate, todayKey, type LocalDate } from '../local-date';
import type { Clock } from '../ports';
import type { Mix } from '../entries/mix';
import type { MoodCheckIns, MoodFeedParameters } from '../mood/mood';
import type { XpLog } from '../progress/xp-log';
import { staged, writeStaged, type StagedPiece } from '../user-state/staged-write';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';
import { buildWordCard, type WordCardModel } from '../entries/word-card';
import type { WordOfTheDay, WordOfTheDayChoice } from './word-of-the-day';
import type { QuickQuestion } from '../game/quick-question';

/** How long a card must stay on screen before its Entry counts as Seen. */
export const SEEN_DWELL_MS = 500;

/**
 * The Feed of one app session. Its cards are the ones shown so far, oldest
 * first; a card's position is its index there, so going back walks them. A
 * card whose Entry stops being eligible leaves them at once, and goes back to
 * its place when its Entry is eligible again.
 */
export interface Feed {
  /**
   * The cards shown so far. A change never edits this array: it makes a new
   * one and tells the subscribers.
   */
  readonly cards: readonly FeedCard[];
  /**
   * The position of the card the Feed opens on: the card the reader was on
   * when they come back the same local day, with the cards before it and
   * after it as they were (today's Word of the Day first when it was not
   * among them), and otherwise today's Word of the Day.
   */
  readonly startPosition: number;
  /**
   * The reader's position, as the Feed keeps it: the card on screen, or,
   * while none is, the card the reader left, and `startPosition` until the
   * first card is on screen. It moves with the cards when a change of
   * eligibility drops or puts back cards, on screen or not: the reader's card
   * keeps its place, the next card takes it when the reader's card is
   * dropped, and a card put back takes it back if it left it and the reader
   * hasn't moved to another card since. A shell turns to it after the cards
   * change. When no card after the dropped one stays, the next card comes in
   * the same change and takes the place; only when the Feed has no next card
   * is it one past the last card.
   */
  readonly position: number;
  /**
   * The local day the composition turned to last, the day the Feed's header
   * says: it follows the day change, never the clock alone, so it turns at
   * the report of the next local day, with the app open over midnight or on
   * its return. Before the composition first turns to a day, today
   * by the clock. The subscribers are told when it turns.
   */
  readonly today: LocalDate;
  /** Calls `listener` after each change of the cards or of `today`. Returns the call that stops it. */
  subscribe(listener: () => void): () => void;
  /**
   * Tells the Feed which card is on screen now, or that none is (the screen
   * is out of focus or the app in the background); the Feed keeps the
   * reader's place on the card that left. The card that leaves the
   * screen makes its Entry Seen if it stayed there for at least
   * `SEEN_DWELL_MS` and belongs to the current Cycle. While a card is on
   * screen, the Feed keeps the card after it ready, so the next swipe never
   * waits; on a local day the composition turned to and the Feed hasn't
   * opened yet, the first report gets today's Word of the Day ready next, in
   * place of a card got ready the day before that the reader hasn't reached.
   * Reporting the card already on screen again keeps its dwell time and only
   * gets the next card ready if that failed before. Resolves once the report
   * is kept and the next card is ready.
   */
  show(position: number | undefined): Promise<void>;
  /**
   * Adds the next card to the session and returns it, or nothing when the
   * Language Pack has no live Entry. After the last unseen Entry of the Cycle
   * comes the end-of-Cycle card. From the second card on, each Feed Notice of
   * the day the composition turned to not closed takes the next card, in the
   * order of `FEED_NOTICES`.
   */
  next(): Promise<FeedCard | undefined>;
  /**
   * Opens a Correction the Word card at `position` links («often said»): its
   * card goes right after the Word's, and the Feed goes on after it. Returns
   * the position of the Correction's card, or nothing when the Word card
   * doesn't link that Correction or the Cycle doesn't cover it (Hidden, of a
   * Category out of the Mix): a Hidden Entry is never reached through a link.
   */
  openLinkedCorrection(position: number, correctionId: string): Promise<number | undefined>;
  /**
   * Keeps the option the reader picked on the Quick Question at `position`
   * and resolves whether it is right; its card then carries the answer, judged.
   * Nothing when no Quick Question not answered yet is there.
   */
  answerQuickQuestion(position: number, option: number): Promise<boolean | undefined>;
  /**
   * Answers the Yesterday quiz at `position`, alone or under the Weekly
   * Recap, with the meaning `option`: the right one sets Known, as «Знаю»
   * does, any other Unknown, as «Не знаю» does, which starts a Review. Yesterday is closed for the day with it, so it comes no more that
   * day. Resolves the mark set; its card then carries the option. Nothing
   * when no Yesterday quiz not answered yet is there.
   */
  answerYesterday(position: number, option: number): Promise<KnowledgeMark | undefined>;
  /**
   * «Готово»: folds the Weekly Recap at `position` away for its week, and
   * its card then says so. With no Yesterday under it, its page has nothing
   * left to show, so it leaves the Feed, as a dropped card does, until
   * «Повернути». Resolves whether it did: not when no Weekly Recap not
   * folded is there.
   */
  foldWeeklyRecap(position: number): Promise<boolean>;
  /**
   * «Повернути»: brings back the Weekly Recap folded this session, to its
   * place. Resolves whether it did: not when no folded Weekly Recap is there.
   */
  restoreWeeklyRecap(): Promise<boolean>;
  /**
   * Makes today's Word of the Day Seen through the Feed's own Seen, as a
   * dwell on its card would: History, the archive and the Seen subscribers.
   * Nothing when today has none chosen or it is Seen already.
   */
  seeWordOfTheDay(): Promise<void>;
  /**
   * Lands the reader on today's Word of the Day, such as for «До картки →»
   * or the «Слово дня» App Intent, and resolves the position of its card.
   * When the reader is on its card, on the card right after it or before it,
   * that is its own card. Further on, the Feed puts a second card of it right
   * before the reader's card for the landing, so the next swipe goes on from
   * the card the reader stopped on; once the reader is on another card, that
   * card leaves the Feed, as a dropped card does. The reader's place goes to
   * the card landed on: through `show` while a card is on screen, at once
   * while none is. Nothing while the Feed has no card of today's Word of the
   * Day yet, such as before it opens a new local day.
   */
  landOnWordOfTheDay(): Promise<number | undefined>;
  /**
   * Tells the Feed which card of a Category's Feed is on screen now, or that
   * none is (the reader left it, or it is out of sight). The card that leaves
   * the screen makes its Entry Seen through the Feed's own Seen, as a dwell
   * on a Feed card would (History, XP, the Daily Goal, the Seen
   * subscribers), if it stayed there for at least `SEEN_DWELL_MS` and the
   * Entry was never Seen before: not Seen in the current Cycle, not in
   * History, which holds the Entries of earlier Cycles, and not Hidden. An
   * Entry Seen before makes nothing Seen and writes nothing. It never moves
   * the reader's place in the Feed.
   */
  showInCategoryFeed(entryId: string | undefined): Promise<void>;
  /**
   * Today's Word of the Day, chosen in the Feed's turn as its card would be
   * when today has none yet: past the cards the Feed showed in this Cycle,
   * starting the Feed's new Cycle when the choice starts one. The Dashboard's
   * hero reads it, so the Feed stays the one that chooses.
   */
  wordOfTheDay(): Promise<WordOfTheDayChoice | undefined>;
}

/**
 * Whether a Word's card is the card of today's Word of the Day, such as for
 * its Share Card. A Feed left open over midnight still holds the day before's.
 */
export function isTodaysWordOfTheDay(card: WordFeedCard, clock: Clock): boolean {
  return card.wordOfTheDay !== undefined && dateKeyOf(card.wordOfTheDay) === todayKey(clock);
}

/**
 * The card of an Entry, built from the Language Pack's Entries. The card of a
 * Word on the day it is the Word of the Day carries that day.
 */
export async function buildEntryCard(
  entries: Entries,
  entry: Word,
  wordOfTheDay?: LocalDate,
): Promise<WordFeedCard>;
export async function buildEntryCard(entries: Entries, entry: ShownEntry): Promise<EntryFeedCard>;
export async function buildEntryCard(
  entries: Entries,
  entry: ShownEntry,
  wordOfTheDay?: LocalDate,
): Promise<EntryFeedCard> {
  const entryId = entry.id;
  if (entry.kind === 'correction') {
    const model = await buildCorrectionCard({ correction: entry, entries });
    return { kind: 'correction', entryId, model };
  }
  if (entry.kind === 'idiom') return { kind: 'idiom', entryId, model: buildIdiomCard(entry) };
  const model = await buildWordCard({ word: entry, entries });
  return wordOfTheDay === undefined
    ? { kind: 'word', entryId, model }
    : { kind: 'word', entryId, model, wordOfTheDay };
}

/**
 * The card of an Entry of any kind, built from the Language Pack's Entries,
 * or nothing when the Language Pack doesn't have it.
 */
export async function buildFeedCard(
  entries: Entries,
  id: string,
): Promise<AnyEntryCard | undefined> {
  const entry = await entries.get(id);
  if (entry !== undefined) return buildEntryCard(entries, entry);
  const rowOrTip = await entries.getSynonymRowOrTip(id);
  if (rowOrTip?.kind === 'synonymRow') {
    const model = await buildSynonymRowCard({ synonymRow: rowOrTip, entries });
    return { kind: 'synonymRow', entryId: id, model };
  }
  return rowOrTip && { kind: 'tip', entryId: id, model: buildTipCard({ tip: rowOrTip }) };
}

const { feedPosition } = userStateRecords;

/**
 * How many cards before the reader's the reader's place keeps, the nearest
 * ones: enough to go back a long way after a reopen, few enough to read back
 * quickly as the Feed opens.
 */
const KEPT_BEFORE = 100;

/**
 * The Entries due for Review that the Cycle covers, so neither Hidden nor out
 * of the Mix, in its order, but those `waits` holds back.
 */
function eligibleDue(
  cycle: Cycle,
  knowledge: Pick<Knowledge, 'state'>,
  waits: (entryId: string) => boolean,
): EntryIds {
  const due = new Set(knowledge.state.due);
  const { words, corrections, idioms, synonymRows, tips } = cycle.order();
  const isDue = (id: string) => due.has(id) && !waits(id);
  return {
    words: words.filter(isDue),
    corrections: corrections.filter(isDue),
    idioms: idioms.filter(isDue),
    synonymRows: synonymRows.filter(isDue),
    tips: tips.filter(isDue),
  };
}

/**
 * Opens the Feed for a new app session, over the Entries, the Cycle and the
 * Word of the Day the Core composition opened and shares with every other
 * feature. It opens on the card the reader was on when they come back the
 * same local day, and otherwise on the Word of the Day.
 *
 * The Feed follows `dayTurned`, the local day the composition turns to. A day
 * the Feed hasn't opened with its Word of the Day yet
 * opens with it at the first `show` report on that day, or at once when one
 * came before the composition turned to it: the Word of the Day comes next,
 * in place of a card got ready the day before that the reader hasn't
 * reached. A Feed left open over midnight so keeps the card got ready the day
 * before, and the Word of the Day comes after the next swipe.
 *
 * After the Cycle's last unseen Entry comes the end-of-Cycle card, and the
 * card after that starts a new Cycle: nothing Seen, a new shuffle from a new
 * seed. When the reader swipes past that Entry before it is Seen, its card
 * comes again in place of the end-of-Cycle card. A new local day that finds every Word Seen starts the new Cycle
 * itself, with its Word of the Day and no end-of-Cycle card, because the
 * Word of the Day always opens the day.
 *
 * The Cycle covers the eligible Entries; the card order (`nextEntryId` in
 * `card-order.ts`) gives each card's Entry: each kind's turn, spaced by its
 * Mix kind weight, and the Review slots are set out there. Every kind is shuffled and Seen like Words, and the Cycle ends only
 * once every eligible Entry is Seen. The Word of the Day is always a Word,
 * and once its card opened the day it takes no other card that day, in this
 * Cycle or a new one.
 *
 * While Words are due for Review, every 3rd card of the session
 * that is no other kind's turn shows one, Seen in this Cycle or not, until
 * the reader answers it; one whose card the reader read in this
 * session today was passed without a mark and waits for the next day (ADR 0194). While Entries of another kind are due,
 * the kind's turn shows one before a new Entry of the kind, in the same way. A
 * due Entry the Cycle doesn't cover (Hidden, out of the Mix, above the
 * Rarity Range) waits until it does. Its card is Seen and joins History as
 * any card does. Every card whose Entry is due as the Feed adds it, in a
 * Review slot or not, is a Review, labelled «Повторення» (`review`).
 *
 * The Feed follows `eligibility`, published once the Cycle has read the
 * eligible Entries again: the Feed drops every card whose Entry the Cycle no
 * longer covers and puts back the dropped ones it covers again, see
 * `Feed.position` for the reader's place. A card that leaves the screen this
 * way is Seen by the dwell rule, like any card that leaves it. The Word cards
 * are built again too, so their links to Corrections and Synonym Rows follow
 * the Hidden Entries and the Mix: a Hidden Entry is never reached through a
 * link, and `openLinkedCorrection` opens no Entry the Cycle doesn't cover.
 *
 * The Feed follows `opened`, an Entry opened outside the
 * Feed, from a notification or the widget: it becomes Seen with its History
 * entry and the Active Day changes published with it in one write, in turn with the cards, so a
 * new Cycle never starts in between. It joins History as the Word of the
 * Day's card only if it is today's Word of the Day. An Entry the Cycle
 * doesn't cover (Hidden, Retired, out of the Mix) or one Seen already gets
 * only those changes written, so a Hidden Entry never re-enters History. The
 * Word of the Day's card becoming Seen keeps its day in the archive in the
 * same write.
 *
 * Once an Entry becomes Seen, by either way, the Feed publishes it to `seen`,
 * for the plan to follow it.
 *
 * Beside the Entry cards come the Feed Notices `notices` gives for the day
 * the composition turned to: from the second card on, each not closed takes
 * the next card, in the order of `FEED_NOTICES`. A Feed Notice counts in no turn and no Review slot, makes
 * nothing Seen and keeps no reader's place, and the Feed keeps the next card
 * after it ready too. Swiping past one to another card closes it for its
 * local day on this device.
 */
export async function openFeed({
  entries,
  userState,
  clock,
  cycle,
  knowledge,
  wordOfTheDay,
  history,
  seenBefore,
  xpLog,
  archive,
  notices,
  mix,
  mood,
  eligibility,
  seen,
  dayTurned,
  opened,
  quickQuestion,
}: {
  entries: Entries;
  userState: UserState;
  clock: Clock;
  cycle: Cycle;
  knowledge: Pick<Knowledge, 'state' | 'set'>;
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
}): Promise<Feed> {
  /** The cards of the session and the reader's place among them. */
  const session = createFeedSession();
  const subscribers = createSubscribers();
  /** Since when the reader's card is on screen, or nothing while no card is. */
  let onScreenSince: number | undefined;
  /**
   * The Word of the Day the Feed last opened its day with, and that day.
   * Another feature may choose a new day's Word of the Day first, such as a
   * notification that opens its morning Word, so a chosen Word of the Day
   * alone doesn't open the day.
   */
  let opening: WordOfTheDayChoice | undefined;
  /** The local day `YYYY-MM-DD` the composition turned to that the Feed hasn't opened yet, if any. */
  let dayToOpen: string | undefined;
  /** The local day the composition last turned to, whose Feed Notices the Feed shows. */
  let noticeDay: LocalDate | undefined;
  /** The local day the composition turned to last (`Feed.today`). */
  let turnedTo = todayDate(clock);
  /** The local day `YYYY-MM-DD` of the last `show` report. */
  let reportedOn: string | undefined;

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
  async function restore(): Promise<number | undefined> {
    const position = await userState.read(feedPosition);
    if (position?.date !== todayKey(clock)) return undefined;
    if (!cycle.covers(position.entryId)) return undefined;
    const today = wordOfTheDay.chosen();
    const todays = today !== undefined && cycle.covers(today.wordId) ? today : undefined;
    const { before = [], cycleFrom = 0 } = position;
    /** The cards of the Entries the Cycle covers, today's Word of the Day's as its card. */
    const cardsOf = async (ids: readonly string[]) =>
      (
        await Promise.all(
          ids
            .filter((id) => cycle.covers(id))
            .map(async (id): Promise<FeedCard | undefined> => {
              if (todays?.wordId === id) return wordOfTheDayCard(todays);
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
        : await wordOfTheDayCard(todays);
    if (opensTheDay !== undefined) session.add(opensTheDay);
    for (const card of earlier) session.add(card);
    // The cards after an earlier Cycle's are the current Cycle's.
    if (earlier.length > 0) session.startCycle();
    for (const card of [...current, reader]) session.add(card);
    if (todays !== undefined && session.cards.some(isTodays)) opening = todays;
    subscribers.tell();
    return session.cards.length - 1;
  }

  // One request at a time, so two requests never pick the same Entry.
  const inTurn = createInTurn();

  /**
   * Adds the next Feed Notice of the day the composition turned to, if one is not closed nor in the
   * session yet and the session has a card before it.
   */
  async function addNotice(): Promise<FeedCard | undefined> {
    const day = noticeDay;
    if (session.cards.length === 0 || day === undefined) return undefined;
    const date = dateKeyOf(day);
    const inSession = new Set(
      session.all.flatMap((card) =>
        card.kind === 'notice' && dateKeyOf(card.day) === date ? noticesOf(card) : [],
      ),
    );
    const content = await notices.nextFor(day, inSession);
    if (content === undefined) return undefined;
    const card: FeedCard = { ...content, kind: 'notice', day };
    session.add(card);
    subscribers.tell();
    return card;
  }

  async function addNextCard(): Promise<FeedCard | undefined> {
    const last = session.cards.findLast(takesTurns);
    // The last card shown is the current Cycle's end-of-Cycle card, not one of
    // an earlier Cycle whose next cards were all dropped.
    const atEnd = last?.kind === 'end-of-cycle' && session.inCurrentCycle(last);
    const { words, corrections, idioms, synonymRows, tips } = ordinary(cycle.unseen());
    const unseenLeft = [words, corrections, idioms, synonymRows, tips].some(
      ({ length }) => length > 0,
    );
    // The end-of-Cycle card came too early when the reader left the last unseen
    // Entry before it was Seen: the next card takes its place.
    const tooEarly = atEnd && unseenLeft ? last : undefined;
    // A new local day starts with its Word of the Day, also in a Feed left open over midnight.
    if (dayToOpen !== undefined) {
      const card = await addWordOfTheDay(tooEarly);
      if (card !== undefined) return card;
    }
    if (tooEarly === undefined) {
      const notice = await addNotice();
      if (notice !== undefined) return notice;
    }
    if (cycle.isEmpty()) return undefined;
    // The card after the end-of-Cycle card starts a new Cycle.
    if (atEnd && tooEarly === undefined) {
      await writeStaged(userState, [await cycle.start()]);
      session.startCycle();
    }
    const today = mood.feedParameters();
    for (;;) {
      // Read again: the card after the end-of-Cycle card started a new Cycle above.
      const unseenNow = ordinary(cycle.unseen());
      const id = nextEntryId({
        session: {
          cards: session.cards,
          all: session.all,
          cycleCards: session.cycleCards(),
          shownIds: session.shownIds(),
        },
        unseen: unseenNow,
        due: ordinary(eligibleDue(cycle, knowledge, readToday)),
        weights: today.kindWeights(mix.kindWeightsInEffect()),
        wordInBand: await inBandOf(unseenNow.words, today.inBand),
      });
      // A due Review goes before the Quick Question (ADR 0066), and the card
      // after the end-of-Cycle card, which starts the new Cycle, is an Entry's.
      const due = id !== undefined && knowledge.state.shown.get(id) === 'review';
      if (!due && !atEnd) {
        const asked = await addQuickQuestion();
        if (asked !== undefined) return asked;
      }
      let card: FeedCard = { kind: 'end-of-cycle' };
      if (id !== undefined) {
        const entryCard = await buildFeedCard(entries, id);
        // The Language Pack cannot read an Entry it lists: the session passes it over and picks again.
        if (entryCard === undefined) {
          unreadable.add(id);
          continue;
        }
        card = asReviewIfDue(entryCard, knowledge);
      }
      session.add(card, tooEarly);
      subscribers.tell();
      return card;
    }
  }

  /** The local day each Entry's card was last read on in this session: on screen long enough to be Seen. */
  const readOn = new Map<string, string>();
  /**
   * Whether the reader read the Entry's card today. A due Entry read today
   * was passed without a mark, so it waits for the next day (ADR 0194).
   */
  const readToday = (entryId: string) => readOn.get(entryId) === todayKey(clock);

  /**
   * The Entries an ordinary card may take: the readable ones, without the
   * Word of the Day whose card opened today's Feed, which comes no second
   * time that day, Seen or not, in this Cycle or a new one.
   */
  function ordinary(ids: EntryIds): EntryIds {
    const { words, ...rest } = readable(ids);
    const today =
      opening !== undefined && dateKeyOf(opening.date) === todayKey(clock)
        ? opening.wordId
        : undefined;
    return { ...rest, words: words.filter((id) => id !== today) };
  }

  /** The Entries the Language Pack listed as eligible but cannot read, passed over for the session. */
  const unreadable = new Set<string>();
  function readable(ids: EntryIds): EntryIds {
    const isReadable = (id: string) => !unreadable.has(id);
    return {
      words: ids.words.filter(isReadable),
      corrections: ids.corrections.filter(isReadable),
      idioms: ids.idioms.filter(isReadable),
      synonymRows: ids.synonymRows.filter(isReadable),
      tips: ids.tips.filter(isReadable),
    };
  }

  /** The rarity of each Word, read once per session: a Word's rarity never changes while the app runs. */
  const rarities = new Map<string, Rarity>();
  async function raritiesOf(ids: readonly string[]): Promise<ReadonlyMap<string, Rarity>> {
    const missing = ids.filter((id) => !rarities.has(id));
    if (missing.length > 0) {
      for (const [id, entry] of await entries.getMany(missing)) {
        if (entry.kind === 'word') rarities.set(id, entry.rarity);
      }
    }
    return rarities;
  }

  /**
   * Whether a Word of `words` is in the Mood's rarity band, or
   * nothing without a band.
   */
  async function inBandOf(
    words: readonly string[],
    inRarityBand: MoodFeedParameters['inBand'],
  ): Promise<((wordId: string) => boolean) | undefined> {
    if (inRarityBand === undefined) return undefined;
    const known = await raritiesOf(words);
    return (id) => {
      const rarity = known.get(id);
      return rarity !== undefined && inRarityBand(rarity);
    };
  }

  /**
   * Adds a Quick Question when it is its turn: `every - 1` cards that take
   * turns came since the last one, or since the session opened.
   */
  async function addQuickQuestion(): Promise<FeedCard | undefined> {
    const every = mix.quickQuestionEveryInEffect();
    if (quickQuestion === undefined || every === undefined) return undefined;
    const lastAsked = session.cards.findLastIndex((card) => card.kind === 'quick-question');
    const since = session.cards.slice(lastAsked + 1).filter(takesTurns);
    if (since.length < every - 1) return undefined;
    const content = await quickQuestion.build(since.at(-1)?.entryId);
    if (content === undefined) return undefined;
    const card: FeedCard = { ...content, kind: 'quick-question' };
    session.add(card);
    subscribers.tell();
    return card;
  }

  async function answerQuickQuestion(
    position: number,
    option: number,
  ): Promise<boolean | undefined> {
    const card = session.cards[position];
    if (quickQuestion === undefined || card?.kind !== 'quick-question') return undefined;
    const asked = await quickQuestion.answer(card, option);
    if (asked?.answer === undefined) return undefined;
    const answered: FeedCard = { ...card, answer: asked.answer };
    session.renew((each) => (each === card ? answered : each));
    subscribers.tell();
    return asked.answer.right;
  }

  async function answerYesterday(
    position: number,
    option: number,
  ): Promise<KnowledgeMark | undefined> {
    const card = session.cards[position];
    if (card?.kind !== 'notice') return undefined;
    const yesterday: YesterdayContent | undefined =
      card.notice === 'yesterday'
        ? card
        : card.notice === 'weeklyRecap'
          ? card.yesterday
          : undefined;
    if (yesterday === undefined || yesterday.quiz.answered !== undefined) return undefined;
    const { quiz, word } = yesterday;
    if (!Number.isInteger(option) || option < 0 || option >= quiz.meanings.length) return undefined;
    const mark: KnowledgeMark = option === quiz.right ? 'known' : 'unknown';
    // Closed in the write that keeps the mark: the reader answers once, also
    // after a relaunch, and an answer the device fails to keep comes again. A
    // Feed Notice of a day before, left open over midnight, is closed already.
    const date = dateKeyOf(card.day);
    await knowledge.set(
      word.wordId,
      mark,
      date === todayKey(clock) ? await notices.close(yesterday, date) : undefined,
    );
    const answered = { ...yesterday, quiz: { ...quiz, answered: option } };
    // Yesterday alone, or under the Weekly Recap.
    const renewed: FeedCard =
      card.notice === 'weeklyRecap'
        ? { ...card, yesterday: answered }
        : { ...answered, kind: 'notice', day: card.day };
    session.renew((each) => (each === card ? renewed : each));
    subscribers.tell();
    return mark;
  }

  /**
   * Folds the Weekly Recap `card` away, or brings it back, when it is one not
   * so already. Resolves whether it did.
   */
  async function foldWeeklyRecap(card: FeedCard | undefined, folded: boolean): Promise<boolean> {
    if (card?.kind !== 'notice' || card.notice !== 'weeklyRecap' || card.folded === folded)
      return false;
    const date = dateKeyOf(card.day);
    // Left open over midnight, its day is over: only the page changes.
    if (date === todayKey(clock))
      await userState.write(await (folded ? notices.fold(date) : notices.restore(date)));
    const renewed: FeedCard = { ...card, folded };
    session.renew((each) => (each === card ? renewed : each));
    subscribers.tell();
    return true;
  }

  /** Folds or brings back the Weekly Recap `find` gives, in turn, then keeps the next card ready. */
  async function refold(find: () => FeedCard | undefined, folded: boolean): Promise<boolean> {
    if (!(await inTurn(() => foldWeeklyRecap(find(), folded)))) return false;
    // Its page drops or comes back as the cards the Cycle covers do.
    await inTurnTellingSeen(followCovered);
    await keepNextCardReady();
    return true;
  }

  async function insertLinkedCorrection(
    position: number,
    correctionId: string,
  ): Promise<number | undefined> {
    const card = session.cards[position];
    const linked = card?.kind === 'word' ? card.model.linkedCorrections : [];
    if (card === undefined || !linked.some((link) => link.correctionId === correctionId))
      return undefined;
    // A link the card still shows opens no Entry the Cycle doesn't cover: a
    // Hidden Entry never enters the Feed, not even through a link.
    if (!cycle.covers(correctionId)) return undefined;
    // Tapped again: the Correction's card is already there.
    if (session.cards[position + 1]?.entryId === correctionId) return position + 1;
    const correction = await entries.get(correctionId);
    if (correction?.kind !== 'correction') return undefined;
    session.insertAfter(card, asReviewIfDue(await buildEntryCard(entries, correction), knowledge));
    subscribers.tell();
    return position + 1;
  }

  /** The card of a day's Word of the Day. */
  async function wordOfTheDayCard(choice: WordOfTheDayChoice): Promise<WordFeedCard | undefined> {
    const entry = await entries.get(choice.wordId);
    return entry?.kind === 'word'
      ? asReviewIfDue(await buildEntryCard(entries, entry, choice.date), knowledge)
      : undefined;
  }

  /**
   * Today's Word of the Day, chosen first past the cards shown in this Cycle
   * but the `replaced` card; a choice that starts a new Cycle starts the
   * session's too, so the next card added is its first.
   */
  async function chooseWordOfTheDay(replaced?: FeedCard): Promise<WordOfTheDayChoice | undefined> {
    const today = await wordOfTheDay.today({ avoid: session.shownIds(replaced) });
    if (today?.startedCycle === true) session.startCycle();
    return today;
  }

  /**
   * Adds the card of today's Word of the Day at the end, in place of the
   * `replaced` card if given, choosing it first if today has none yet.
   */
  async function addWordOfTheDay(replaced?: FeedCard): Promise<FeedCard | undefined> {
    const today = await chooseWordOfTheDay(replaced);
    if (today === undefined) return undefined;
    const card = await wordOfTheDayCard(today);
    if (card === undefined) return undefined;
    opening = today;
    dayToOpen = undefined;
    session.add(card, replaced);
    subscribers.tell();
    return card;
  }

  const next = () => inTurn(addNextCard);

  /**
   * Whether no card but Feed Notices comes after the card on screen, so the
   * next card is not ready yet.
   */
  const nextCardMissing = () =>
    onScreenSince !== undefined && !session.cards.slice(session.position + 1).some(takesTurns);

  /**
   * Whether the ready card, the last one, which the reader hasn't reached, was
   * got ready on an earlier local day: the Feed hasn't opened the day it was
   * last told of yet, and has had a report on that day. A Feed left open
   * over midnight so keeps its ready card until the reader's next report.
   */
  const readyCardStale = () =>
    onScreenSince !== undefined &&
    session.position < session.cards.length - 1 &&
    dayToOpen !== undefined &&
    reportedOn === dayToOpen;

  /** Puts today's Word of the Day in place of a ready card got ready on an earlier local day. */
  async function replaceStaleReadyCard(): Promise<void> {
    if (readyCardStale()) await addWordOfTheDay(session.cards.at(-1));
  }

  // One card is got ready at a time; it goes on while the card on screen is the last.
  let gettingReady: Promise<void> | undefined;
  function keepNextCardReady(): Promise<void> {
    if (gettingReady === undefined && (nextCardMissing() || readyCardStale())) {
      gettingReady = (async () => {
        try {
          await inTurn(replaceStaleReadyCard);
          while (nextCardMissing()) {
            if ((await next()) === undefined) return;
          }
        } finally {
          gettingReady = undefined;
        }
      })();
    }
    return gettingReady ?? Promise.resolve();
  }

  /**
   * Keeps a change of the card on screen in one write: the Entry of the card
   * that `left` Seen if it stayed long enough, with its History entry, and
   * the reader's place on the Entry now on screen, if any. Returns the Entry
   * that became Seen, if one did.
   */
  async function keepScreenChange({
    left,
    stayed,
    entryId,
    shown,
    now,
    date,
    swiped = false,
  }: {
    left: FeedCard | undefined;
    stayed: number;
    entryId: string | undefined;
    /** The card now on screen, if any. */
    shown: FeedCard | undefined;
    now: number;
    /** Today's key, as the reader's place keeps it. */
    date: string;
    /** Whether the reader swiped from the card that left to another card. */
    swiped?: boolean;
  }): Promise<string | undefined> {
    // The one dwell rule: a card that stayed long enough was read (ADR 0194).
    const readId = stayed >= SEEN_DWELL_MS ? left?.entryId : undefined;
    if (readId !== undefined) readOn.set(readId, date);
    // A card of an earlier Cycle counts for that Cycle only.
    const seenId = left !== undefined && session.inCurrentCycle(left) ? readId : undefined;
    const leftWordOfTheDay = left?.kind === 'word' ? left.wordOfTheDay : undefined;
    // A Feed Notice of a day before, left open over midnight, is closed already.
    const closed =
      swiped && left?.kind === 'notice' && dateKeyOf(left.day) === date
        ? await notices.close(left, date)
        : new Map();
    // A Feed Notice counts as shown once it is on screen, not once it is got ready.
    if (shown?.kind === 'notice') await notices.shown(shown, shown.day);
    return keepSeen(
      seenId === undefined
        ? undefined
        : { entryId: seenId, seenAt: new Date(now), wordOfTheDay: leftWordOfTheDay },
      [staged(closed), entryId === undefined ? undefined : placeToKeep(date)],
    );
  }

  /**
   * The reader's place as the Feed keeps it on `date`: the Entry of the
   * reader's card, and of the cards before it and after it, so the Feed
   * reopens on it with the same cards around it. On a landing's card, the
   * card the reader stopped on before it, and the landing's card is left out.
   * Nothing on a card that is no Entry's.
   */
  function placeToKeep(date: string): StagedPiece | undefined {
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

  /** An Entry becoming Seen: on the Word of the Day's card of the day, if it was one. */
  type Seeing = Omit<Seen, 'wordOfTheDay'> & { readonly wordOfTheDay: LocalDate | undefined };

  /**
   * Writes the `pieces` in one write with the Entry's Seen mark, History
   * entry and XP, if given and it isn't Seen yet, and the archive's day
   * for the Word of the Day's card. Returns the Entry that became Seen, if
   * one did.
   */
  async function keepSeen(
    seen: Seeing | undefined,
    pieces: readonly (StagedPiece | undefined)[],
  ): Promise<string | undefined> {
    const mark = seen === undefined ? undefined : cycle.markSeen(seen.entryId);
    // An Entry that becomes Seen joins History in the same write.
    const becomesSeen = seen !== undefined && (mark?.changes.size ?? 0) > 0;
    const archived =
      becomesSeen && seen.wordOfTheDay !== undefined
        ? archive.record(seen.wordOfTheDay, seen.entryId)
        : undefined;
    if (becomesSeen) {
      // History first, then the Seen mark, the XP of the Entry Seen, then the archive's day.
      const rest = [mark, await xpLog.seen(seen), archived, ...pieces];
      await history.record({ ...seen, wordOfTheDay: seen.wordOfTheDay !== undefined }, rest);
    } else await writeStaged(userState, [mark, archived, ...pieces]);
    return becomesSeen ? seen.entryId : undefined;
  }

  /**
   * Makes a change in turn with the others, then publishes the Entry it made
   * Seen, if any, out of turn, so following it never holds back the cards.
   */
  async function inTurnTellingSeen(change: () => Promise<string | undefined>): Promise<void> {
    const seenId = await inTurn(change);
    if (seenId !== undefined) await seen.publish(seenId);
  }

  async function show(position: number | undefined): Promise<void> {
    const date = todayKey(clock);
    reportedOn = date;
    const shown = position === undefined ? undefined : session.placeOf(position);
    const onScreen = onScreenSince !== undefined;
    if (shown === undefined ? !onScreen : onScreen && shown === session.place)
      return keepNextCardReady();
    const now = clock.now().getTime();
    const left = onScreenSince === undefined ? undefined : session.readerCard;
    const stayed = onScreenSince === undefined ? 0 : now - onScreenSince;
    // Leaving the screen, or coming back to the card left, keeps the reader where they were.
    if (shown !== undefined) session.moveTo(shown);
    onScreenSince = shown === undefined ? undefined : now;
    const onScreenCard = shown === undefined ? undefined : session.readerCard;
    const entryId = onScreenCard?.entryId;
    // In turn with the requests that change the cards, so a new Cycle never
    // starts between the card leaving the screen and its Entry becoming Seen.
    const swiped = left !== undefined && shown !== undefined;
    const kept = inTurnTellingSeen(async () => {
      const seenId = await keepScreenChange({
        left,
        stayed,
        entryId,
        shown: onScreenCard,
        now,
        date,
        swiped,
      });
      // A landing's card leaves once the reader is on another card, after
      // its dwell is kept.
      if (session.leaveVisit()) subscribers.tell();
      return seenId;
    });
    await Promise.all([kept, keepNextCardReady()]);
  }

  /** Whether the card is the card of today's Word of the Day. */
  const isTodays = (card: FeedCard | undefined) =>
    card?.kind === 'word' && isTodaysWordOfTheDay(card, clock);

  /**
   * The position of the card a landing goes to, putting today's Word of the
   * Day right before the reader's card when its own card is further back.
   * While no card is on screen, the reader's place goes to it at once.
   */
  function landingPosition(): Promise<number | undefined> {
    if (session.leaveVisit()) subscribers.tell();
    const position = session.position;
    const own = session.cards.findIndex(isTodays);
    const card = session.cards[own];
    let at: number | undefined = card === undefined ? undefined : own;
    if (isTodays(session.readerCard)) at = position;
    else if (card !== undefined && own < position - 1) {
      // A card of its own, as the session tells its cards apart by identity.
      session.visitBefore({ ...card });
      subscribers.tell();
      at = position;
    }
    if (at !== undefined && onScreenSince === undefined) {
      session.moveTo(session.placeOf(at));
      subscribers.tell();
    }
    return Promise.resolve(at);
  }

  async function landOnWordOfTheDay(): Promise<number | undefined> {
    const at = await inTurn(landingPosition);
    if (at !== undefined && onScreenSince !== undefined) await show(at);
    return at;
  }

  /** The Corrections and the Synonym Rows the Cycle covers: those a Word card may link. */
  function linkable(): ReadonlySet<string> {
    const { corrections, synonymRows } = cycle.order();
    return new Set([...corrections, ...synonymRows]);
  }
  /** What the Cycle covered of them when the links were last followed. */
  let linkableBefore = linkable();

  /**
   * Builds the Word cards of the session again once eligibility changed: a
   * Word card links no Correction that is Hidden, of a Category out of the
   * Mix or of the kind out of the Mix, and no Synonym Row that is Hidden or
   * out of the Mix, so the links follow the Hidden Entries and the Mix as
   * the Cycle does. Each card keeps its place, and so does the reader; only
   * a card whose links changed is replaced, and nobody is told when none did.
   *
   * Only the Words the change touches are read again: a card that links an
   * Entry the Cycle no longer covers, and the Words that link an Entry the
   * Cycle covers again, which the Entries name.
   */
  async function refreshLinks(): Promise<void> {
    const now = linkable();
    const back = [...now].filter((id) => !linkableBefore.has(id));
    linkableBefore = now;
    const linking = await entries.wordsLinking(back);
    const pairs = await Promise.all(
      session.all.map(async (card): Promise<readonly [FeedCard, FeedCard] | undefined> => {
        if (card.kind !== 'word') return undefined;
        if (!linking.has(card.entryId) && linkedIds(card.model).every((id) => now.has(id)))
          return undefined;
        const entry = await entries.get(card.entryId);
        if (entry?.kind !== 'word') return undefined;
        const fresh = await buildEntryCard(entries, entry, card.wordOfTheDay);
        return sameLinks(card.model, fresh.model) ? undefined : [card, fresh];
      }),
    );
    const rebuilt = new Map(pairs.filter((pair) => pair !== undefined));
    if (rebuilt.size === 0) return;
    session.renew((card) => rebuilt.get(card) ?? card);
    subscribers.tell();
  }

  /**
   * Drops every card whose Entry the Cycle no longer covers and puts back the
   * dropped ones it covers again, then keeps the next card ready. The links
   * of the Word cards follow the Hidden Entries and the Mix too, once the
   * drop is done.
   */
  async function followEligibility(): Promise<void> {
    await inTurnTellingSeen(async () => {
      const seenId = await followCovered();
      await refreshLinks();
      return seenId;
    });
    await keepNextCardReady();
  }

  /**
   * Drops and puts back the cards by what the Cycle covers, and the page of
   * a Weekly Recap folded with no Yesterday under it, which shows nothing.
   * Returns the Entry of the card that left the screen this way, if it
   * became Seen.
   */
  async function followCovered(): Promise<string | undefined> {
    const out = new Set(
      session.all.filter((card) => {
        if (isEmptyPage(card)) return true;
        const entryId = card.entryId;
        return entryId !== undefined && !cycle.covers(entryId);
      }),
    );
    const change = session.drop(out);
    if (change === undefined) return undefined;
    const { left, moved } = change;
    const now = clock.now().getTime();
    const since = onScreenSince;
    if (moved && since !== undefined) onScreenSince = now;
    if (moved && session.readerCard === undefined) {
      // No card after the one dropped from the reader's place stays: the
      // next card takes the place in the same change, so the reader's place
      // is kept on it below and the subscribers never find it past the cards.
      let added: FeedCard | undefined;
      try {
        added = await addNextCard();
      } finally {
        // A card added has told the subscribers already, with the drop.
        if (added === undefined) subscribers.tell();
      }
    } else subscribers.tell();
    // With no card on screen, none left it and the card that takes the place
    // isn't on it yet: the reader's coming back writes the place.
    if (!moved || since === undefined) return undefined;
    return keepScreenChange({
      left,
      stayed: now - since,
      // Adding the next card may move the reader's place.
      entryId: session.readerCard?.entryId,
      shown: session.readerCard,
      now,
      date: todayKey(clock),
    });
  }

  async function markOpenedSeen(
    entryId: string,
    activeDay?: StagedPiece,
  ): Promise<string | undefined> {
    const chosen = wordOfTheDay.chosen();
    const seen = {
      entryId,
      seenAt: clock.now(),
      wordOfTheDay: chosen?.wordId === entryId ? chosen.date : undefined,
    };
    return keepSeen(cycle.covers(entryId) ? seen : undefined, [activeDay]);
  }

  /** The card of a Category's Feed on screen, and since when, or nothing while none is. */
  let categoryCard: { readonly entryId: string; readonly since: number } | undefined;

  async function showInCategoryFeed(entryId: string | undefined): Promise<void> {
    if (entryId !== undefined && categoryCard?.entryId === entryId) return;
    const now = clock.now();
    const left = categoryCard;
    categoryCard = entryId === undefined ? undefined : { entryId, since: now.getTime() };
    if (left === undefined || now.getTime() - left.since < SEEN_DWELL_MS) return;
    await inTurnTellingSeen(() => {
      // Only an Entry never Seen before; markSeen passes over one Seen in this Cycle.
      if (seenBefore(left.entryId)) return Promise.resolve(undefined);
      const chosen = wordOfTheDay.chosen();
      return keepSeen(
        {
          entryId: left.entryId,
          seenAt: now,
          wordOfTheDay: chosen?.wordId === left.entryId ? chosen.date : undefined,
        },
        [],
      );
    });
  }

  async function openDay(day: LocalDate): Promise<void> {
    if (dateKeyOf(day) !== dateKeyOf(turnedTo)) {
      turnedTo = day;
      subscribers.tell();
    }
    // In turn with the cards, so a card added after it opens the day.
    await inTurn(() => {
      const key = dateKeyOf(day);
      noticeDay = day;
      dayToOpen = opening !== undefined && dateKeyOf(opening.date) === key ? undefined : key;
      return Promise.resolve();
    });
    await keepNextCardReady();
    // A card got ready meanwhile may have checked for a stale ready card before the day turned.
    if (readyCardStale()) await keepNextCardReady();
  }

  const restoredAt = await restore();
  if (restoredAt === undefined) await addWordOfTheDay();
  const startPosition = restoredAt ?? Math.max(session.cards.length - 1, 0);
  session.moveTo(session.placeOf(startPosition));
  eligibility.subscribe(followEligibility);
  dayTurned.subscribe(openDay);
  opened.subscribe(({ entryId, activeDay }) =>
    inTurnTellingSeen(() => markOpenedSeen(entryId, activeDay)),
  );
  return {
    get cards() {
      return session.cards;
    },
    startPosition,
    get position() {
      return session.position;
    },
    get today() {
      return turnedTo;
    },
    subscribe: subscribers.subscribe,
    show,
    next,
    openLinkedCorrection: (position, correctionId) =>
      inTurn(() => insertLinkedCorrection(position, correctionId)),
    answerQuickQuestion: (position, option) => inTurn(() => answerQuickQuestion(position, option)),
    answerYesterday: (position, option) => inTurn(() => answerYesterday(position, option)),
    foldWeeklyRecap: (position) => refold(() => session.cards[position], true),
    restoreWeeklyRecap: () =>
      refold(() => session.all.findLast((card) => isFoldedWeeklyRecap(card)), false),
    wordOfTheDay: () => inTurn(() => chooseWordOfTheDay()),
    seeWordOfTheDay: () => {
      const chosen = wordOfTheDay.chosen();
      return chosen === undefined
        ? Promise.resolve()
        : inTurnTellingSeen(() => markOpenedSeen(chosen.wordId));
    },
    landOnWordOfTheDay,
    showInCategoryFeed,
  };
}

/** Whether the card is a Weekly Recap folded away («Готово»). */
const isFoldedWeeklyRecap = (card: FeedCard) =>
  card.kind === 'notice' && card.notice === 'weeklyRecap' && card.folded;

/** Whether the card's page shows nothing: a Weekly Recap folded with no Yesterday under it. */
const isEmptyPage = (card: FeedCard) =>
  card.kind === 'notice' &&
  card.notice === 'weeklyRecap' &&
  card.folded &&
  card.yesterday === undefined;

/** The ids of the Corrections and the Synonym Row a Word card links. */
function linkedIds({ linkedCorrections, synonymRow }: WordCardModel): readonly string[] {
  const corrections = linkedCorrections.map(({ correctionId }) => correctionId);
  return synonymRow === undefined ? corrections : [...corrections, synonymRow.synonymRowId];
}

/** Whether two Word cards link the same Corrections and the same Synonym Row. */
function sameLinks(a: WordCardModel, b: WordCardModel): boolean {
  const links = ({ linkedCorrections, synonymRow }: WordCardModel) =>
    JSON.stringify([linkedCorrections, synonymRow]);
  return links(a) === links(b);
}
