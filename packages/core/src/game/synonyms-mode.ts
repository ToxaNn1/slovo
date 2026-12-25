import type { SynonymRow, SynonymRowDominant, Word } from '@slovo/contracts';

import type { AskableEntry } from '../entries/entries';
import { renderStress, stressedVowelsOf } from '../entries/stress';
import { shuffled } from '../shuffled';
import type { Random } from '../ports';
import type { TextComparison } from '../text/text-comparison';
import {
  distractorOrder,
  looksAlike,
  optionsOf,
  pickDistractors,
  poolFirst,
  sharesRoot,
} from './distractors';
import type { GameMode, RoundContent, RoundOption } from './game-mode';
import { areSynonyms, fitsDefinitionOf, picksAsk, synonymRound } from './guess-word';

/**
 * An option of «Синоніми», with no Stress: a synonym outside the content has
 * no known Stress, and options marked some and not others would give the
 * answer away.
 */
const plainOption = (text: string): RoundOption => ({ text, stressedVowels: [] });

const plainRowOption = ({ text }: SynonymRowDominant): RoundOption => plainOption(text);

/** A synonym of one word: no space in it. */
const isOneWord = (text: string): boolean => text.trim() !== '' && !/\s/u.test(text.trim());

/** The words each eligible Synonym Row holds, its dominant among them. */
const rowWordsOf = (eligible: readonly AskableEntry[]): (readonly string[])[] =>
  eligible
    .filter((entry): entry is SynonymRow => entry.kind === 'synonymRow')
    .map(({ dominant, members }) => [dominant, ...members].map(({ text }) => text));

/**
 * The Round that asks a Word by its Lemma for one of its synonyms (see
 * `synonymsMode`); nothing when it has no fit synonym or three Distractors
 * can't be found.
 */
function wordSynonymRound(
  answer: Word,
  eligible: readonly AskableEntry[],
  random: Random,
  comparison: TextComparison,
): RoundContent | undefined {
  const same = (one: string, other: string) => comparison.same(one, other, 'typedAnswer');
  const kin = (one: string, other: string) =>
    sharesRoot(comparison, one, other) || looksAlike(comparison, one, other);
  const fit = answer.synonyms
    .map((synonym) => synonym.trim())
    .filter((synonym) => isOneWord(synonym) && !same(synonym, answer.lemma))
    .filter((synonym) => !kin(answer.lemma, synonym));
  const [right] = shuffled(fit, random);
  if (right === undefined) return undefined;
  const words = eligible.filter((entry): entry is Word => entry.kind === 'word');
  const rightWords = words.filter(({ lemma }) => same(lemma, right));
  // A Row that holds the Word or the right option puts its every word beside them.
  const rowMates = rowWordsOf(eligible).filter((row) =>
    row.some((text) => same(text, answer.lemma) || same(text, right)),
  );
  /** A Word a reader could rightly pick: the Word itself, the right option, or a synonym of either. */
  const unfit = (word: Word) =>
    same(word.lemma, answer.lemma) ||
    same(word.lemma, right) ||
    fitsDefinitionOf(comparison, answer, word) ||
    word.synonyms.some((synonym) => same(synonym, right)) ||
    rightWords.some((each) => areSynonyms(comparison, each, word)) ||
    rowMates.some((row) => row.some((text) => same(text, word.lemma)));
  const keyOf = (text: string) => comparison.key(text, 'typedAnswer');
  const offers = function* () {
    const order = distractorOrder(answer, words, random, comparison, unfit);
    const admits = (entry: AskableEntry): entry is Word => entry.kind === 'word' && !unfit(entry);
    for (const other of poolFirst(answer, eligible, admits, order, random))
      yield [{ key: keyOf(other.lemma), lemma: other.lemma, id: other.id }];
  };
  // A Lemma of the root of the Word, of the right option or of another option reads as a hint.
  const shunned = (offer: { lemma: string }, picked: readonly { lemma: string }[]) =>
    [answer.lemma, right, ...picked.map(({ lemma }) => lemma)].some((text) =>
      kin(text, offer.lemma),
    );
  const picked = pickDistractors(keyOf(right), offers(), {
    taken: [answer.lemma, ...answer.synonyms].map(keyOf),
    shunned,
  });
  const chosen = optionsOf(
    { lemma: right, id: answer.id },
    picked.map(({ lemma, id }) => ({ lemma, id })),
    random,
  );
  if (chosen === undefined) return undefined;
  const { options, correct } = chosen;
  return {
    form: 'pick',
    prompt: renderStress(answer),
    labelKind: 'synonymRow',
    options: options.map(({ lemma }) => plainOption(lemma)),
    keys: options.map(({ id }) => id),
    correct,
    sheet: {
      answer: plainOption(right),
      example: answer.examples[0],
      asked: { text: renderStress(answer), stressedVowels: stressedVowelsOf(answer) },
    },
  };
}

/**
 * «Синоніми», the Core's Word → synonym mode, which asks Synonym Rows too, in
 * turns with Words. A Word's Round shows its Lemma with its Stress, for the
 * screen to ask «Яке слово — синонім до „{слово}“?», and offers one of its
 * synonyms of one word, drawn at random, never one of its root or like it
 * (обаполок, обапіл), and three Lemmas of other eligible Words of its part of
 * speech, its Distractor pool first (`poolFirst`), ranked as `distractorOrder`
 * ranks them; never the Word itself, one that fits its Definition, a synonym
 * of it or of the right option, by their lists of synonyms or by a Synonym
 * Row that holds them both; only when nothing else is left, a Lemma of the
 * root of the Word, of the right option or of another option. A Word with no
 * such synonym is never asked. A Synonym Row's Round is that of «Вгадай
 * слово» (`synonymRound`). No option shows Stress (`plainOption`). Its sheet
 * shows the right option, and for a Word the Lemma with its Stress and its
 * first Example, if it has one.
 */
export const synonymsMode: GameMode = {
  id: 'synonyms',
  group: 'meaning',
  entryKind: 'word',
  alsoAsks: ['synonymRow'],
  takesTurns: true,
  isOn: (edition) => edition.isFeatureEnabled('gameSynonyms'),
  asks: (entry) =>
    entry.kind === 'synonymRow' ||
    (entry.kind === 'word' && picksAsk(entry) && entry.synonyms.some(isOneWord)),
  buildRound({ answer, eligible, random, comparison }) {
    if (answer.kind === 'synonymRow')
      return synonymRound(answer, eligible, random, comparison, plainRowOption);
    if (answer.kind !== 'word' || !picksAsk(answer)) return undefined;
    return wordSynonymRound(answer, eligible, random, comparison);
  },
};
