import type { Knowledge } from '../knowledge/knowledge';
import type { KnowledgeMark } from '../knowledge/knowledge-record';
import { dateKeyOf, todayKey } from '../local-date';
import type { Clock } from '../ports';
import type { UserState } from '../user-state/user-state';
import type { FeedCard } from './feed-card';
import type { FeedDay } from './word-of-the-day-card';
import { noticesOf, type FeedNoticeQueue, type YesterdayContent } from './feed-notices';
import type { FeedCards } from './feed-parts';

/** The Feed Notices' cards in the Feed, and what the reader does on them. */
export interface FeedNoticeCards {
  /**
   * Adds the next Feed Notice of the day the composition turned to, if one is
   * not closed nor in the session yet and the session has a card before it.
   */
  add(): Promise<FeedCard | undefined>;
  /** `Feed.answerYesterday`, out of turn. */
  answerYesterday(position: number, option: number): Promise<KnowledgeMark | undefined>;
  /**
   * Folds the Weekly Recap `card` away, or brings it back, when it is one not
   * so already. Resolves whether it did.
   */
  fold(card: FeedCard | undefined, folded: boolean): Promise<boolean>;
  /** `Feed.splitYesterday` of the card at `position`. Returns whether it did. */
  splitYesterday(position: number): boolean;
  /** The Weekly Recap folded away last in this session, if any. */
  lastFolded: () => FeedCard | undefined;
}

/** Whether the card's page shows nothing: a Weekly Recap folded with no Yesterday under it. */
export const isEmptyPage = (card: FeedCard) =>
  card.kind === 'notice' &&
  card.notice === 'weeklyRecap' &&
  card.folded &&
  card.yesterday === undefined;

/** Whether the card is a Weekly Recap folded away («Готово»). */
const isFoldedWeeklyRecap = (card: FeedCard) =>
  card.kind === 'notice' && card.notice === 'weeklyRecap' && card.folded;

export function createFeedNoticeCards({
  notices,
  knowledge,
  userState,
  clock,
  day,
  cards: { session, tell },
}: {
  notices: FeedNoticeQueue;
  knowledge: Pick<Knowledge, 'set'>;
  userState: UserState;
  clock: Clock;
  day: Pick<FeedDay, 'noticeDay'>;
  cards: FeedCards;
}): FeedNoticeCards {
  return {
    async add() {
      const noticeDay = day.noticeDay;
      if (session.cards.length === 0 || noticeDay === undefined) return undefined;
      const date = dateKeyOf(noticeDay);
      const inSession = new Set(
        session.all.flatMap((card) =>
          card.kind === 'notice' && dateKeyOf(card.day) === date ? noticesOf(card) : [],
        ),
      );
      const content = await notices.nextFor(noticeDay, inSession);
      if (content === undefined) return undefined;
      const card: FeedCard = { ...content, kind: 'notice', day: noticeDay };
      session.add(card);
      tell();
      return card;
    },

    async answerYesterday(position, option) {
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
      if (!Number.isInteger(option) || option < 0 || option >= quiz.meanings.length)
        return undefined;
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
      notices.quizAnswered(yesterday, option);
      const answered = { ...yesterday, quiz: { ...quiz, answered: option } };
      // Yesterday alone, or under the Weekly Recap.
      const renewed: FeedCard =
        card.notice === 'weeklyRecap'
          ? { ...card, yesterday: answered }
          : { ...answered, kind: 'notice', day: card.day };
      session.renew((each) => (each === card ? renewed : each));
      tell();
      return mark;
    },

    async fold(card, folded) {
      if (card?.kind !== 'notice' || card.notice !== 'weeklyRecap' || card.folded === folded)
        return false;
      const date = dateKeyOf(card.day);
      // Left open over midnight, its day is over: only the page changes.
      if (date === todayKey(clock))
        await userState.write(await (folded ? notices.fold(date) : notices.restore(date)));
      const renewed: FeedCard = { ...card, folded };
      session.renew((each) => (each === card ? renewed : each));
      tell();
      return true;
    },

    splitYesterday(position) {
      const card = session.cards[position];
      if (card?.kind !== 'notice' || card.notice !== 'weeklyRecap') return false;
      // Folded away, the week leaves Yesterday the page already.
      if (card.folded || card.yesterday === undefined) return false;
      const week: FeedCard = { ...card, yesterday: undefined };
      session.renew((each) => (each === card ? week : each));
      session.insertAfter(week, { ...card.yesterday, kind: 'notice', day: card.day });
      tell();
      return true;
    },

    lastFolded: () => session.all.findLast((card) => isFoldedWeeklyRecap(card)),
  };
}
