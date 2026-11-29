import { formPartsOf } from '@slovo/contracts';

import type { AskableEntry } from '../entries/entries';
import { correctionMode, nonStandardPromptOf, spanOf } from './correction-mode';
import type { GameMode, RoundContent, RoundOption, TextRange } from './game-mode';

const isAnglicism = (entry: AskableEntry): boolean =>
  entry.kind === 'correction' && entry.correctionType === 'anglicism';

/** Whether a text opens with a capital letter, one its lower case changes. */
const opensWithCapital = (text: string): boolean => {
  const first = text.charAt(0);
  return first !== first.toLowerCase();
};

/**
 * The sentence with a replacement in the place of its anglicism, opening
 * with a capital where the anglicism did, and the range of the replacement.
 * A replacement in sentence form takes the places of the anglicism's parts
 * one by one when it has as many parts; else it takes the whole span from the
 * first to the last, its parts joined with a space.
 */
function replacedIn(
  sentence: string,
  anglicism: readonly TextRange[],
  { text }: RoundOption,
): RoundOption {
  const parts = formPartsOf(text);
  const span = spanOf(anglicism);
  const [places, fills] =
    parts.length === anglicism.length || span === undefined
      ? [anglicism, parts]
      : [[span], [parts.join(' ')]];
  let replaced = '';
  let after = 0;
  places.forEach((place, index) => {
    replaced += sentence.slice(after, place.start);
    const fill = fills[index] ?? '';
    replaced +=
      index === 0 && opensWithCapital(sentence.slice(place.start, place.end))
        ? fill.charAt(0).toUpperCase() + fill.slice(1)
        : fill;
    after = place.end;
  });
  const [first] = places;
  const start = first === undefined ? 0 : first.start;
  const end = replaced.length;
  return {
    text: replaced + sentence.slice(after),
    stressedVowels: [],
    highlight: { start, end },
  };
}

/** A Round whose options are its sentence with each replacement in place, when it marks its anglicism. */
function asSentences(round: RoundContent, anglicism: readonly TextRange[]): RoundContent {
  if (round.form !== 'pick' || anglicism.length === 0) return round;
  return {
    ...round,
    options: round.options.map((option) => replacedIn(round.prompt, anglicism, option)),
  };
}

/**
 * «Англіцизми», the Core's anglicism mode, on while the Edition
 * turns the mode and Corrections on: «Обери правильне» with Correction Type
 * `anglicism` only. Its Rounds ask about anglicisms alone and their three
 * Distractors are the anglicism's own, else the main standard equivalents of
 * other anglicisms, so it can't start with fewer than 15 eligible anglicisms.
 * Each option is the sentence with a standard form in the anglicism's place,
 * part by part where the sentence marks it in parts, the right one as the
 * standard example sentence marks it, opening with a capital where the
 * anglicism did, and tells the range of its replacement (spec #1880); its
 * sheet still names the right standard form alone.
 */
export const anglicismMode: GameMode = {
  id: 'anglicism',
  group: 'new',
  presentation: { head: 'title', questionFace: 'text', card: 'redMark' },
  entryKind: 'correction',
  isOn: (edition) => edition.isFeatureEnabled('gameAnglicism'),
  buildRound(input) {
    if (!isAnglicism(input.answer)) return undefined;
    const round = correctionMode.buildRound({
      ...input,
      eligible: input.eligible.filter(isAnglicism),
    });
    if (round === undefined || input.answer.kind !== 'correction') return round;
    const { formRanges } = nonStandardPromptOf(input.answer, input.comparison, {
      toWordEdges: true,
    });
    return asSentences(round, formRanges);
  },
};
