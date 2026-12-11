import { describe, expect, it } from 'vitest';

import type { AskableEntry } from '../entries/entries';
import { renderStress } from '../entries/stress';
import {
  correction,
  idiom,
  seededRandom,
  synonymRow,
  testComparison,
  testEdition,
  tip,
  word,
} from '../test-support';
import { anglicismMode } from './anglicism-mode';
import { correctionMode } from './correction-mode';
import type { GameMode, RoundContent } from './game-mode';
import { guessWord } from './guess-word';
import { idiomMeaningMode } from './idiom-meaning-mode';
import { originMode } from './origin-mode';

// Ticket #2617: a pick Round keeps the key of each option, in the order shown,
// for Analytics: an option's Entry id, or `own-1` to `own-3` for the Entry's own Distractors.

/** The pick Round the mode builds about the answer among the eligible, as Round `round` of a Game. */
function pickOf(
  mode: GameMode,
  answer: AskableEntry,
  eligible: readonly AskableEntry[],
  { round = 1, edition = testEdition(), seed = 3 } = {},
): Extract<RoundContent, { readonly form: 'pick' }> {
  const built = mode.buildRound({
    answer,
    eligible: [answer, ...eligible.filter(({ id }) => id !== answer.id)],
    next: [],
    weakNext: new Set(),
    upTo: 1,
    round,
    random: seededRandom(seed),
    edition,
    comparison: testComparison,
  });
  if (built?.form !== 'pick') throw new Error(`No pick Round of ${mode.id}`);
  return built;
}

/** The option texts of a pick Round, in the order shown. */
const textsOf = (round: Extract<RoundContent, { readonly form: 'pick' }>) =>
  round.options.map(({ text }) => text);

describe('the option keys of a pick Round', () => {
  it('are the Words offered by «Вгадай слово», the answer at the right place', () => {
    const words = ['w_alpha', 'w_bravo', 'w_charlie', 'w_delta', 'w_echo'].map((id) => word(id));
    const [asked] = words;
    if (asked === undefined) throw new Error('No Word');

    const round = pickOf(guessWord, asked, words);

    const byText = new Map(words.map((each) => [renderStress(each), each.id]));
    expect(round.keys).toEqual(textsOf(round).map((text) => byText.get(text)));
    expect(round.keys[round.correct]).toBe(asked.id);
  });

  it('are the idioms offered by «Вгадай слово»', () => {
    const idioms = ['i_alpha', 'i_bravo', 'i_charlie', 'i_delta'].map((id) =>
      idiom(id, { primaryDefinition: `Meaning of ${id}.` }),
    );
    const [asked] = idioms;
    if (asked === undefined) throw new Error('No idiom');

    const round = pickOf(guessWord, asked, idioms);

    // An idiom's option opens with a capital.
    const shown = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
    const byText = new Map(idioms.map((each) => [shown(each.expression), each.id]));
    expect(round.keys).toEqual(textsOf(round).map((text) => byText.get(text)));
    expect(round.keys[round.correct]).toBe(asked.id);
  });

  it('are the Synonym Rows each option of a synonym Round comes from', () => {
    const rows = ['s_alpha', 's_bravo', 's_charlie', 's_delta'].map((id) =>
      synonymRow(id, {
        dominant: { text: `${id}dom`, stress: [0] },
        members: [{ text: `${id}one`, stress: [0] }],
      }),
    );
    const [asked] = rows;
    if (asked === undefined) throw new Error('No row');

    const round = pickOf(guessWord, asked, rows);

    expect(round.keys).toEqual(
      textsOf(round).map((text) => rows.find(({ id }) => text.includes(id.slice(3)))?.id),
    );
    expect(round.keys[round.correct]).toBe(asked.id);
  });

  it("are the Tip's id for its right answer and own-1 to own-3 for its wrong ones", () => {
    const asked = tip('t_time', {
      gameQuestion: { prompt: 'Which?', rightAnswer: 'Right', wrongAnswers: ['X', 'Y', 'Z'] },
    });

    const round = pickOf(guessWord, asked, []);

    const keyOf: Readonly<Record<string, string>> = {
      Right: 't_time',
      X: 'own-1',
      Y: 'own-2',
      Z: 'own-3',
    };
    expect(round.keys).toEqual(textsOf(round).map((text) => keyOf[text]));
  });

  it('are the Correction asked and own-1 to own-3 for its own Distractors (ADR 0228)', () => {
    const asked = correction('c_own', {
      standardEquivalents: ['right'],
      examplePair: { nonStandard: 'They said not own.', standard: 'They said **right**.' },
      distractors: ['first', 'second', 'third'],
    });

    const round = pickOf(correctionMode, asked, []);

    const keyOf: Readonly<Record<string, string>> = {
      right: 'c_own',
      first: 'own-1',
      second: 'own-2',
      third: 'own-3',
    };
    expect(round.keys).toEqual(textsOf(round).map((text) => keyOf[text]));
  });

  const corrections = ['c_alpha', 'c_bravo', 'c_charlie', 'c_delta', 'c_echo'].map((id) =>
    correction(id, { standardEquivalents: [id.slice(2)] }),
  );

  it('are the Corrections whose standard forms «Обери правильне» offers', () => {
    const [asked] = corrections;
    if (asked === undefined) throw new Error('No Correction');

    const round = pickOf(correctionMode, asked, corrections, {
      edition: testEdition({ isFeatureEnabled: () => true }),
    });

    expect(round.keys).toEqual(textsOf(round).map((text) => `c_${text}`));
    expect(round.keys[round.correct]).toBe(asked.id);
  });

  it('stay the Corrections offered when «Англіцизми» puts each option in a sentence', () => {
    const anglicisms = corrections.map((each) => ({
      ...each,
      correctionType: 'anglicism' as const,
    }));
    const [asked] = anglicisms;
    if (asked === undefined) throw new Error('No anglicism');

    const round = pickOf(anglicismMode, asked, anglicisms, {
      edition: testEdition({ isFeatureEnabled: () => true }),
    });

    const ids = new Set(anglicisms.map(({ id }) => id));
    expect(new Set(round.keys).size).toBe(4);
    expect(round.keys.every((key) => ids.has(key))).toBe(true);
    expect(round.keys[round.correct]).toBe(asked.id);
  });

  it('are the Idioms whose meanings «Фразеологізми» offers', () => {
    const idioms = ['i_alpha', 'i_bravo', 'i_charlie', 'i_delta'].map((id) =>
      idiom(id, { primaryDefinition: `Meaning of ${id}.` }),
    );
    const [asked] = idioms;
    if (asked === undefined) throw new Error('No idiom');

    const round = pickOf(idiomMeaningMode, asked, idioms);

    const byText = new Map(idioms.map((each) => [each.primaryDefinition, each.id]));
    expect(round.keys).toEqual(textsOf(round).map((text) => byText.get(text)));
    expect(round.keys[round.correct]).toBe(asked.id);
  });

  it('are the codes of the origin languages «Звідки слово» offers', () => {
    const originLanguages = [
      { code: 'latin', name: 'Латина' },
      { code: 'greek', name: 'Грецька' },
      { code: 'french', name: 'Французька' },
      { code: 'german', name: 'Німецька' },
      { code: 'turkic', name: 'Тюркські' },
    ];
    const asked = word('w_cathedra', { origin: 'greek' });

    const round = pickOf(originMode, asked, [], {
      edition: testEdition({ isFeatureEnabled: () => true, originLanguages }),
    });

    const codeOf = new Map(originLanguages.map(({ code, name }) => [name, code]));
    expect(round.keys).toEqual(textsOf(round).map((text) => codeOf.get(text)));
    expect(round.keys[round.correct]).toBe('greek');
  });
});
