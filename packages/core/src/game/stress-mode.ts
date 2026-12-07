import {
  markedStressedVowelsOf,
  renderStress,
  STRESS_MARK,
  stressedVowelsOf,
  withoutStress,
} from '../entries/stress';
import type { AskableEntry } from '../entries/entries';
import type { AnswerSheet, GameEdition, GameMode, RoundContent } from './game-mode';
import type { TextComparison } from '../text/text-comparison';

/**
 * A vowel Round of the text, its Stress set apart: each vowel, by the
 * Edition's vowels, a button, the stressed ones right; nothing when the
 * Edition marks no Stress, or when the text
 * has one vowel, no stressed one or no unstressed one, since its Round would be trivial.
 */
function vowelRound(
  text: string,
  stress: readonly number[],
  { stress: trait }: GameEdition['languageTraits'],
  comparison: TextComparison,
  sheet: AnswerSheet,
): RoundContent | undefined {
  if (!trait.marked) return undefined;
  const editionVowels = new Set(trait.vowels);
  const vowels = Array.from(text).flatMap((character, place) =>
    editionVowels.has(comparison.key(character, 'typedAnswer')) ? [place] : [],
  );
  const stressed = stress.filter((place) => vowels.includes(place));
  // Every vowel stressed leaves no wrong tap.
  if (vowels.length < 2 || stressed.length === 0 || stressed.length === vowels.length)
    return undefined;
  return { form: 'vowel', prompt: text, vowels, stressed, sheet };
}

/** The homographs of each eligible pool, found once per pool, as the planner asks about each Word. */
const homographsByPool = new WeakMap<readonly AskableEntry[], ReadonlySet<string>>();

/**
 * The ids of the Words in the pool whose Lemma another Word in it shares with
 * another Stress, such as «заструг» the plane and «заструг» the snowdrift:
 * shown without Stress, the Lemma doesn't say which Word is asked.
 */
function homographsOf(eligible: readonly AskableEntry[]): ReadonlySet<string> {
  const known = homographsByPool.get(eligible);
  if (known !== undefined) return known;
  const stressesByLemma = new Map<string, Set<string>>();
  for (const entry of eligible) {
    if (entry.kind !== 'word') continue;
    const stresses = stressesByLemma.get(entry.lemma) ?? new Set();
    stresses.add(entry.stress.join(','));
    stressesByLemma.set(entry.lemma, stresses);
  }
  const homographs = new Set(
    eligible.flatMap((entry) =>
      entry.kind === 'word' && (stressesByLemma.get(entry.lemma)?.size ?? 0) > 1 ? [entry.id] : [],
    ),
  );
  homographsByPool.set(eligible, homographs);
  return homographs;
}

/** Where in the text without its Stress marks each stressed vowel stands. */
function markedStressOf(text: string): number[] {
  const stress: number[] = [];
  let place = 0;
  for (const character of text) {
    if (character === STRESS_MARK) stress.push(place - 1);
    else place += 1;
  }
  return stress;
}

/**
 * «Наголос», the Core's Stress mode, on when the Edition marks
 * Stress and turns the mode on: a Round shows a Word's Lemma without Stress,
 * each of its vowels, by the Edition's vowels, a button; any of its stressed
 * vowels is right. A Word with one vowel, or whose every vowel is stressed,
 * never plays, since its Round would be trivial, nor a homograph, whose Lemma
 * another eligible Word shares with another Stress, since the bare Lemma
 * doesn't say which Word is asked (owner 07.12). Its sheet shows the Lemma with its Stress and its first
 * Example, if it has one. A stress trap, a `wrongStress` Correction in the
 * Mix, plays too: its main standard equivalent without Stress, the answer
 * that form's Stress, its sheet the form with its Stress and the
 * Correction's explanation.
 */
export const stressMode: GameMode = {
  id: 'stress',
  group: 'sound',
  presentation: { head: 'ink' },
  entryKind: 'word',
  alsoAsks: ['correction'],
  isOn: (edition) => edition.isFeatureEnabled('gameStress') && edition.languageTraits.stress.marked,
  buildRound({ answer, eligible, edition, comparison }) {
    if (answer.kind === 'word') {
      if (homographsOf(eligible).has(answer.id)) return undefined;
      return vowelRound(answer.lemma, answer.stress, edition.languageTraits, comparison, {
        answer: { text: renderStress(answer), stressedVowels: stressedVowelsOf(answer) },
        example: answer.examples[0],
      });
    }
    if (answer.kind !== 'correction' || answer.correctionType !== 'wrongStress') return undefined;
    const form = answer.standardEquivalents[0];
    return vowelRound(
      withoutStress(form),
      markedStressOf(form),
      edition.languageTraits,
      comparison,
      {
        answer: { text: form, stressedVowels: markedStressedVowelsOf(form) },
        example: undefined,
        explanation: answer.explanation,
      },
    );
  },
};
