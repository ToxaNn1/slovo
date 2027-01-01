import type {
  Entry,
  Example,
  Idiom,
  PartOfSpeech,
  SynonymRow,
  SynonymRowDominant,
  Tip,
  Word,
} from '@slovo/contracts';

import {
  byEnding,
  distractorOrder,
  holdsRootOf,
  nearlySame,
  optionsOf,
  ownDistractorKey,
  pickDistractors,
  pickOptions,
  looksAlike,
  poolFirst,
  sharedEnding,
  sharesRoot,
} from './distractors';
import {
  type GameMode,
  type RoundContent,
  type RoundInput,
  type RoundOption,
  type TextRange,
} from './game-mode';
import { keptPerEntry } from '../kept-per-entry';
import { shuffled } from '../shuffled';
import type { AskableEntry } from '../entries/entries';
import type { Random } from '../ports';
import { renderStress, stressedVowelsOf } from '../entries/stress';
import type { TextComparison } from '../text/text-comparison';

/**
 * A primary Definition as the reader tells it apart: its Comparison Key as a
 * Definition. Kept apart from the whole reading, as a typed Round reads it of
 * every eligible Word, and nothing else of them.
 */
export const definitionOfEntry = keptPerEntry(
  (comparison: TextComparison, entry: Word | Idiom): string =>
    comparison.key(entry.primaryDefinition, 'definition'),
);

/**
 * What a Round reads of a Word or an idiom, as Comparison Keys: its primary
 * Definition, its extra ones, and, of a Word, its Lemma and its synonyms as
 * typed answers.
 */
const readingOf = keptPerEntry((comparison: TextComparison, entry: Word | Idiom) => ({
  definition: definitionOfEntry(comparison, entry),
  extraDefinitions: entry.extraDefinitions.map((text) => comparison.key(text, 'definition')),
  lemma: entry.kind === 'word' ? comparison.key(entry.lemma, 'typedAnswer') : '',
  synonyms: new Set(
    entry.kind === 'word'
      ? entry.synonyms.map((synonym) => comparison.key(synonym, 'typedAnswer'))
      : [],
  ),
}));

type Reading = ReturnType<typeof readingOf>;

/** Whether a Definition of the Entry, primary or extra, has the Comparison Key. */
const hasDefinition = ({ definition, extraDefinitions }: Reading, key: string) =>
  definition === key || extraDefinitions.includes(key);

/** Whether either Word lists the other, or both list one Synonym, by their readings. */
const readAsSynonyms = (one: Reading, other: Reading) => {
  if (one.synonyms.has(other.lemma) || other.synonyms.has(one.lemma)) return true;
  for (const synonym of one.synonyms) if (other.synonyms.has(synonym)) return true;
  return false;
};

/**
 * Whether the two Words are synonyms or near-synonyms: either lists the other,
 * or both list one Synonym, compared by Comparison Key.
 */
export const areSynonyms = (comparison: TextComparison, one: Word, other: Word) =>
  readAsSynonyms(readingOf(comparison, one), readingOf(comparison, other));

/** Whether the other Word fits where the Word stands, by their readings (see `fitsDefinitionOf`). */
const readAsFitting = (word: Reading, other: Reading) =>
  hasDefinition(other, word.definition) || readAsSynonyms(word, other);

/**
 * Whether the other Word fits the primary Definition of the Word too, so a
 * reader could rightly pick it: one of its Definitions is that one, or the
 * two are synonyms or share a Synonym (see `areSynonyms`).
 */
export const fitsDefinitionOf = (comparison: TextComparison, word: Word, other: Word) =>
  readAsFitting(readingOf(comparison, word), readingOf(comparison, other));

/**
 * The eligible Words, and whether another of them than a Word has its
 * primary Definition: read once for the list, as every Round of a plan is
 * built over the same eligible Entries, so a Round never walks them all.
 */
export const eligibleWordsOf = keptPerEntry(
  (comparison: TextComparison, eligible: readonly AskableEntry[]) => {
    const words = eligible.filter((entry): entry is Word => entry.kind === 'word');
    /** The one Word with each primary Definition, or that several have it; read on the first typed Round. */
    let byDefinition: Map<string, Word | 'several'> | undefined;
    function sharesDefinition(answer: Word): boolean {
      if (byDefinition === undefined) {
        byDefinition = new Map();
        for (const word of words) {
          const definition = definitionOfEntry(comparison, word);
          byDefinition.set(definition, byDefinition.has(definition) ? 'several' : word);
        }
      }
      const has = byDefinition.get(definitionOfEntry(comparison, answer));
      return has === 'several' || (has !== undefined && has.id !== answer.id);
    }
    return { words, sharesDefinition };
  },
);

/**
 * The parts of speech whose Words a pick asks: the open classes. A pronoun,
 * numeral, preposition, conjunction, particle or interjection («дастьбі») has
 * too few Words of its part of speech to make Distractors of (QA 10.12).
 */
const ASKED_PARTS_OF_SPEECH: ReadonlySet<PartOfSpeech> = new Set([
  'noun',
  'verb',
  'adjective',
  'adverb',
]);

/** Whether a pick of Words asks the Word: one of an open class (`ASKED_PARTS_OF_SPEECH`). */
export const picksAsk = (word: Word): boolean => ASKED_PARTS_OF_SPEECH.has(word.partOfSpeech);

/** Whether a mode of Definition picks asks the Entry: never a Word of a closed class (see `picksAsk`). */
export const definitionPicksAsk = (entry: AskableEntry): boolean =>
  entry.kind !== 'word' || picksAsk(entry);

/** A Word's option, its Lemma with Stress; homonyms share a Lemma, so they never meet in a Round. */
const wordOptions = {
  optionOf: (word: Word): RoundOption => ({
    text: renderStress(word),
    stressedVowels: stressedVowelsOf(word),
  }),
  keyOf: ({ lemma }: Word) => lemma,
};

/**
 * An idiom's option, its expression opening with a capital, which carries no
 * Stress: the content writes some in lower case, and the one option that
 * opens in another case gives the answer away (QA 10.12).
 */
const idiomOptionsOf = (comparison: TextComparison) => ({
  optionOf: ({ expression }: Idiom): RoundOption => ({
    text: comparison.upperCase(expression.charAt(0)) + expression.slice(1),
    stressedVowels: [],
  }),
  keyOf: ({ expression }: Idiom) => expression,
});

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

/** An Example of a Word with a gap where its Lemma stands, the gap marked. */
export interface ExampleGap {
  readonly prompt: string;
  readonly highlight: TextRange;
  readonly example: Example;
}

/**
 * The first Example of the Word with its Lemma as written once, which a gap
 * takes the place of, and in which no other word of its root stands
 * (`holdsRootOf`); nothing without such an Example.
 */
export function gapIn(word: Word, comparison: TextComparison): ExampleGap | undefined {
  for (const example of word.examples) {
    const { text } = example;
    const found = comparison.find(text, word.lemma, { wholeWord: true });
    if (found === undefined) continue;
    // The Lemma once more, or another word of its root, would show the answer (QA 10.12).
    const rest = `${text.slice(0, found.start)} ${text.slice(found.end)}`;
    if (holdsRootOf(comparison, rest, word.lemma)) continue;
    // The gap's own dots end the sentence: a period after them would read as a fourth (QA 10.12).
    const after = text.slice(found.end).replace(/^\.(?!\.)/u, '');
    return {
      prompt: `${text.slice(0, found.start)}${GAP}${after}`,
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
  candidates: Iterable<T>,
  { optionOf, keyOf }: { optionOf: (entry: T) => RoundOption; keyOf: (entry: T) => string },
  random: Random,
  {
    gap,
    shunned,
  }: {
    readonly gap?: ExampleGap;
    readonly shunned?: (candidate: T, picked: readonly T[]) => boolean;
  } = {},
): RoundContent | undefined {
  const picked = pickOptions(
    answer,
    candidates,
    { keyOf, ...(shunned === undefined ? {} : { shunned }) },
    random,
  );
  if (picked === undefined) return undefined;
  const { options, correct } = picked;
  return {
    form: 'pick',
    prompt: gap?.prompt ?? answer.primaryDefinition,
    ...(gap === undefined
      ? {}
      : { highlight: gap.highlight, gap: gap.highlight, labelKind: 'gap' as const }),
    options: options.map(optionOf),
    keys: options.map(({ id }) => id),
    correct,
    sheet: { answer: optionOf(answer), example: gap?.example ?? answer.examples[0] },
  };
}

/**
 * The pick Round of «Вгадай слово» that asks the Word by its primary
 * Definition, or by the Example with a gap given, and offers four Lemmas with
 * their Stress (see `guessWord`): the three Distractors of its part of
 * speech, its Distractor pool first, never one that fits where it stands;
 * only when nothing else is left, one of its root or like it, of another
 * option's or of the sentence asked. Nothing when three can't be found.
 */
export function lemmaPickRound({
  answer,
  eligible,
  random,
  comparison,
  gap,
}: {
  answer: Word;
  eligible: readonly AskableEntry[];
  random: Random;
  comparison: TextComparison;
  gap: ExampleGap | undefined;
}): RoundContent | undefined {
  const { words } = eligibleWordsOf(comparison, eligible);
  const asked = readingOf(comparison, answer);
  // A Word that fits where the answer stands, itself too, is no Distractor.
  const fits = (word: Word) => readAsFitting(asked, readingOf(comparison, word));
  const order = poolFirst(
    answer,
    eligible,
    (entry): entry is Word => entry.kind === 'word' && !fits(entry),
    distractorOrder(answer, words, random, comparison, fits),
    random,
  );
  // A Lemma of the answer's root or like it, of another option's or of the sentence asked reads as a hint.
  const shunned = (other: Word, picked: readonly Word[]) =>
    [answer, ...picked].some(
      ({ lemma }) =>
        sharesRoot(comparison, lemma, other.lemma) || looksAlike(comparison, lemma, other.lemma),
    ) ||
    (gap !== undefined && holdsRootOf(comparison, gap.prompt, other.lemma));
  return roundOf(
    answer,
    order,
    wordOptions,
    random,
    gap === undefined ? { shunned } : { gap, shunned },
  );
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
 * The Round that asks for a synonym of the row's dominant, each option as
 * `optionOf` shows a word of a row, by default with its Stress
 * (`rowWordOption`): one of its members, drawn at random, is right, and the three Distractors are members
 * of three other rows, one of each, whose text is not in the row asked, nor
 * another option's. Rows carry no part of speech, so a reader can't reject a
 * Distractor by its form: from each row it offers the member whose text
 * shares the most of the right member's last three letters (in lower case),
 * and the rows whose best member fits best first, random within a tier.
 * Nothing with fewer than `ROWS_TO_PLAY` eligible rows, or fewer than three
 * such members.
 */
export function synonymRound(
  answer: SynonymRow,
  eligible: readonly AskableEntry[],
  random: Random,
  comparison: TextComparison,
  {
    optionOf = rowWordOption,
    offers = () => true,
  }: {
    readonly optionOf?: (word: SynonymRowDominant) => RoundOption;
    /** Whether the Round may offer the member, right or wrong; any when left out. */
    readonly offers?: (member: SynonymRowDominant) => boolean;
  } = {},
): RoundContent | undefined {
  const textOf = (word: SynonymRowDominant) => rowTextOf(comparison, word);
  const others = eligible.filter(
    (entry): entry is SynonymRow => entry.kind === 'synonymRow' && entry.id !== answer.id,
  );
  if (others.length + 1 < ROWS_TO_PLAY) return undefined;
  const [right] = shuffled(answer.members.filter(offers), random);
  if (right === undefined) return undefined;
  const ending = right.text.toLowerCase();
  const textOfMember = (member: SynonymRowDominant) => member.text.toLowerCase();
  const isFree = (member: SynonymRowDominant) => offers(member) && !taken.has(textOf(member));
  const taken = new Set([answer.dominant, ...answer.members].map(textOf));
  /** The row's members not yet taken, the best fit first, random within a tier. */
  const freeOf = (row: SynonymRow) => [
    ...byEnding(row.members.filter(isFree), ending, textOfMember, random),
  ];
  /** The text of a member of the row that fits as well as any: what ranks the row, drawing nothing, as every row is ranked. */
  const bestTextOf = (row: SynonymRow): string | undefined => {
    let best: { readonly text: string; readonly shared: number } | undefined;
    for (const member of row.members) {
      const text = textOfMember(member);
      const shared = sharedEnding(ending, text);
      if (shared > (best?.shared ?? -1) && isFree(member)) best = { text, shared };
    }
    return best?.text;
  };
  const rows = byEnding(others, ending, bestTextOf, random);
  /** Each row's free members; the first is the one a pick takes, so it is taken before the next row. */
  function* membersOf() {
    for (const row of rows) {
      const free = freeOf(row);
      yield free.map((member) => ({ key: textOf(member), member, rowId: row.id }));
      const [first] = free;
      if (first !== undefined) taken.add(textOf(first));
    }
  }
  const picked = pickDistractors(textOf(right), membersOf(), { taken });
  const distractors = picked.map(({ member, rowId }) => ({ member, rowId }));
  const chosen = optionsOf({ member: right, rowId: answer.id }, distractors, random);
  if (chosen === undefined) return undefined;
  const { options, correct } = chosen;
  return {
    form: 'pick',
    prompt: rowWordOption(answer.dominant).text,
    labelKind: 'synonymRow',
    options: options.map(({ member }) => optionOf(member)),
    keys: options.map(({ rowId }) => rowId),
    correct,
    sheet: { answer: rowWordOption(right), example: answer.example },
  };
}

/** An answer to a Tip's own question, which carries no Stress. */
const tipAnswerOption = (text: string): RoundOption => ({ text, stressedVowels: [] });

/**
 * The Round that is the Tip's own question: its prompt, and its right answer
 * and three wrong ones in a random order (spec #730).
 */
function tipRound({ id, gameQuestion, example }: Tip, random: Random): RoundContent {
  const { prompt, rightAnswer, wrongAnswers } = gameQuestion;
  const right = { text: rightAnswer, key: id };
  const options = shuffled(
    [right, ...wrongAnswers.map((text, index) => ({ text, key: ownDistractorKey(index) }))],
    random,
  );
  return {
    form: 'pick',
    prompt,
    labelKind: 'tip',
    options: options.map(({ text }) => tipAnswerOption(text)),
    keys: options.map(({ key }) => key),
    correct: options.indexOf(right),
    sheet: { answer: tipAnswerOption(rightAnswer), example },
  };
}

/**
 * The Round of «Вгадай слово» about the answer, as the Game's Round `round`
 * (see `guessWord`), for the modes that ask its first stage at every Round
 * too. They give the place beside the input, never a copy of the input: a
 * copy reads `next`, which is worked out of every eligible Entry when read.
 */
export function guessRound(
  { answer, eligible, random, comparison }: Omit<RoundInput, 'round'>,
  round: number,
): RoundContent | undefined {
  if (answer.kind === 'word') {
    const { sharesDefinition } = eligibleWordsOf(comparison, eligible);
    if (round >= FIRST_TYPED_ROUND && !sharesDefinition(answer)) return typedRound(answer);
    const inGapRounds = round >= GAP_ROUNDS.first && round <= GAP_ROUNDS.last;
    return lemmaPickRound({
      answer,
      eligible,
      random,
      comparison,
      gap: inGapRounds ? gapIn(answer, comparison) : undefined,
    });
  }
  if (answer.kind === 'synonymRow') return synonymRound(answer, eligible, random, comparison);
  if (answer.kind === 'tip') return tipRound(answer, random);
  if (!isIdiomProper(answer)) return undefined;
  const { definition } = readingOf(comparison, answer);
  const playsBeside = (entry: Entry): entry is Idiom =>
    isIdiomProper(entry) && !hasDefinition(readingOf(comparison, entry), definition);
  const others = eligible.filter(playsBeside);
  // Two idioms of one meaning would leave the reader two right answers to choose from.
  const order = poolFirst(answer, eligible, playsBeside, shuffled(others, random), random);
  return roundOf(answer, order, idiomOptionsOf(comparison), random, {
    shunned: (other, picked) =>
      [answer, ...picked].some(({ primaryDefinition }) =>
        nearlySame(comparison, primaryDefinition, other.primaryDefinition),
      ),
  });
}

/**
 * «Вгадай слово», the Core's Definition → Word mode, which asks about idioms
 * too, and never about a Word of a closed class (see `picksAsk`). A Round shows the answer's primary Definition and four
 * options, none with the answer's primary Definition among its Definitions,
 * primary or extra, and no Word a synonym of the answer, so the prompt fits one
 * option only. In Rounds 6–10 a Word's Round shows instead its first Example
 * with the Lemma as written once, a gap in its place, which the Round marks; a
 * Word with no such Example is asked by its Definition, as is one whose
 * Example holds another word of its root (`holdsRootOf`). Only when nothing
 * else is left does a pick offer a Lemma that shares a root with the answer's,
 * another option's or a word of the sentence asked, or an idiom whose meaning
 * reads as another option's (QA 10.12). From Round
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
 * sheet shows the right answer and the Tip's Example, if it has one. A Word
 * or an idiom with a Distractor pool takes its Distractors from the pool
 * first, at random, under the same rules (see `poolFirst`, ADR 0232).
 */
export const guessWord: GameMode = {
  id: 'guess-word',
  group: 'lead',
  // One face for every question, a short Definition or a long one (app pass 06.12).
  presentation: { questionFace: 'text' },
  entryKind: 'word',
  alsoAsks: ['idiom', 'synonymRow', 'tip'],
  isOn: (edition) => edition.isFeatureEnabled('gameGuessWord'),
  asks: definitionPicksAsk,
  buildRound: (input) => guessRound(input, input.round),
};
