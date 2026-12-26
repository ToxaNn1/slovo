import { dayNumber, todayDate } from '../local-date';
import type { OwnWord, OwnWords } from '../own-words/own-words';
import type { Clock } from '../ports';
import { takesTurns } from './card-order';
import type { FeedCard } from './feed-card';
import type { FeedCards } from './feed-parts';

/** An Own Word comes once this many cards that take turns came since the last one, or since the session opened. */
export const OWN_WORD_CARD_EVERY = 10;

/** The Own Words' cards in the Feed. */
export interface FeedOwnWords {
  /**
   * Adds an Own Word when it is its turn: the ones due for Review first, then
   * the others, from another one each local day, each once a session. Never
   * right after a Feed Notice or a Quick Question, so no two cards out of the
   * turns stand together.
   */
  add(): FeedCard | undefined;
  /** The card with its Own Word as it is now, or nothing once the Feed shows it no more. */
  renewed(card: FeedCard & { kind: 'own-word' }): FeedCard | undefined;
}

export function createFeedOwnWords({
  ownWords,
  clock,
  cards: { session, tell },
}: {
  ownWords: Pick<OwnWords, 'shownIn'>;
  clock: Clock;
  cards: FeedCards;
}): FeedOwnWords {
  function next(): OwnWord | undefined {
    const shown = new Set(
      session.all.flatMap((card) => (card.kind === 'own-word' ? [card.word.ownWordId] : [])),
    );
    const all = ownWords.shownIn('feed');
    const first = all.length === 0 ? 0 : dayNumber(todayDate(clock)) % all.length;
    const inOrder = [...all.slice(first), ...all.slice(0, first)].filter(
      ({ ownWordId }) => !shown.has(ownWordId),
    );
    return inOrder.find(({ shown: mark }) => mark === 'review') ?? inOrder[0];
  }

  return {
    add() {
      const last = session.cards.at(-1);
      if (last === undefined || !takesTurns(last)) return undefined;
      // Counting the dropped cards too, so a hide never moves the turn.
      const lastOwn = session.all.findLastIndex((card) => card.kind === 'own-word');
      const since = session.all.slice(lastOwn + 1).filter(takesTurns);
      if (since.length < OWN_WORD_CARD_EVERY) return undefined;
      const word = next();
      if (word === undefined) return undefined;
      const card: FeedCard = { kind: 'own-word', word };
      session.add(card);
      tell();
      return card;
    },
    renewed(card) {
      const word = ownWords
        .shownIn('feed')
        .find(({ ownWordId }) => ownWordId === card.word.ownWordId);
      if (word === undefined) return undefined;
      return word === card.word ? card : { kind: 'own-word', word };
    },
  };
}
