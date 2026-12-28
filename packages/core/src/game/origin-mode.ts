import { renderStress, stressedVowelsOf } from '../entries/stress';
import type { AskableEntry } from '../entries/entries';
import { ROUND_OPTIONS, type GameEdition, type GameMode } from './game-mode';
import { shuffled } from '../shuffled';

/** The Edition's origin language the Entry comes from: none for a Word without an `origin` of its list, or another kind. */
const originOf = (entry: AskableEntry, edition: GameEdition) =>
  entry.kind === 'word'
    ? (edition.originLanguages ?? []).find(({ code }) => code === entry.origin)
    : undefined;

/**
 * «Звідки слово», the Core's origin mode: a Round shows a Word's
 * Lemma with its Stress and its primary Definition under it, and four of the
 * Edition's origin languages, the one the Word comes from right; the three
 * Distractors are other languages of the Edition's list. Only Words with an
 * `origin` play, and a Game has 8 Rounds, so the mode needs 8 of them in the
 * Mix; it never starts in an Edition with fewer than four origin languages.
 * Its sheet names the language and shows the Word's etymology, if it has one.
 */
export const originMode: GameMode = {
  id: 'origin',
  group: 'meaning',
  presentation: { head: 'ink', card: 'word' },
  entryKind: 'word',
  roundLimit: 8,
  isOn: (edition) => edition.isFeatureEnabled('gameOrigin'),
  asks: (entry, edition) => originOf(entry, edition) !== undefined,
  buildRound({ answer, random, edition }) {
    if (answer.kind !== 'word') return undefined;
    const languages = edition.originLanguages ?? [];
    const origin = originOf(answer, edition);
    if (origin === undefined || languages.length < ROUND_OPTIONS) return undefined;
    const distractors = shuffled(
      languages.filter((language) => language !== origin),
      random,
    ).slice(0, ROUND_OPTIONS - 1);
    const offered = shuffled([origin, ...distractors], random);
    return {
      form: 'pick',
      prompt: renderStress(answer),
      definition: answer.primaryDefinition,
      options: offered.map(({ name }) => ({ text: name, stressedVowels: [] })),
      keys: offered.map(({ code }) => code),
      correct: offered.indexOf(origin),
      sheet: {
        answer: { text: origin.name, stressedVowels: [] },
        example: undefined,
        asked: { text: renderStress(answer), stressedVowels: stressedVowelsOf(answer) },
        ...(answer.etymology !== undefined && { explanation: answer.etymology }),
      },
    };
  },
};
