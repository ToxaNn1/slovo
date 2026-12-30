import type { Gender, SynonymRowDominant, Word } from '@slovo/contracts';

import type { AskableEntry, LiveEntries } from '../entries/entries';
import { renderStress, stressedVowelsOf } from '../entries/stress';
import { keptPerEntry } from '../kept-per-entry';
import { shuffled } from '../shuffled';
import type { Random } from '../ports';
import type { TextComparison } from '../text/text-comparison';
import {
  distractorOrder,
  looksAlike,
  optionsOf,
  pickDistractors,
  poolFirst,
  ROUND_OPTIONS,
  sharesRoot,
} from './distractors';
import type { GameMode, RoundContent, RoundOption } from './game-mode';
import {
  areSynonyms,
  eligibleWordsOf,
  fitsDefinitionOf,
  picksAsk,
  synonymRound,
} from './guess-word';

/**
 * An option of «Синоніми», with no Stress: a synonym outside the content has
 * no known Stress, and options marked some and not others would give the
 * answer away.
 */
const plainOption = (text: string): RoundOption => ({ text, stressedVowels: [] });

const plainRowOption = ({ text }: SynonymRowDominant): RoundOption => plainOption(text);

/** Whether a word shares the other's root or looks like it, so that it reads as a hint. */
const kinBy = (comparison: TextComparison) => (one: string, other: string) =>
  sharesRoot(comparison, one, other) || looksAlike(comparison, one, other);

/** A synonym of one word: no space in it. */
const isOneWord = (text: string): boolean => text.trim() !== '' && !/\s/u.test(text.trim());

/** How many last letters of a noun its gender is read by when the content has no such noun. */
const GENDER_LETTERS = 3;

/**
 * What a list of live Entries tells of a synonym: its Words by their Lemma as
 * a typed answer, homonyms together; the words each of its Synonym Rows
 * holds, the dominant among them; and the gender a noun with an ending most
 * often has. Read once for the list, as every Round of a plan reads the same one.
 */
const lookupOf = keptPerEntry((comparison: TextComparison, entries: readonly AskableEntry[]) => {
  const byLemma = new Map<string, Word[]>();
  const rows: ReadonlySet<string>[] = [];
  const genders = new Map<string, Map<Gender, number>>();
  const keyOf = (text: string) => comparison.key(text, 'typedAnswer');
  for (const entry of entries) {
    if (entry.kind === 'synonymRow')
      rows.push(new Set([entry.dominant, ...entry.members].map(({ text }) => keyOf(text))));
    if (entry.kind !== 'word') continue;
    const key = keyOf(entry.lemma);
    byLemma.set(key, [...(byLemma.get(key) ?? []), entry]);
    if (entry.gender === undefined) continue;
    for (let letters = 1; letters <= GENDER_LETTERS; letters += 1) {
      const ending = key.slice(-letters);
      const ofEnding = genders.get(ending) ?? new Map<Gender, number>();
      genders.set(ending, ofEnding.set(entry.gender, (ofEnding.get(entry.gender) ?? 0) + 1));
    }
  }
  /** The gender most nouns that end like the text have, by the longest ending any shares with it. */
  const genderLike = (text: string): Gender | undefined => {
    const key = keyOf(text);
    for (let letters = GENDER_LETTERS; letters > 0; letters -= 1) {
      const ofEnding = [...(genders.get(key.slice(-letters)) ?? [])];
      if (ofEnding.length > 0)
        return ofEnding.reduce((most, each) => (each[1] > most[1] ? each : most))[0];
    }
    return undefined;
  };
  return { byLemma, rows, genderLike };
});

/**
 * The Word whose form the Distractors are ranked by: the asked one, in the
 * form of the right option, so that three Lemmas that end like the asked Word
 * never leave the right option the odd one out. A noun outside the content
 * takes the gender most nouns that end like it have.
 */
function formOf(
  answer: Word,
  right: string,
  known: Word | undefined,
  genderLike: (text: string) => Gender | undefined,
): Word {
  const { gender: _, ...genderless } = answer;
  const gender = known?.gender ?? (answer.partOfSpeech === 'noun' ? genderLike(right) : undefined);
  return {
    ...genderless,
    lemma: right,
    ...(gender === undefined ? {} : { gender }),
    ...(known?.aspect === undefined ? {} : { aspect: known.aspect }),
  };
}

/**
 * Whether the three Distractors leave the right option the odd one out, so
 * that a reader finds it by its look: none of them ends in its letter or has
 * its gender (the number of a plural-only noun with it), or all three end in
 * one letter and it in another. The Distractor pool is made for the asked
 * Word, whose form its synonym need not share.
 */
function leavesOddOut(right: Word, distractors: readonly Word[]): boolean {
  if (distractors.length < ROUND_OPTIONS - 1) return false;
  const last = ({ lemma }: Word) => lemma.slice(-1);
  const endings = new Set(distractors.map(last));
  if (endings.has(last(right))) return false;
  return (
    endings.size === 1 ||
    right.gender === undefined ||
    distractors.every(({ gender }) => gender !== right.gender)
  );
}

/**
 * The Round that asks a Word by its Lemma for one of its synonyms (see
 * `synonymsMode`); nothing when it has no fit synonym or three Distractors
 * can't be found.
 */
function wordSynonymRound(
  answer: Word,
  eligible: readonly AskableEntry[],
  live: LiveEntries,
  random: Random,
  comparison: TextComparison,
): RoundContent | undefined {
  const keyOf = (text: string) => comparison.key(text, 'typedAnswer');
  const same = (one: string, other: string) => comparison.same(one, other, 'typedAnswer');
  const kin = kinBy(comparison);
  const lookups = live.map((entries) => lookupOf(comparison, entries));
  const wordsOf = (text: string) =>
    lookups.flatMap(({ byLemma }) => byLemma.get(keyOf(text)) ?? []);
  const ofItsKind = ({ partOfSpeech }: Word) => partOfSpeech === answer.partOfSpeech;
  const isName = (text: string) => comparison.lowerCase(text) !== text;
  const fit = answer.synonyms
    .map((synonym) => synonym.trim())
    .filter((synonym) => isOneWord(synonym) && !same(synonym, answer.lemma))
    .filter((synonym) => !kin(answer.lemma, synonym) && isName(synonym) === isName(answer.lemma))
    .filter((synonym) => {
      const words = wordsOf(synonym);
      return words.length === 0 || words.some(ofItsKind);
    });
  const [right] = shuffled(fit, random);
  if (right === undefined) return undefined;
  const { words } = eligibleWordsOf(comparison, eligible);
  const rightWords = wordsOf(right);
  // A Round shows Lemmas alone, so what fits a homonym reads as right too.
  const asked = [answer, ...wordsOf(answer.lemma)];
  // A Row that holds the Word or the right option puts its every word beside them.
  const rowMates = lookups
    .flatMap(({ rows }) => rows)
    .filter((row) => row.has(keyOf(answer.lemma)) || row.has(keyOf(right)));
  /** A Word a reader could rightly pick: the Word itself, the right option, or a synonym of either. */
  const unfit = (word: Word) =>
    same(word.lemma, answer.lemma) ||
    same(word.lemma, right) ||
    [word, ...wordsOf(word.lemma)].some(
      (homonym) =>
        asked.some((each) => fitsDefinitionOf(comparison, each, homonym)) ||
        homonym.synonyms.some((synonym) => same(synonym, right)) ||
        rightWords.some((each) => areSynonyms(comparison, each, homonym)),
    ) ||
    rowMates.some((row) => row.has(keyOf(word.lemma)));
  const form = formOf(answer, right, rightWords.find(ofItsKind), (text) =>
    lookups.map(({ genderLike }) => genderLike(text)).find((gender) => gender !== undefined),
  );
  const offers = function* () {
    const order = distractorOrder(form, words, random, comparison, unfit);
    const admits = (entry: AskableEntry): entry is Word => entry.kind === 'word' && !unfit(entry);
    for (const word of poolFirst(answer, eligible, admits, order, random))
      yield [{ key: keyOf(word.lemma), word }];
  };
  // A Lemma of the root of the Word, of the right option or of another option reads as a hint.
  const shunned = ({ word }: { word: Word }, picked: readonly { word: Word }[]) => {
    const others = picked.map((each) => each.word);
    return (
      leavesOddOut(form, [...others, word]) ||
      [answer, form, ...others].some(({ lemma }) => kin(lemma, word.lemma))
    );
  };
  const picked = pickDistractors(keyOf(right), offers(), {
    taken: [answer.lemma, ...answer.synonyms].map(keyOf),
    shunned,
  });
  const chosen = optionsOf(
    { lemma: right, id: answer.id },
    picked.map(({ word: { lemma, id } }) => ({ lemma, id })),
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
 * (обаполок, обапіл), of another part of speech in the content, or a name for
 * a common word. Beside it stand three Lemmas of other eligible Words of its
 * part of speech, its Distractor pool first (`poolFirst`), ranked by the form
 * of the right option (`formOf`); never the Word itself, one that fits its
 * Definition or a homonym's, or a synonym of it or of the right option, by
 * the lists of synonyms or by a Synonym Row that holds them both, whether or
 * not the reader keeps that Word or Row in the Mix (`live`). Only when nothing
 * else is left, a Lemma of the root of the Word, of the right option or of
 * another option, or a third that leaves the right option the odd one out
 * (`leavesOddOut`). A Word with no such synonym is never asked. A Synonym
 * Row's Round is that of «Вгадай слово» (`synonymRound`), its members of one
 * word alone, none of the dominant's root or like it. No option shows Stress
 * (`plainOption`). Its sheet shows the right option, and for a Word the Lemma
 * with its Stress and its first Example, if it has one.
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
  buildRound({ answer, eligible, live = [eligible], random, comparison }) {
    if (answer.kind === 'synonymRow') {
      const kin = kinBy(comparison);
      return synonymRound(answer, eligible, random, comparison, {
        optionOf: plainRowOption,
        offers: ({ text }) => isOneWord(text) && !kin(answer.dominant.text, text),
      });
    }
    if (answer.kind !== 'word' || !picksAsk(answer)) return undefined;
    return wordSynonymRound(answer, eligible, live, random, comparison);
  },
};
