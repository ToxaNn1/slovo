import type { Idiom } from '@slovo/contracts';

import type { AskableEntry } from '../entries/entries';
import type { Random } from '../ports';
import { byEnding, lengthsFit, nearlySame, pickOptions, poolFirst } from './distractors';
import type { GameMode, RoundOption } from './game-mode';

/** A Definition's first word in lower case, a rough sign of its grammatical class. */
const firstWordOf = (text: string): string =>
  (/[\p{L}\p{M}]+/u.exec(text)?.[0] ?? '').toLowerCase();

const optionOf = (text: string): RoundOption => ({ text, stressedVowels: [] });

/** An idiom proper or a proverb: a place name never plays, its meaning being its story. */
export const playsIdiomMeaning = (idiom: Idiom): boolean => idiom.idiomType !== 'placeName';

/**
 * The order Idiom Meaning reads other Idioms in for an answer's Distractors:
 * of the answer's Idiom Type first, then by how much of the last three letters
 * the first word of their primary Definition shares with the answer's, random
 * within a tier. `others` are the Idioms that may be offered.
 */
export function idiomDistractorOrder(
  answer: Idiom,
  others: readonly Idiom[],
  random: Random,
): Iterable<Idiom> {
  return byEnding(
    others,
    firstWordOf(answer.primaryDefinition),
    ({ primaryDefinition }) => firstWordOf(primaryDefinition),
    random,
    ({ idiomType }) => (idiomType === answer.idiomType ? 0 : 1),
  );
}

/**
 * «Фразеологізми», the Core's Idiom meaning mode, on while the
 * Edition turns Idioms on: a Round shows an idiom's or a proverb's expression
 * and four meanings, its primary Definition among them, asked by its
 * meaning (`labelKind` `meaning`). The three
 * Distractors are the primary Definitions of other eligible Idioms that
 * play, of the same Idiom Type first, then, so a reader can't reject one
 * by its form, those whose first word shares the most of the last three
 * letters of the right Definition's first word (in lower case), random within
 * a tier; never one of this Idiom's own
 * Definitions, no two options alike; only when nothing else is left, a
 * meaning that reads as another option's (`nearlySame`) or whose length
 * stands out against the right one's (`lengthsFit`). An Idiom with a
 * Distractor pool takes them from the pool first, at random (see
 * `poolFirst`, ADR 0232). A place name is never asked or offered.
 * Its sheet shows the primary Definition and the Idiom's first Example, if it
 * has one.
 */
export const idiomMeaningMode: GameMode = {
  id: 'idiom-meaning',
  group: 'meaning',
  entryKind: 'idiom',
  isOn: (edition) => edition.isFeatureEnabled('gameIdiomMeaning'),
  buildRound({ answer, eligible, random, comparison }) {
    if (answer.kind !== 'idiom' || !playsIdiomMeaning(answer)) return undefined;
    const right = answer.primaryDefinition;
    const keyOf = (text: string) => comparison.key(text, 'definition');
    const offered = (entry: AskableEntry): entry is Idiom =>
      entry.kind === 'idiom' && entry.id !== answer.id && playsIdiomMeaning(entry);
    const ranked = idiomDistractorOrder(answer, eligible.filter(offered), random);
    const order = poolFirst(answer, eligible, offered, ranked, random);
    const picked = pickOptions(
      answer,
      order,
      {
        keyOf: ({ primaryDefinition }) => keyOf(primaryDefinition),
        taken: answer.extraDefinitions.map(keyOf),
        // Two meanings that read as one, or one whose length gives the right one away (QA 10.12).
        shunned: ({ primaryDefinition }, chosen) =>
          !lengthsFit(right, primaryDefinition) ||
          [right, ...chosen.map((each) => each.primaryDefinition)].some((option) =>
            nearlySame(comparison, option, primaryDefinition),
          ),
      },
      random,
    );
    if (picked === undefined) return undefined;
    const { options, correct } = picked;
    return {
      form: 'pick',
      prompt: answer.expression,
      labelKind: 'meaning',
      options: options.map(({ primaryDefinition }) => optionOf(primaryDefinition)),
      keys: options.map(({ id }) => id),
      correct,
      sheet: { answer: optionOf(right), example: answer.examples[0] },
    };
  },
};
