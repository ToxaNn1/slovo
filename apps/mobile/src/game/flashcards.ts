import {
  FLASHCARDS_ROW,
  type Composition,
  type FlashcardsDeck,
  type KnowledgeMark,
  type WordCardModel,
} from '@slovo/core';
import { flashcard, useReduceMotion } from '@slovo/ui';
import { useCallback, useState } from 'react';

import { useComposition, useCompositionRead } from '../composition';
import { keep } from '../keep';
import { useSubscribed, type OpeningState, type Source } from '../opening';

/** What decides which Entries can be asked: the hidden ones, the Mix and the Rarity Range. */
export const eligibility = ({ hiddenEntries, mix, rarityRange }: Composition): Source => ({
  subscribe(listener) {
    const stops = [hiddenEntries, mix, rarityRange].map((source) => source.subscribe(listener));
    return () => {
      for (const stop of stops) stop();
    };
  },
});

/** Deals Flashcards, of the list when given, and says whether they started. */
export function useStartFlashcards(): (list?: readonly string[]) => Promise<boolean> {
  const { flashcards } = useComposition();
  return async (list) => {
    const before = flashcards.state;
    await keep('the Flashcards start', flashcards.start(list));
    return flashcards.state !== undefined && flashcards.state !== before;
  };
}

/** Flashcards' guide, which shows before the first deal on the device: whether it was read, and its end. */
export function useFlashcardsGuide(): { readonly read: boolean; readonly onRead: () => void } {
  const { gameHub } = useComposition();
  return {
    read: useSubscribed(gameHub, ({ state }) => state.rulesSeen.has(FLASHCARDS_ROW)),
    onRead: () => {
      void keep('the Flashcards guide read', gameHub.seeRules(FLASHCARDS_ROW));
    },
  };
}

/** The deal of Flashcards on show, kept up to date. */
export function useFlashcardsDeck(): FlashcardsDeck | undefined {
  return useSubscribed(useComposition().flashcards, ({ state }) => state);
}

/** The Word cards of the deal, by id. */
export function useDealtCards(
  words: FlashcardsDeck['cards'],
): OpeningState<ReadonlyMap<string, WordCardModel>> {
  const read = useCallback(
    async (composition: Composition) => {
      const cards = await Promise.all(words.map(({ id }) => composition.entryCard(id)));
      return new Map(
        cards.flatMap((card) =>
          card?.kind === 'word' ? [[card.entryId, card.model] as const] : [],
        ),
      );
    },
    [words],
  );
  return useCompositionRead(read, 'Could not read the Flashcards');
}

/**
 * Plays the deal: an answer is written at once, so leaving right after it
 * keeps it, while the answered card stays drawn until it has flown off, or
 * under Reduce Motion until its tag has shown.
 * `turn` is another number for every card shown.
 */
export function useFlashcardsPlay(deck: FlashcardsDeck): {
  readonly deck: FlashcardsDeck;
  readonly turn: number;
  readonly flip: () => void;
  readonly answer: (mark: KnowledgeMark) => void;
} {
  const { flashcards } = useComposition();
  const reduceMotion = useReduceMotion();
  const [answered, setAnswered] = useState<FlashcardsDeck>();
  const [turn, setTurn] = useState(0);
  return {
    deck: answered ?? deck,
    turn,
    flip: () => {
      // The answered card still flies off: the flip would turn the one under it.
      if (answered === undefined) flashcards.flip();
    },
    answer: (mark) => {
      if (answered !== undefined) return;
      setAnswered(deck);
      const flown = new Promise((resolve) =>
        setTimeout(resolve, reduceMotion ? flashcard.fadeMs : flashcard.flyMs),
      );
      void Promise.all([keep('the Knowledge Mark', flashcards.answer(mark)), flown]).then(() => {
        setAnswered(undefined);
        setTurn((count) => count + 1);
      });
    },
  };
}
