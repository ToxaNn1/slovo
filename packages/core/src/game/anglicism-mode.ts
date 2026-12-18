import type { Correction } from '@slovo/contracts';

import type { AskableEntry } from '../entries/entries';
import { correctionMode, standardSentenceOf } from './correction-mode';
import type { TextComparison } from '../text/text-comparison';
import type { GameMode, RoundContent, RoundOption, TextRange } from './game-mode';

const isAnglicism = (entry: AskableEntry): entry is Correction =>
  entry.kind === 'correction' && entry.correctionType === 'anglicism';

/** Whether a text opens with a capital letter, one its lower case changes. */
const opensWithCapital = (text: string): boolean => {
  const first = text.charAt(0);
  return first !== first.toLowerCase();
};

/**
 * The sentence with a replacement in the place of its marked form, opening
 * with a capital where the form did, and the range of the replacement.
 */
function replacedIn(sentence: string, form: TextRange, { text }: RoundOption): RoundOption {
  const replacement = opensWithCapital(sentence.slice(form.start, form.end))
    ? text.charAt(0).toUpperCase() + text.slice(1)
    : text;
  return {
    text: sentence.slice(0, form.start) + replacement + sentence.slice(form.end),
    stressedVowels: [],
    highlight: { start: form.start, end: form.start + replacement.length },
  };
}

/**
 * A Round whose options are sentences, when it marks its anglicism: each
 * option the editor's standard sentence with the option in place of its
 * standard form, so all options share one frame and no neighbour of the form
 * is left unagreed; the right one is the editor's sentence as written. That
 * holds only while the right option is the form the sentence marks, so the
 * Distractors took that form too: when too few did and all four stand in
 * their dictionary form (see `correctionOptions`), a form dropped in the
 * frame would read wrong («отримала пропозиція»), so the options stay bare
 * under the «people often say» sentence. A standard form marked in parts has
 * no one place to put a Distractor: there each option takes the anglicism's
 * place in the «people often say» sentence.
 */
function asSentences(
  round: RoundContent,
  answer: Correction,
  comparison: TextComparison,
): RoundContent {
  const { highlight } = round;
  if (round.form !== 'pick' || highlight === undefined) return round;
  const standard = standardSentenceOf(answer);
  const frame =
    standard.range !== undefined && standard.parts === 1
      ? { sentence: standard.text, range: standard.range }
      : undefined;
  const right = round.options[round.correct]?.text ?? '';
  if (
    frame !== undefined &&
    !comparison.same(
      right,
      frame.sentence.slice(frame.range.start, frame.range.end),
      'typedAnswer',
    )
  )
    return round;
  return {
    ...round,
    options: round.options.map((option) =>
      frame === undefined
        ? replacedIn(round.prompt, highlight, option)
        : replacedIn(frame.sentence, frame.range, option),
    ),
  };
}

/**
 * «Англіцизми», the Core's anglicism mode, on while the Edition
 * turns the mode and Corrections on: «Обери правильне» with Correction Type
 * `anglicism` only. Its Rounds ask about anglicisms alone and their three
 * Distractors are the main standard equivalents of other anglicisms, so it
 * can't start with fewer than 15 eligible anglicisms. Each option is a
 * sentence (see `asSentences`) while all four take the form it needs: the editor's standard
 * example sentence with the option in place of the standard form, opening with a capital where
 * the form did; each tells the
 * range of its replacement (spec #1880); its sheet still names the right
 * standard form alone.
 */
export const anglicismMode: GameMode = {
  id: 'anglicism',
  group: 'new',
  presentation: { questionFace: 'text', card: 'redMark' },
  entryKind: 'correction',
  isOn: (edition) => edition.isFeatureEnabled('gameAnglicism'),
  buildRound(input) {
    const { answer } = input;
    if (!isAnglicism(answer)) return undefined;
    const round = correctionMode.buildRound({
      ...input,
      eligible: input.eligible.filter(isAnglicism),
    });
    return round === undefined ? undefined : asSentences(round, answer, input.comparison);
  },
};
