import type { Composition, FlashcardsDeck, KnowledgeMark, WordCardModel } from '@slovo/core';
import { useReduceMotion } from '@slovo/ui';
import { useCallback, useState } from 'react';

import { useComposition, useCompositionRead } from '../composition';
import { useEditionInEffect } from '../edition/remote-switches';
import { keep } from '../keep';
import { useSubscribed, type OpeningState, type Source } from '../opening';

/** What the hub keeps when the reader picks Flashcards, beside the ids of the Game Modes. */
export const FLASHCARDS_ROW = 'flashcards';

/** How long an answered card flies off before the next one shows. */
const FLY_MS = 300;

const canStart = ({ flashcards }: Composition) => flashcards.canStart();

/** What decides which Entries can be asked: the hidden ones and the Mix. */
export const eligibility = ({ hiddenEntries, mix }: Composition): Source => ({
  subscribe(listener) {
    const stops = [hiddenEntries.subscribe(listener), mix.subscribe(listener)];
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

/**
 * Flashcards on the Games hub; nothing with their Feature Switch off in
 * effect. Until it is known they can't start, they are taken to.
 */
export function useFlashcardsOffer():
  { readonly canStart: boolean; readonly start: () => Promise<boolean> } | undefined {
  const on = useEditionInEffect().isFeatureEnabled('flashcards');
  const read = useCompositionRead(canStart, 'Could not count the Flashcards', eligibility);
  const start = useStartFlashcards();
  if (!on) return undefined;
  return { canStart: read.status !== 'ready' || read.value, start: () => start() };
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
 * keeps it, while the answered card stays drawn with its stamp until it has
 * flown off. `turn` is another number for every card shown.
 */
export function useFlashcardsPlay(deck: FlashcardsDeck): {
  readonly deck: FlashcardsDeck;
  readonly turn: number;
  readonly mark: KnowledgeMark | undefined;
  readonly flip: () => void;
  readonly answer: (mark: KnowledgeMark) => void;
} {
  const { flashcards } = useComposition();
  const reduceMotion = useReduceMotion();
  const [answered, setAnswered] = useState<{ deck: FlashcardsDeck; mark: KnowledgeMark }>();
  const [turn, setTurn] = useState(0);
  return {
    deck: answered?.deck ?? deck,
    turn,
    mark: answered?.mark,
    flip: () => {
      flashcards.flip();
    },
    answer: (mark) => {
      if (answered !== undefined) return;
      setAnswered({ deck, mark });
      const flown = new Promise((resolve) => setTimeout(resolve, reduceMotion ? 0 : FLY_MS));
      void Promise.all([keep('the Knowledge Mark', flashcards.answer(mark)), flown]).then(() => {
        setAnswered(undefined);
        setTurn((count) => count + 1);
      });
    },
  };
}
