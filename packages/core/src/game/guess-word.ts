import type {
  Entry,
  Example,
  Idiom,
  SynonymRow,
  SynonymRowDominant,
  Tip,
  Word,
} from '@slovo/contracts';

import {
  ROUND_OPTIONS,
  type GameMode,
  type RoundContent,
  type RoundOption,
  type TextRange,
} from './game-mode';
import { byFit, distractorOrder, ENDING_LETTERS, sharedEnding } from '../entries/form-fit';
import { shuffled } from '../shuffled';
import type { AskableEntry } from '../entries/entries';
import type { Random } from '../ports';
import { renderStress, stressedVowelsOf } from '../entries/stress';
import type { TextComparison } from '../text/text-comparison';

export { distractorOrder } from '../entries/form-fit';

/**
 * A Comparison Key of an Entry, worked out once for the comparison and the
 * Entry it was given for: every Round compares the answer with all eligible Entries.
 */
function keptPerEntry<E extends object, K extends object | string>(
  keyOf: (comparison: TextComparison, entry: E) => K,
) {
  const kept = new WeakMap<TextComparison, WeakMap<E, K>>();
  return (comparison: TextComparison, entry: E): K => {
    let keys = kept.get(comparison);
    if (keys === undefined) {
      keys = new WeakMap();
      kept.set(comparison, keys);
    }
    const found = keys.get(entry);
    if (found !== undefined) return found;
    const key = keyOf(comparison, entry);
    keys.set(entry, key);
    return key;
  };
}

/** A primary Definition as the reader tells it apart: its Comparison Key as a Definition. */
export const definitionOfEntry = keptPerEntry((comparison, entry: Word | Idiom) =>
  comparison.key(entry.primaryDefinition, 'definition'),
);

/** The Comparison Keys of an Entry's extra Definitions. */
const extraDefinitionsOf = keptPerEntry((comparison, entry: Word | Idiom) =>
  entry.extraDefinitions.map((text) => comparison.key(text, 'definition')),
);

/** Whether a Definition of the Entry, primary or extra, has the Comparison Key. */
const hasDefinition = (comparison: TextComparison, entry: Word | Idiom, definition: string) =>
  definitionOfEntry(comparison, entry) === definition ||
  extraDefinitionsOf(comparison, entry).includes(definition);

/** The Comparison Keys of a Word's Lemma and of its synonyms, as typed answers. */
const synonymKeysOf = keptPerEntry((comparison, word: Word) => ({
  lemma: comparison.key(word.lemma, 'typedAnswer'),
  synonyms: new Set(word.synonyms.map((synonym) => comparison.key(synonym, 'typedAnswer'))),
}));

/**
 * Whether the two Words are synonyms or near-synonyms: either lists the other,
 * or both list one Synonym, compared by Comparison Key.
 */
export const areSynonyms = (comparison: TextComparison, one: Word, other: Word) => {
  const oneKeys = synonymKeysOf(comparison, one);
  const otherKeys = synonymKeysOf(comparison, other);
  return (
    oneKeys.synonyms.has(otherKeys.lemma) ||
    otherKeys.synonyms.has(oneKeys.lemma) ||
    [...oneKeys.synonyms].some((synonym) => otherKeys.synonyms.has(synonym))
  );
};

/**
 * Whether the other Word fits the primary Definition of the Word too, so a
 * reader could rightly pick it: one of its Definitions is that one, or the
 * two are synonyms or share a Synonym (see `areSynonyms`).
 */
export const fitsDefinitionOf = (comparison: TextComparison, word: Word, other: Word) =>
  hasDefinition(comparison, other, definitionOfEntry(comparison, word)) ||
  areSynonyms(comparison, word, other);

/** A Word's option, its Lemma with Stress; homonyms share a Lemma, so they never meet in a Round. */
const wordOptions = {
  optionOf: (word: Word): RoundOption => ({
    text: renderStress(word),
    stressedVowels: stressedVowelsOf(word),
  }),
  keyOf: ({ lemma }: Word) => lemma,
};

/** An idiom's option, its expression, which carries no Stress. */
const idiomOptions = {
  optionOf: ({ expression }: Idiom): RoundOption => ({ text: expression, stressedVowels: [] }),
  keyOf: ({ expression }: Idiom) => expression,
};

/** An idiom proper: a place name never plays. */
const isIdiomProper = (entry: Entry): entry is Idiom =>
  entry.kind === 'idiom' && entry.idiomType === 'idiom';

/** The Rounds of a Game that ask a Word in an Example with a gap, when one has its Lemma (spec #772, L10). */
const GAP_ROUNDS = { first: 6, last: 10 };

/**
 * The first Round of a Game that asks a Word's Definition for the Word typed
 * (spec #772, L10), unless another eligible Word has the same Definition.
 */
const FIRST_TYPED_ROUND = 11;

/**
 * The Round that asks the Word's primary Definition for the Word typed, with
 * no blanks; its sheet shows the Lemma with its Stress and its first Example,
 * if it has one.
 */
const typedRound = (word: Word): RoundContent => ({
  form: 'typed',
  prompt: word.primaryDefinition,
  expected: word.lemma,
  sheet: { answer: wordOptions.optionOf(word), example: word.examples[0] },
});

/** What stands for the Lemma in an Example with a gap. */
const GAP = '…';

/**
 * The first Example of the Word with its Lemma as written once, which a gap
 * takes the place of, for a Round from `GAP_ROUNDS.first` to `GAP_ROUNDS.last`;
 * nothing in another Round or without such an Example.
 */
function gapIn(
  word: Word,
  round: number,
  comparison: TextComparison,
): { prompt: string; highlight: TextRange; example: Example } | undefined {
  if (round < GAP_ROUNDS.first || round > GAP_ROUNDS.last) return undefined;
  for (const example of word.examples) {
    const { text } = example;
    const found = comparison.find(text, word.lemma, { wholeWord: true });
    if (found === undefined) continue;
    // The Lemma once more after the gap would show the answer.
    if (comparison.find(text.slice(found.end), word.lemma, { wholeWord: true })) continue;
    return {
      prompt: `${text.slice(0, found.start)}${GAP}${text.slice(found.end)}`,
      highlight: { start: found.start, end: found.start + GAP.length },
      example,
    };
  }
  return undefined;
}

/**
 * The Round that asks the answer's primary Definition, or the Example with a
 * gap given, with three Distractors from the candidates, best first, no two
 * options with the same `keyOf`; nothing when fewer than three are left.
 */
function roundOf<T extends Word | Idiom>(
  answer: T,
  candidates: readonly T[],
  { optionOf, keyOf }: { optionOf: (entry: T) => RoundOption; keyOf: (entry: T) => string },
  random: Random,
  gap?: ReturnType<typeof gapIn>,
): RoundContent | undefined {
  const distractors: T[] = [];
  const keys = new Set([keyOf(answer)]);
  for (const candidate of candidates) {
    if (distractors.length === ROUND_OPTIONS - 1) break;
    if (keys.has(keyOf(candidate))) continue;
    keys.add(keyOf(candidate));
    distractors.push(candidate);
  }
  if (distractors.length < ROUND_OPTIONS - 1) return undefined;
  const options = shuffled([answer, ...distractors], random);
  return {
    form: 'pick',
    prompt: gap?.prompt ?? answer.primaryDefinition,
    ...(gap === undefined
      ? {}
      : { highlight: gap.highlight, gap: gap.highlight, labelKind: 'gap' as const }),
    options: options.map(optionOf),
    correct: options.indexOf(answer),
    sheet: { answer: optionOf(answer), example: gap?.example ?? answer.examples[0] },
  };
}

/** How many Synonym Rows must be eligible for any of them to play (spec #730). */
const ROWS_TO_PLAY = 4;

/** A word of a Synonym Row as it reads: its text with its Stress. */
export const rowWordOption = ({ text, stress }: SynonymRowDominant): RoundOption => ({
  text: renderStress({ lemma: text, stress }),
  stressedVowels: stressedVowelsOf({ lemma: text, stress }),
});

/** A word of a Synonym Row as the reader tells it apart: its text without case, whatever its Stress. */
const rowTextOf = (comparison: TextComparison, { text }: SynonymRowDominant) =>
  comparison.key(text, 'definition');

/**
 * The Round that asks for a synonym of the row's dominant: one of its
 * members, drawn at random, is right, and the three Distractors are members
 * of three other rows, one of each, whose text is not in the row asked, nor
 * another option's. Rows carry no part of speech, so a reader can't reject a
 * Distractor by its form: from each row it offers the member whose text
 * shares the most of the right member's last three letters (in lower case),
 * and the rows whose best member fits best first, random within a tier.
 * Nothing with fewer than `ROWS_TO_PLAY` eligible rows, or fewer than three
 * such members.
 */
function synonymRound(
  answer: SynonymRow,
  eligible: readonly AskableEntry[],
  random: Random,
  comparison: TextComparison,
): RoundContent | undefined {
  const textOf = (word: SynonymRowDominant) => rowTextOf(comparison, word);
  const others = eligible.filter(
    (entry): entry is SynonymRow => entry.kind === 'synonymRow' && entry.id !== answer.id,
  );
  if (others.length + 1 < ROWS_TO_PLAY) return undefined;
  const [right] = shuffled(answer.members, random);
  if (right === undefined) return undefined;
  const ending = right.text.toLowerCase();
  const fitOf = (member: SynonymRowDominant) =>
    sharedEnding(ending, member.text.toLowerCase(), ENDING_LETTERS);
  const taken = new Set([answer.dominant, ...answer.members].map(textOf));
  /** The row's members not yet taken, the best fit first, random within a tier. */
  const freeOf = (row: SynonymRow) =>
    byFit(
      row.members.filter((each) => !taken.has(textOf(each))),
      (member) => ENDING_LETTERS - fitOf(member),
      random,
    );
  const rows = byFit(
    others,
    (row) => {
      const [best] = freeOf(row);
      return best === undefined ? ENDING_LETTERS + 1 : ENDING_LETTERS - fitOf(best);
    },
    random,
  );
  const distractors: SynonymRowDominant[] = [];
  for (const row of rows) {
    if (distractors.length === ROUND_OPTIONS - 1) break;
    const [member] = freeOf(row);
    if (member === undefined) continue;
    taken.add(textOf(member));
    distractors.push(member);
  }
  if (distractors.length < ROUND_OPTIONS - 1) return undefined;
  const options = shuffled([right, ...distractors], random);
  return {
    form: 'pick',
    prompt: rowWordOption(answer.dominant).text,
    labelKind: 'synonymRow',
    options: options.map(rowWordOption),
    correct: options.indexOf(right),
    sheet: { answer: rowWordOption(right), example: answer.example },
  };
}

/** An answer to a Tip's own question, which carries no Stress. */
const tipAnswerOption = (text: string): RoundOption => ({ text, stressedVowels: [] });

/**
 * The Round that is the Tip's own question: its prompt, and its right answer
 * and three wrong ones in a random order (spec #730).
 */
function tipRound({ gameQuestion, example }: Tip, random: Random): RoundContent {
  const { prompt, rightAnswer, wrongAnswers } = gameQuestion;
  const options = shuffled([rightAnswer, ...wrongAnswers], random);
  return {
    form: 'pick',
    prompt,
    labelKind: 'tip',
    options: options.map(tipAnswerOption),
    correct: options.indexOf(rightAnswer),
    sheet: { answer: tipAnswerOption(rightAnswer), example },
  };
}

/**
 * «Вгадай слово», the Core's Definition → Word mode, which asks about idioms
 * too. A Round shows the answer's primary Definition and four
 * options, none with the answer's primary Definition among its Definitions,
 * primary or extra, and no Word a synonym of the answer, so the prompt fits one
 * option only. In Rounds 6–10 a Word's Round shows instead its first Example
 * with the Lemma as written once, a gap in its place, which the Round marks; a
 * Word with no such Example is asked by its Definition. From Round
 * 11 a Word's Round asks its Definition for the Word typed, compared by its
 * Comparison Key as a typed answer, and its sheet shows the Lemma with its Stress; a
 * Word whose Definition another eligible Word shares is asked by a pick
 * instead, so the Round keeps one right answer. A pick of a Word offers four
 * Lemmas with their Stress, the three Distractors of the answer's part of
 * speech only, its gender first, then those that end most like it (see
 * `distractorOrder`), no two with the same Lemma, so homonyms never share a Round. An idiom's Round offers four idioms, the
 * three Distractors drawn at random from the other idioms; a place name is
 * never asked or offered. Its sheet shows the answer and its first Example,
 * if it has one. It asks about Synonym Rows too, with no quota, only while at
 * least 4 are eligible: a row's Round shows its dominant with its Stress, for
 * the screen to ask «Що є синонімом до „{домінанта}“?», and offers one member
 * of the row and three members of other rows that end most like it (see `synonymRound`); its sheet
 * shows that member and the row's Example, if it has one. It asks about Tips
 * too, with no quota: a Tip's Round is its own question (see `tipRound`); its
 * sheet shows the right answer and the Tip's Example, if it has one.
 */
export const guessWord: GameMode = {
  id: 'guess-word',
  group: 'lead',
  entryKind: 'word',
  alsoAsks: ['idiom', 'synonymRow', 'tip'],
  isOn: (edition) => edition.isFeatureEnabled('gameGuessWord'),
  buildRound({ answer, eligible, round, random, comparison }) {
    const definitionOf = (entry: Word | Idiom) => definitionOfEntry(comparison, entry);
    if (answer.kind === 'word') {
      const definition = definitionOf(answer);
      const words = eligible.filter((entry): entry is Word => entry.kind === 'word');
      const others = words.filter((entry) => !fitsDefinitionOf(comparison, answer, entry));
      const sharesDefinition = words.some(
        (entry) => entry.id !== answer.id && definitionOf(entry) === definition,
      );
      if (round >= FIRST_TYPED_ROUND && !sharesDefinition) return typedRound(answer);
      const order = distractorOrder(answer, others, random, comparison);
      return roundOf(answer, order, wordOptions, random, gapIn(answer, round, comparison));
    }
    if (answer.kind === 'synonymRow') return synonymRound(answer, eligible, random, comparison);
    if (answer.kind === 'tip') return tipRound(answer, random);
    if (!isIdiomProper(answer)) return undefined;
    const definition = definitionOf(answer);
    const others = eligible.filter(
      (entry): entry is Idiom =>
        isIdiomProper(entry) && !hasDefinition(comparison, entry, definition),
    );
    return roundOf(answer, shuffled(others, random), idiomOptions, random);
  },
};
