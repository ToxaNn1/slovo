import { definitionAmongSeveral } from '../entries/definition-among-several';
import type { GameMode } from './game-mode';
import { gapIn, lemmaPickRound, picksAsk } from './guess-word';
import { asksWordMeaning } from './word-meaning';

/**
 * «Встав слово», the Core's Example → Word mode: every Round shows the Word's
 * first Example with its Lemma as written once, a gap in its place (`gapIn`),
 * and under it the Word's Short Definition, or its primary one without, so
 * that one option alone fits the sentence; four Lemmas with their Stress are
 * offered as in a gap Round of «Вгадай слово» (`lemmaPickRound`). It never
 * asks a Word with no such Example, nor one whose shown Definition holds its
 * Lemma or its root (`asksWordMeaning`), which would give it away.
 */
export const fillGapMode: GameMode = {
  id: 'fill-gap',
  group: 'meaning',
  presentation: { questionFace: 'text' },
  entryKind: 'word',
  isOn: (edition) => edition.isFeatureEnabled('gameFillGap'),
  asks: (entry) => entry.kind === 'word' && picksAsk(entry) && entry.examples.length > 0,
  buildRound({ answer, eligible, random, comparison }) {
    if (answer.kind !== 'word' || !asksWordMeaning(answer, comparison)) return undefined;
    const gap = gapIn(answer, comparison);
    if (gap === undefined) return undefined;
    const round = lemmaPickRound({ answer, eligible, random, comparison, gap });
    return round && { ...round, definition: definitionAmongSeveral(answer) };
  },
};
