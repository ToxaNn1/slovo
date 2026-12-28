import type { Word } from '@slovo/contracts';

import type { Entries } from '../entries/entries';
import { eligibleInGames, ofGames } from '../entries/in-games';
import type { GameEdition } from './game-mode';
import { createInTurn, createSubscribers } from '../in-turn';
import type { Knowledge } from '../knowledge/knowledge';
import type { KnowledgeMark } from '../knowledge/knowledge-record';
import type { Random } from '../ports';
import type { History } from '../saved/history';
import { shuffled } from '../shuffled';

/** How many cards a deal of Flashcards holds at most. */
export const FLASHCARDS_CARDS = 15;
/** How many Eligible Words Flashcards need to start. */
export const FLASHCARDS_MIN = 5;

/**
 * A deal of Flashcards: Words shown one card at a time, answered «Знаю» on
 * either side, or «Не знаю» once flipped to their meaning. `at` is the card on show while
 * it plays; once every card is answered it is over, with the Words known and
 * unknown in the order they were answered.
 */
export interface FlashcardsDeck {
  readonly status: 'playing' | 'over';
  readonly cards: readonly Word[];
  readonly at: number;
  /** Whether the card on show is turned to its meaning; only then it takes «Не знаю». */
  readonly flipped: boolean;
  readonly known: readonly Word[];
  readonly unknown: readonly Word[];
}

/**
 * Flashcards: a deal of up to 15 Words, each answered with the Knowledge
 * Mark a Feed swipe writes, at once, so leaving midway keeps every answer.
 * They keep no Best result and earn no Game XP.
 */
export interface Flashcards {
  /** The deal on show, none before a start or after a leave. */
  readonly state: FlashcardsDeck | undefined;
  /** Calls `listener` after each change of `state`. Returns the call that stops it. */
  subscribe(listener: () => void): () => void;
  /**
   * Whether a deal of every Eligible Word can start: at least 5. Never with
   * the `flashcards` Feature Switch off.
   */
  canStart(): Promise<boolean>;
  /**
   * Whether a deal can start of the Eligible Words of a list the user keeps
   * (Favorites, a Collection, History), as `canStart` says it of every one,
   * told at once: their Entries are read already.
   */
  canStartOf(list: readonly string[]): boolean;
  /**
   * Deals up to 15 cards, shuffled: the list's Eligible Words, or with no
   * list, those of History when it holds 15, else of every Eligible Word.
   * Nothing changes when it can't start.
   */
  start(list?: readonly string[]): Promise<void>;
  /** Turns the card on show to its meaning. */
  flip(): void;
  /**
   * Answers the card on show: writes its Knowledge Mark and turns to the next
   * card, or ends the deal after the last. «Не знаю» needs the card flipped
   * first, as its meaning is what that reader came for.
   */
  answer(mark: KnowledgeMark): Promise<void>;
  /** Deals again the Words of the deal that was over and unknown; nothing at none. */
  again(): void;
  /** Leaves the deal; the answers given stay. */
  leave(): void;
}

export function openFlashcards({
  edition,
  entries,
  history,
  knowledge,
  random,
}: {
  edition: Pick<GameEdition, 'isFeatureEnabled'>;
  entries: Pick<Entries, 'eligibleOfKind' | 'eligibleAmong'>;
  history: Pick<History, 'list'>;
  knowledge: Pick<Knowledge, 'set'>;
  random: Random;
}): Flashcards {
  const subscribers = createSubscribers();
  const inTurn = createInTurn();
  let state: FlashcardsDeck | undefined;

  const change = (next: FlashcardsDeck | undefined) => {
    state = next;
    subscribers.tell();
  };

  const deal = (words: readonly Word[]): FlashcardsDeck => ({
    status: 'playing',
    cards: shuffled(words, random).slice(0, FLASHCARDS_CARDS),
    at: 0,
    flipped: false,
    known: [],
    unknown: [],
  });

  /** The Words a deal draws from, none with the switch off. */
  async function words(list: readonly string[] | undefined): Promise<readonly Word[]> {
    if (!edition.isFeatureEnabled('flashcards')) return [];
    const eligible = eligibleInGames(await entries.eligibleOfKind('word'));
    if ('refusal' in eligible) return [];
    const all = eligible.entries.filter((entry): entry is Word => entry.kind === 'word');
    const within = (ids: ReadonlySet<string>) => all.filter(({ id }) => ids.has(id));
    if (list !== undefined) return within(new Set(list));
    const met = within(new Set(history.list.map(({ entryId }) => entryId)));
    return met.length >= FLASHCARDS_CARDS ? met : all;
  }

  return {
    get state() {
      return state;
    },
    subscribe: subscribers.subscribe,
    async canStart() {
      return (await words(undefined)).length >= FLASHCARDS_MIN;
    },
    canStartOf(list) {
      if (!edition.isFeatureEnabled('flashcards')) return false;
      const asked = ofGames(entries.eligibleAmong([...new Set(list)]));
      return asked.filter(({ kind }) => kind === 'word').length >= FLASHCARDS_MIN;
    },
    start: (list) =>
      inTurn(async () => {
        const drawn = await words(list);
        if (drawn.length >= FLASHCARDS_MIN) change(deal(drawn));
      }),
    flip() {
      if (state?.status !== 'playing' || state.flipped) return;
      change({ ...state, flipped: true });
    },
    answer: (mark) =>
      inTurn(async () => {
        const deck = state;
        if (deck?.status !== 'playing') return;
        if (mark === 'unknown' && !deck.flipped) return;
        const card = deck.cards[deck.at];
        if (card === undefined) return;
        await knowledge.set(card.id, mark);
        // A leave or a new deal while the mark was written wins.
        if (state !== deck) return;
        const at = deck.at + 1;
        change({
          ...deck,
          status: at < deck.cards.length ? 'playing' : 'over',
          at: Math.min(at, deck.cards.length - 1),
          flipped: false,
          known: mark === 'known' ? [...deck.known, card] : deck.known,
          unknown: mark === 'unknown' ? [...deck.unknown, card] : deck.unknown,
        });
      }),
    again() {
      if (state?.status !== 'over' || state.unknown.length === 0) return;
      change(deal(state.unknown));
    },
    leave() {
      if (state !== undefined) change(undefined);
    },
  };
}
