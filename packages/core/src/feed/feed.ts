import type { Entries } from '../entries/entries';
import { createInTurn, createSubscribers } from '../in-turn';
import type { KnowledgeMark } from '../knowledge/knowledge-record';
import type { LocalDate } from '../local-date';
import type { FeedCard } from './feed-card';
import type { FeedDependencies } from './feed-dependencies';
import { createFeedDay } from './word-of-the-day-card';
import { createFeedEligibility } from './feed-eligibility';
import { createFeedNoticeCards } from './feed-notice-cards';
import type { FeedCards } from './feed-parts';
import { createFeedOwnWords } from './feed-own-words';
import { createFeedQuickQuestions } from './feed-quick-question';
import { createFeedReviews } from './feed-review';
import { createFeedScreen } from './feed-screen';
import { createFeedSeen } from './feed-seen';
import { createFeedSession } from './feed-session';
import { restorePlace } from './kept-reader-place';
import { createNextCard } from './feed-next-card';
import { createEntryCardLinks } from './entry-card-links';
import type { WordOfTheDayChoice } from './word-of-the-day';

export { buildEntryCard, buildFeedCard } from './build-entry-card';
export { isTodaysWordOfTheDay } from './word-of-the-day-card';
export { SEEN_DWELL_MS } from './feed-seen';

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
   * Gives the Yesterday under the Weekly Recap at `position` a card of its
   * own right after it, for a screen the two do not fit on together. Each is
   * then closed by its own swipe. Resolves whether it did: not when no Weekly
   * Recap not folded, with a Yesterday under it, is there.
   */
  splitYesterday(position: number): Promise<boolean>;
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
   * Makes the `change` of the Mix the reader asked for from the card of the
   * Entry, holding that card when it is the one on screen here: it stays,
   * though its Category leaves the Mix, until the reader is on another card
   * or the Entry is Hidden; the cards ahead follow the Mix at once. It is
   * held no more once it is eligible again. Resolves, or rejects, as `change`.
   */
  holdCard(entryId: string, change: () => Promise<void>): Promise<void>;
  /**
   * Makes today's Word of the Day Seen through the Feed's own Seen, as a
   * dwell on its card would: History, the archive and the Seen subscribers.
   * Nothing when today has none chosen or it is Seen already.
   */
  seeWordOfTheDay(): Promise<void>;
  /**
   * Lands the reader on today's Word of the Day, such as for «До картки →»
   * or the «Слово дня» App Intent, and returns the position of its card at
   * once, so the Feed's screen opens on it and never on the card the reader
   * left. When the reader is on its card, on the card right after it or
   * before it, that is its own card. Further on, the Feed puts a second card
   * of it right before the reader's card for the landing, so the next swipe
   * goes on from the card the reader stopped on; once the reader is on
   * another card, that card leaves the Feed, as a dropped card does. The
   * reader's place goes to the card landed on: at once while no card is on
   * screen, and with the `show` of that position while one is. Nothing while
   * the Feed has no card of today's Word of the Day yet, such as before it
   * opens a new local day.
   */
  landOnWordOfTheDay(): number | undefined;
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
 * Opens the Feed for a new app session, over the Entries, the Cycle and the
 * Word of the Day the Core composition opened and shares with every other
 * feature. It opens on the card the reader was on when they come back the
 * same local day, and otherwise on the Word of the Day.
 *
 * The Feed follows `dayTurned`, the local day the composition turns to. A day
 * the Feed hasn't opened with its Word of the Day yet opens on it at once
 * while the reader is not reading: no card is on screen (the app in the
 * background, another screen), or the card on screen only came back on that
 * day and the reader hasn't swiped since. Its card comes last, in place of a
 * card got ready the day before that the reader hasn't reached, and the
 * reader's place goes to it, so the reader comes back to the day's Word of
 * the Day, never to the day before's under the new date. With a card on
 * screen the reader is reading, such as in a Feed left open over midnight,
 * that card stays: the Word of the Day comes next, in place of the card got
 * ready the day before once the card on screen is reported on the new day,
 * else after the next swipe.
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
 * session today was passed without a mark and waits for the next day (CONTEXT.md, Feed). While Entries of another kind are due,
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
 *
 * While the reader has Own Words shown in the Feed, one comes after every
 * 10th card that takes turns (`createFeedOwnWords`), in no turn either.
 */
export async function openFeed({
  entries,
  userState,
  clock,
  cycle,
  knowledge,
  ownWords,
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
}: FeedDependencies): Promise<Feed> {
  const subscribers = createSubscribers();
  /** The cards of the session and the reader's place among them. */
  const cards: FeedCards = { session: createFeedSession(), tell: subscribers.tell };
  const { session } = cards;
  // One request at a time, so two requests never pick the same Entry.
  const inTurn = createInTurn();

  const feedSeen = createFeedSeen({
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
  });
  const reviews = createFeedReviews({ clock, cycle, knowledge });
  /**
   * Whether the cards link their Synonyms as they are built. The cards the Feed
   * opens on don't: that reads every Lemma of the Language Pack, which the
   * launch never waits for. They are linked once the Feed is on screen.
   */
  let linksSynonyms = false;
  const cardEntries: Entries = {
    ...entries,
    wordIdOfLemma: (text) =>
      linksSynonyms ? entries.wordIdOfLemma(text) : Promise.resolve(undefined),
  };
  const day = createFeedDay({
    entries: cardEntries,
    clock,
    knowledge,
    wordOfTheDay,
    cards,
    inTurn,
  });
  const noticeCards = createFeedNoticeCards({ notices, knowledge, userState, clock, day, cards });
  const quickQuestions = createFeedQuickQuestions({ quickQuestion, mix, cards });
  const ownWordCards = createFeedOwnWords({ ownWords, clock, cards });
  const nextCard = createNextCard({
    entries,
    userState,
    cycle,
    knowledge,
    mix,
    mood,
    day,
    reviews,
    noticeCards,
    quickQuestions,
    ownWordCards,
    cards,
  });
  const next = () => inTurn(nextCard.add);
  const screen = createFeedScreen({
    clock,
    notices,
    seen: feedSeen,
    reviews,
    day,
    next,
    addNextCard: nextCard.add,
    cards,
    inTurn,
  });
  const links = createEntryCardLinks({ entries, cycle, knowledge, cards });
  const eligible = createFeedEligibility({
    entries,
    cycle,
    wordOfTheDay,
    day,
    screen,
    links,
    seen: feedSeen,
    noticeCards,
    notices,
    ownWordCards,
    cards,
    inTurn,
  });

  const restoredAt = await restorePlace({
    entries: cardEntries,
    userState,
    clock,
    cycle,
    knowledge,
    wordOfTheDay,
    day,
    cards,
  });
  if (restoredAt === undefined) await day.add();
  linksSynonyms = true;
  let openingLinked = false;
  /** Links the cards the Feed opened on, once; a read that fails is tried again on the next report. */
  const linkOpening = () =>
    inTurn(async () => {
      if (openingLinked) return;
      await links.linkSynonyms();
      openingLinked = true;
    });
  const startPosition = restoredAt ?? Math.max(session.cards.length - 1, 0);
  session.moveTo(session.placeOf(startPosition));
  eligibility.subscribe(eligible.follow);
  notices.subscribeStale(() => {
    const stale = (card: FeedCard) => card.kind === 'notice' && notices.stale(card);
    if (session.cards.some(stale)) eligible.follow().catch(() => undefined);
  });
  ownWords.subscribe(() => {
    if (session.all.some((card) => card.kind === 'own-word'))
      eligible.follow().catch(() => undefined);
  });
  dayTurned.subscribe(async (turned) => {
    await day.turn(turned);
    await screen.followDayTurn();
    await eligible.leaveHeld();
  });
  opened.subscribe(({ entryId, activeDay }) =>
    feedSeen.inTurnTelling(() => feedSeen.markOpened(entryId, activeDay)),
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
      return day.today;
    },
    subscribe: subscribers.subscribe,
    async show(position) {
      const shown = screen.show(position);
      await Promise.all([
        shown,
        position === undefined || openingLinked ? undefined : linkOpening(),
      ]);
      await eligible.leaveHeld();
    },
    next,
    openLinkedCorrection: (position, correctionId) =>
      inTurn(() => links.openLinkedCorrection(position, correctionId)),
    answerQuickQuestion: (position, option) =>
      inTurn(() => quickQuestions.answer(position, option)),
    answerYesterday: (position, option) =>
      inTurn(() => noticeCards.answerYesterday(position, option)),
    splitYesterday: (position) =>
      inTurn(() => Promise.resolve(noticeCards.splitYesterday(position))),
    foldWeeklyRecap: (position) => eligible.refold(() => session.cards[position], true),
    restoreWeeklyRecap: () => eligible.refold(noticeCards.lastFolded, false),
    wordOfTheDay: () => inTurn(() => day.choose()),
    holdCard: eligible.holdCard,
    seeWordOfTheDay: () => {
      const chosen = wordOfTheDay.chosen();
      return chosen === undefined
        ? Promise.resolve()
        : feedSeen.inTurnTelling(() => feedSeen.markOpened(chosen.wordId));
    },
    landOnWordOfTheDay: screen.landOnWordOfTheDay,
    showInCategoryFeed: feedSeen.showInCategoryFeed,
  };
}
