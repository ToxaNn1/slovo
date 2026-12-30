import type { QuickQuestionEvery } from '@slovo/contracts';
import type { CategoryKind, Composition, MixKind, MixState, OutOfMix } from '@slovo/core';
import { useEdition } from '@slovo/ui';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo } from 'react';

import { useComposition } from '../composition';
import { editionStrings } from '../edition/edition';
import { keep } from '../keep';
import { useSubscribed } from '../opening';
import { inForegroundNow, useInForeground } from '../foreground/in-foreground';
import { mixSummary } from './mix-summary';

/** The Mix as it stands, kept up to date. */
export function useMixState(): MixState {
  return useSubscribed(useComposition().mix, ({ state }) => state);
}

/** What the screens read of the Mix in effect, as it stands at one state. */
export interface MixInEffect {
  readonly outOfMix: OutOfMix;
  readonly kindsOn: readonly MixKind[];
}

/** One view per state of the Mix, so it stays the same object until the Mix changes. */
const views = new WeakMap<MixState, MixInEffect>();

function inEffect(mix: Composition['mix']): MixInEffect {
  const { state } = mix;
  let view = views.get(state);
  if (view === undefined) {
    view = { outOfMix: mix.outOfMix(), kindsOn: mix.kindsOn() };
    views.set(state, view);
  }
  return view;
}

/** The Mix in effect as it stands, kept up to date: a new view after each change of the Mix. */
export function useMixInEffect(): MixInEffect {
  return useSubscribed(useComposition().mix, inEffect);
}

/** The value of the «Мій Мікс» row of Settings. */
export function useMixSummary(): string {
  const state = useMixState();
  const { count } = useEdition();
  return useMemo(
    () => mixSummary({ mix: state, strings: editionStrings.mix, count }),
    [state, count],
  );
}

type ChosenMix = Composition['chosenMix'];

/** What the reader is told for a list whose last Category can't be taken out, by its kind. */
export const lastCategoryHint: Readonly<Record<CategoryKind, string>> = {
  word: editionStrings.mix.lastCategoryHint,
  correction: editionStrings.mix.corrections.lastCategoryHint,
};

/**
 * The Mix as the reader chose it on «Теми» (the Core's Chosen Mix): what the
 * screen draws, kept up to date, and the choices, each standing at once. A
 * choice the Mix could not keep is logged and goes back; none rejects.
 */
export function useChosenMix(): {
  readonly screen: ChosenMix['screen'];
  readonly chooseCategories: (categoryIds: readonly string[], inMix: boolean) => void;
  /**
   * Takes the Categories of Words out and returns what puts them back as they
   * were: one that was in only in part, with the same Subcategories out.
   */
  readonly takeOutCategories: (categoryIds: readonly string[]) => () => void;
  readonly chooseCorrectionCategory: (categoryId: string, inMix: boolean) => void;
  readonly chooseKind: (...choice: Parameters<ChosenMix['chooseKind']>) => void;
  readonly chooseQuickQuestionEvery: (every: QuickQuestionEvery) => void;
} {
  const { chosenMix, mix } = useComposition();
  const screen = useSubscribed(chosenMix, ({ screen: drawn }) => drawn);
  // One set of calls per Chosen Mix, so a memoised cover that takes one keeps it.
  const choices = useMemo(
    () => ({
      chooseCategories: (categoryIds: readonly string[], inMix: boolean) => {
        void keep('the Mix', chosenMix.chooseCategories(categoryIds, inMix));
      },
      takeOutCategories: (categoryIds: readonly string[]) => {
        const { subcategoriesOut } = mix.state;
        // The Mix forgets the Subcategories of a Category that is out, so they are noted before.
        const parts = categoryIds
          .filter((id) => chosenMix.categoryShare(id) === 'part')
          .flatMap((id) => (subcategoriesOut[id] ?? []).map((sub) => [id, sub] as const));
        void keep('the Mix', chosenMix.chooseCategories(categoryIds, false));
        return () => {
          void keep('the Mix', chosenMix.chooseCategories(categoryIds, true));
          for (const [id, sub] of parts)
            void keep('the Mix', chosenMix.chooseSubcategory(id, sub, false));
        };
      },
      chooseCorrectionCategory: (categoryId: string, inMix: boolean) => {
        void keep('the Mix', chosenMix.chooseCorrectionCategory(categoryId, inMix));
      },
      chooseKind: (...choice: Parameters<ChosenMix['chooseKind']>) => {
        void keep('the Mix', chosenMix.chooseKind(...choice));
      },
      chooseQuickQuestionEvery: (every: QuickQuestionEvery) => {
        void keep('the Mix', chosenMix.chooseQuickQuestionEvery(every));
      },
    }),
    [chosenMix, mix],
  );
  return { screen, ...choices };
}

/**
 * While the screen is in focus in the foreground, the reader is on «Теми»
 * (the Chosen Mix's `enter`): a change only writes the Mix, and the Cycle,
 * the plan, the Feed and the Game, none of them on screen, follow once the
 * reader leaves, after the choices still waiting are kept.
 *
 * Following reads every eligible Entry again on the JS thread, so a reader
 * going to another tab sees it drawn first: on a tap of «Стрічка» the
 * following held the Feed's first frame, a micro-freeze (owner, 06.12). The
 * app going to the background follows at once, as nothing is drawn then.
 */
export function useOnChosenMix(): void {
  const { chosenMix } = useComposition();
  const inForeground = useInForeground();
  useFocusEffect(
    useCallback(() => {
      if (!inForeground) return undefined;
      const leave = chosenMix.enter();
      return () => {
        if (!inForegroundNow()) {
          void leave();
          return;
        }
        setTimeout(() => {
          void leave();
        }, FOLLOW_AFTER_LEAVING_MS);
      };
    }, [chosenMix, inForeground]),
  );
}

/** How long the screen the reader goes to has to draw before the Mix is followed. */
const FOLLOW_AFTER_LEAVING_MS = 300;
