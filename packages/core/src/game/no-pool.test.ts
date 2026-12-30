import { describe, expect, it } from 'vitest';

import type { Idiom, Word } from '@slovo/contracts';

import type { AskableEntry } from '../entries/entries';
import { meaningQuiz } from '../knowledge/meaning-quiz';
import { idiom, seededRandom, testComparison, testEdition, word } from '../test-support';
import { guessWord } from './guess-word';
import { idiomMeaningMode } from './idiom-meaning-mode';
import { wordMeaningRound } from './word-meaning';

// Without a Distractor pool anywhere, every game that may draw from one asks
// exactly as it did before pools (ADR 0232). The digests below were recorded
// by this very test against the Core before pools.

const SEEDS = [1, 7, 104_729, 2_147_483_647, 31_337];

const genders = ['masculine', 'feminine', 'neuter'] as const;
const stems = ['бур', 'віт', 'гор', 'дум', 'жар', 'зор', 'лис', 'мор', 'нив', 'пол'];
const endings = ['а', 'ок', 'ець', 'иця', 'ня', 'ість', 'о'];

const words: readonly Word[] = stems.flatMap((stem, row) =>
  endings.map((ending, column) => {
    const lemma = `${stem}${ending}`;
    const place = row * endings.length + column;
    return word(`w_${lemma}`, {
      lemma,
      gender: genders[place % genders.length],
      partOfSpeech: place % 9 === 0 ? 'adjective' : 'noun',
      rarity: (1 + (place % 5)) as Word['rarity'],
      categoryId: place % 4 === 0 ? 'nature' : 'test',
      primaryDefinition: `Те, що зветься «${lemma}», ${String(place)}-го роду речей.`,
      extraDefinitions: place % 6 === 0 ? [`Інше значення слова «${lemma}».`] : [],
      examples: [{ text: `Тут стоїть **${lemma}** серед інших.` }],
    });
  }),
);

const idioms: readonly Idiom[] = Array.from({ length: 24 }, (_, place) =>
  idiom(`i_turn${String(place)}`, {
    expression: `${stems[place % stems.length] ?? ''}ити ${endings[place % endings.length] ?? ''} навпростець ${String(place)}`,
    idiomType: place % 5 === 0 ? 'proverb' : 'idiom',
    primaryDefinition: `${place % 2 === 0 ? 'Робити' : 'Дуже'} щось на ${String(place)}-й лад, як годиться.`,
    examples: [{ text: `Він **зробив** це на ${String(place)}-й лад.` }],
  }),
);

const eligible: readonly AskableEntry[] = [...words, ...idioms];

/** A short, stable digest of what the games ask: FNV-1a over the JSON. */
function digestOf(value: unknown): string {
  let hash = 0x81_1c_9d_c5;
  for (const char of JSON.stringify(value)) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 0x01_00_01_93) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

const context = (answer: AskableEntry, seed: number, round: number) => ({
  answer,
  eligible,
  next: [],
  weakNext: new Set<string>(),
  upTo: 1,
  round,
  random: seededRandom(seed),
  edition: testEdition(),
  comparison: testComparison,
});

describe('no Distractor pool anywhere', () => {
  it('asks «Вгадай слово» exactly as before', () => {
    const rounds = SEEDS.flatMap((seed) =>
      eligible.flatMap((answer) =>
        [1, 2].map((round) => guessWord.buildRound(context(answer, seed, round))),
      ),
    );

    expect(rounds.filter(Boolean).length).toBeGreaterThan(rounds.length * 0.8);
    expect(digestOf(rounds)).toBe('3a301df5');
  });

  it('asks Word Meaning exactly as before', () => {
    const rounds = SEEDS.flatMap((seed) =>
      words.map((answer) =>
        wordMeaningRound({
          answer,
          eligible: words,
          random: seededRandom(seed),
          comparison: testComparison,
        }),
      ),
    );

    expect(rounds.filter(Boolean).length).toBeGreaterThan(rounds.length * 0.8);
    // The sheet names the Word asked since the digest was taken; everything else is as it was.
    const asItWas = rounds.map((round) => {
      if (round === undefined) return undefined;
      const { asked: _asked, ...sheet } = round.sheet;
      return { ...round, sheet };
    });
    expect(digestOf(asItWas)).toBe('71f389b4');
  });

  it('asks the meaning quiz exactly as before', () => {
    const quizzes = SEEDS.flatMap((seed) =>
      words.map((asked) =>
        meaningQuiz(
          asked,
          words.filter(({ id }) => id !== asked.id),
          seededRandom(seed),
          testComparison,
        ),
      ),
    );

    expect(quizzes.filter(Boolean).length).toBeGreaterThan(quizzes.length * 0.8);
    expect(digestOf(quizzes)).toBe('d3845615');
  });

  it('asks Idiom Meaning exactly as before', () => {
    const rounds = SEEDS.flatMap((seed) =>
      idioms.map((answer) => idiomMeaningMode.buildRound(context(answer, seed, 1))),
    );

    expect(rounds.filter(Boolean).length).toBeGreaterThan(rounds.length * 0.8);
    expect(digestOf(rounds)).toBe('7c5ad242');
  });
});
