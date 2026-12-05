import type { Mix } from '../entries/mix';
import type { QuickQuestion } from '../game/quick-question';
import { takesTurns } from './card-order';
import type { FeedCard } from './feed-card';
import type { FeedCards } from './feed-parts';

/** The Quick Question's cards in the Feed. */
export interface FeedQuickQuestions {
  /**
   * Adds a Quick Question when it is its turn: `every - 1` cards that take
   * turns came since the last one, or since the session opened.
   */
  add(): Promise<FeedCard | undefined>;
  /** `Feed.answerQuickQuestion`, out of turn. */
  answer(position: number, option: number): Promise<boolean | undefined>;
}

export function createFeedQuickQuestions({
  quickQuestion,
  mix,
  cards: { session, tell },
}: {
  quickQuestion: Pick<QuickQuestion, 'build' | 'answer'> | undefined;
  mix: Pick<Mix, 'quickQuestionEveryInEffect'>;
  cards: FeedCards;
}): FeedQuickQuestions {
  return {
    async add() {
      const every = mix.quickQuestionEveryInEffect();
      if (quickQuestion === undefined || every === undefined) return undefined;
      const lastAsked = session.cards.findLastIndex((card) => card.kind === 'quick-question');
      const since = session.cards.slice(lastAsked + 1).filter(takesTurns);
      if (since.length < every - 1) return undefined;
      const content = await quickQuestion.build(since.at(-1)?.entryId);
      if (content === undefined) return undefined;
      const card: FeedCard = { ...content, kind: 'quick-question' };
      session.add(card);
      tell();
      return card;
    },
    async answer(position, option) {
      const card = session.cards[position];
      if (quickQuestion === undefined || card?.kind !== 'quick-question') return undefined;
      const asked = await quickQuestion.answer(card, option);
      if (asked?.answer === undefined) return undefined;
      const answered: FeedCard = { ...card, answer: asked.answer };
      session.renew((each) => (each === card ? answered : each));
      tell();
      return asked.answer.right;
    },
  };
}
