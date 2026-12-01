import type { Idiom } from '@slovo/contracts';

import { ROUND_OPTIONS, type GameMode, type RoundOption } from './game-mode';
import { byFit, sharedEnding } from '../entries/form-fit';
import { shuffled } from '../shuffled';

/** How many last letters of a Definition's first word count towards its fit with the right one's. */
const ENDING_LETTERS = 3;

/** A Definition's first word in lower case, a rough sign of its grammatical class. */
const firstWordOf = (text: string): string =>
  (/[\p{L}\p{M}]+/u.exec(text)?.[0] ?? '').toLowerCase();

const optionOf = (text: string): RoundOption => ({ text, stressedVowels: [] });

/** An idiom proper or a proverb: a place name never plays, its meaning being its story. */
const plays = (idiom: Idiom): boolean => idiom.idiomType !== 'placeName';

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
 * Definitions, no two options alike. A place name is never asked or offered.
 * Its sheet shows the primary Definition and the Idiom's first Example, if it
 * has one.
 */
export const idiomMeaningMode: GameMode = {
  id: 'idiom-meaning',
  group: 'meaning',
  entryKind: 'idiom',
  isOn: (edition) => edition.isFeatureEnabled('gameIdiomMeaning'),
  buildRound({ answer, eligible, random, comparison }) {
    if (answer.kind !== 'idiom' || !plays(answer)) return undefined;
    const right = answer.primaryDefinition;
    const keyOf = (text: string) => comparison.key(text, 'definition');
    const taken = new Set([right, ...answer.extraDefinitions].map(keyOf));
    const others = eligible.filter(
      (entry): entry is Idiom => entry.kind === 'idiom' && entry.id !== answer.id && plays(entry),
    );
    const distractors: string[] = [];
    const ending = firstWordOf(right);
    const order = byFit(
      others,
      ({ idiomType, primaryDefinition }) =>
        (idiomType === answer.idiomType ? 0 : ENDING_LETTERS + 1) +
        ENDING_LETTERS -
        sharedEnding(ending, firstWordOf(primaryDefinition), ENDING_LETTERS),
      random,
    );
    for (const other of order) {
      if (distractors.length === ROUND_OPTIONS - 1) break;
      const text = other.primaryDefinition;
      if (taken.has(keyOf(text))) continue;
      taken.add(keyOf(text));
      distractors.push(text);
    }
    if (distractors.length < ROUND_OPTIONS - 1) return undefined;
    const options = shuffled([right, ...distractors], random);
    return {
      form: 'pick',
      prompt: answer.expression,
      labelKind: 'meaning',
      options: options.map(optionOf),
      correct: options.indexOf(right),
      sheet: { answer: optionOf(right), example: answer.examples[0] },
    };
  },
};
