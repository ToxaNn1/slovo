import type { WidgetSnapshot, Word } from '@slovo/contracts';

import { definitionAmongSeveral } from '../entries/definition-among-several';
import { buildEntryRow } from '../entries/entry-row';
import { ofGames } from '../entries/in-games';
import { withoutStress } from '../entries/stress';
import { guessWordOptions } from '../game/word-game-options';
import type { Random } from '../ports';
import { shuffled } from '../shuffled';
import type { TextComparison } from '../text/text-comparison';

/** How many questions of the Widget Quiz a Widget Snapshot carries; every write draws others. */
export const WIDGET_QUIZ_STOCK = 40;

/** How many Words the Distractors of a stock are drawn among, the asked Words included. */
const WIDGET_QUIZ_OFFERED = 240;

type WidgetQuizQuestion = NonNullable<WidgetSnapshot['quiz']>[number];

/**
 * The stock of the Widget Quiz: at most `WIDGET_QUIZ_STOCK` questions, each
 * of a Word the snapshot shows that the games may use, with the Definition
 * the Due Quiz shows and, beside the Word, the 3 Distractor Lemmas «Вгадай
 * слово» would draw among `WIDGET_QUIZ_OFFERED` of the Words the snapshot shows, the
 * Word's Distractor pool first (ADR 0232), shuffled. A Word
 * with fewer than 3 is not asked.
 */
export function widgetQuizOf({
  words,
  shown,
  comparison,
  random,
}: {
  /** Every Eligible Word. */
  words: readonly Word[];
  /** Whether the snapshot shows the Entry of the id. */
  shown: (id: string) => boolean;
  /** The composition's, so what one stock read of a Word serves the next. */
  comparison: TextComparison;
  random: Random;
}): WidgetQuizQuestion[] {
  const inGames = ofGames(words);
  const byId = new Map(inGames.map((word) => [word.id, word]));
  // The Distractors come from a draw of the Words the snapshot shows and the
  // Word's own pool: an order among every Eligible Word takes seconds for the stock.
  const offered = shuffled(
    inGames.filter(({ id }) => shown(id)),
    random,
  ).slice(0, WIDGET_QUIZ_OFFERED);
  const offeredIds = new Set(offered.map(({ id }) => id));
  const quiz: WidgetQuizQuestion[] = [];
  for (const word of offered) {
    if (quiz.length === WIDGET_QUIZ_STOCK) break;
    const pool = (word.distractorIds ?? []).flatMap((id) => {
      const pooled = offeredIds.has(id) ? undefined : byId.get(id);
      return pooled === undefined ? [] : [pooled];
    });
    const eligible = pool.length === 0 ? offered : [...offered, ...pool];
    const distractors = guessWordOptions({ word, eligible, comparison, random });
    const headlineOf = (lemma: string) => {
      const other = eligible.find((each) => each.lemma === lemma);
      return other === undefined ? lemma : buildEntryRow(other).title;
    };
    const headline = buildEntryRow(word).title;
    const [first, second, third, fourth] = shuffled(
      [headline, ...distractors.map(headlineOf)],
      random,
    );
    if (first === undefined || second === undefined || third === undefined || fourth === undefined)
      continue;
    const options: WidgetQuizQuestion['options'] = [first, second, third, fourth];
    quiz.push({
      definition: definitionAmongSeveral(word),
      options,
      answer: options.indexOf(headline),
      voiceOver: [
        withoutStress(first),
        withoutStress(second),
        withoutStress(third),
        withoutStress(fourth),
      ],
      entryId: word.id,
    });
  }
  return quiz;
}
