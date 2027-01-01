import { describe, expect, it } from 'vitest';

import type { SynonymRow } from '@slovo/contracts';

import type { AskableEntry } from '../entries/entries';
import {
  idiom,
  seededRandom,
  synonymRow,
  testComparison,
  testEdition,
  tip,
  word,
} from '../test-support';
import type { RoundContent } from './game-mode';
import { guessWord } from './guess-word';
import { survivalMode } from './survival-mode';
import { timedMode } from './timed-mode';

/** Seeds far apart, so their first draws differ. */
const SEEDS = Array.from({ length: 12 }, (_, index) => 1 + index * 104_729);

/** The content «Вгадай слово» builds for the answer at the Round given. */
const roundFor = (
  answer: AskableEntry,
  eligible: readonly AskableEntry[],
  { round = 1, seed = 1 }: { round?: number; seed?: number } = {},
): RoundContent | undefined =>
  guessWord.buildRound({
    answer,
    eligible,
    next: [],
    weakNext: new Set(),
    upTo: 1,
    round,
    random: seededRandom(seed),
    edition: testEdition(),
    comparison: testComparison,
  });

function pickOf(content: RoundContent | undefined): RoundContent & { form: 'pick' } {
  if (content?.form !== 'pick') throw new Error(`No pick Round but ${String(content?.form)}`);
  return content;
}

const textsOf = (content: RoundContent | undefined) =>
  pickOf(content).options.map(({ text }) => text);

const fillers = ['вирій', 'оброк', 'ослін', 'бекеш'].map((lemma) => word(`w_${lemma}`));

describe('a Word Round of «Вгадай слово»', () => {
  const kobza = word('w_кобза', {
    examples: [{ text: 'Грала кобза, а кобзар мовчав.' }],
    primaryDefinition: 'A string instrument.',
  });
  const bandura = word('w_бандура', { primaryDefinition: 'A string instrument.' });
  const eligible = [kobza, bandura, ...fillers];

  it('puts no gap in an Example that holds the Lemma again in another word of its root (QA 10.12)', () => {
    const content = pickOf(roundFor(kobza, eligible, { round: 6 }));

    expect(content.prompt).toBe('A string instrument.');
    expect(content.labelKind).toBeUndefined();
  });

  it('lets the gap end a sentence with no period of its own after it (QA 10.12)', () => {
    const last = word('w_кобза', {
      examples: [{ text: 'Над усе він любив свою кобза.' }],
      primaryDefinition: 'A string instrument.',
    });

    expect(roundFor(last, [last, bandura, ...fillers], { round: 6 })).toMatchObject({
      prompt: 'Над усе він любив свою …',
      gap: { start: 23, end: 24 },
    });
  });

  it('puts a gap in the first Example that holds the Lemma once and no other word of its root', () => {
    const twice = word('w_кобза', {
      examples: [
        { text: 'Грала кобза, а кобзар мовчав.' },
        { text: 'Стара кобза висіла на стіні.' },
      ],
      primaryDefinition: 'A string instrument.',
    });

    expect(roundFor(twice, [twice, bandura, ...fillers], { round: 6 })).toMatchObject({
      prompt: 'Стара … висіла на стіні.',
      labelKind: 'gap',
    });
  });

  it.each([11, 12, 15])(
    'asks a Word whose Definition another shares by that Definition in Round %i, with no gap',
    (round) => {
      const content = pickOf(roundFor(kobza, eligible, { round }));

      expect(content.prompt).toBe('A string instrument.');
      expect(content.highlight).toBeUndefined();
    },
  );

  it.each([11, 12, 13, 14, 15])(
    'asks a Word by its Definition with four Lemmas to pick from in Round %i, never typed',
    (round) => {
      const [filler] = fillers;
      if (filler === undefined) throw new Error('No filler');
      const content = pickOf(roundFor(filler, eligible, { round }));

      expect(content.prompt).toBe(filler.primaryDefinition);
      expect(content.highlight).toBeUndefined();
      expect(content.options).toHaveLength(4);
      expect(content.keys[content.correct]).toBe(filler.id);
    },
  );

  it("never offers a homonym's Lemma beside the answer's", () => {
    const braid = word('w_коса1', { lemma: 'коса', primaryDefinition: 'A braid.' });
    const scythe = word('w_коса2', { lemma: 'коса', primaryDefinition: 'A scythe.' });
    const shown = SEEDS.map((seed) =>
      textsOf(roundFor(braid, [braid, scythe, ...fillers.slice(0, 3)], { seed })),
    );

    for (const texts of shown) expect(new Set(texts).size).toBe(4);
  });
});

describe('the Word Distractors of «Вгадай слово»', () => {
  it('leave a Word Round unbuilt with fewer than three of its part of speech', () => {
    const answer = word('w_run', { partOfSpeech: 'verb' });
    const eligible = [
      answer,
      word('w_talk', { partOfSpeech: 'verb' }),
      word('w_sing', { partOfSpeech: 'verb' }),
      ...fillers,
    ];

    for (const seed of SEEDS) expect(roundFor(answer, eligible, { seed })).toBeUndefined();
  });
});

describe('the Words «Вгадай слово» asks (QA 10.12)', () => {
  it.each([
    'pronoun',
    'numeral',
    'preposition',
    'conjunction',
    'particle',
    'interjection',
  ] as const)('never asks a %s, too few of which make Distractors', (partOfSpeech) => {
    const asked = word('w_дастьбі', { partOfSpeech });

    expect(guessWord.asks?.(asked, testEdition())).toBe(false);
    expect(timedMode.asks?.(asked, testEdition())).toBe(false);
    expect(survivalMode.asks?.(asked, testEdition())).toBe(false);
  });

  it.each(['noun', 'verb', 'adjective', 'adverb'] as const)('asks a %s', (partOfSpeech) => {
    const asked = word('w_кобза', { partOfSpeech });

    expect(guessWord.asks?.(asked, testEdition())).toBe(true);
    expect(timedMode.asks?.(asked, testEdition())).toBe(true);
    expect(survivalMode.asks?.(asked, testEdition())).toBe(true);
  });
});

describe('the Word Distractors that share a root (QA 10.12)', () => {
  const kin = ['епонім', 'гідронім', 'антропонім'].map((lemma) => word(`w_${lemma}`));

  it('offer none that shares a root with the answer while others are left', () => {
    const answer = word('w_ойконім');
    for (const seed of SEEDS) {
      const texts = textsOf(roundFor(answer, [answer, ...kin, ...fillers], { seed }));
      expect(texts.filter((text) => text.includes('онім'))).toHaveLength(1);
    }
  });

  it('offer no two that share a root while others are left', () => {
    const answer = word('w_кобза');
    for (const seed of SEEDS) {
      const texts = textsOf(roundFor(answer, [answer, ...kin, ...fillers], { seed }));
      expect(texts.filter((text) => text.includes('онім')).length).toBeLessThanOrEqual(1);
    }
  });

  it('offer them still when nothing else is left', () => {
    const answer = word('w_ойконім');
    for (const seed of SEEDS)
      expect(textsOf(roundFor(answer, [answer, ...kin], { seed }))).toHaveLength(4);
  });
});

describe('the Word Distractors that look like an option (QA 10.12)', () => {
  /** The options' texts without their Stress marks. */
  const plainOf = (content: RoundContent | undefined) =>
    textsOf(content).map((text) => text.replaceAll('\u0301', ''));

  it('offer none a letter apart from the answer while others are left', () => {
    const answer = word('w_відсіля');
    const alike = word('w_відтіля');
    for (const seed of SEEDS) {
      const texts = plainOf(roundFor(answer, [answer, alike, ...fillers], { seed }));
      expect(texts.some((text) => text.includes('відт'))).toBe(false);
    }
  });

  it('offer no two a letter apart from each other while others are left', () => {
    const answer = word('w_кобза');
    const pair = ['w_відсіля', 'w_відтіля'].map((id) => word(id));
    for (const seed of SEEDS) {
      const texts = plainOf(roundFor(answer, [answer, ...pair, ...fillers], { seed }));
      expect(texts.filter((text) => text.startsWith('від')).length).toBeLessThanOrEqual(1);
    }
  });
});

describe('an idiom Round of «Вгадай слово» (QA 10.12)', () => {
  const asked = idiom('i_ladan', {
    expression: 'на ладан дихати',
    primaryDefinition: 'Бути при смерті.',
  });
  const idioms = [
    asked,
    idiom('i_byk', { expression: 'Брати бика за роги', primaryDefinition: 'Діяти рішуче.' }),
    idiom('i_vukha', { expression: 'Вуха вʼянуть', primaryDefinition: 'Гидко слухати.' }),
    idiom('i_kashi', { expression: 'Каші не звариш', primaryDefinition: 'Не домовишся.' }),
  ];

  it('offers no idiom whose meaning reads nearly as the answer’s while others are left', () => {
    const near = idiom('i_konaty', {
      expression: 'Дихати на ладан',
      primaryDefinition: 'Бути вже при смерті.',
    });
    const more = idiom('i_vovk', {
      expression: 'Вовком дивитися',
      primaryDefinition: 'Сердитися.',
    });
    for (const seed of SEEDS) {
      const texts = textsOf(roundFor(asked, [...idioms, near, more], { seed }));
      expect(texts).toHaveLength(4);
      expect(texts).not.toContain('Дихати на ладан');
    }
  });

  it('opens every option with a capital, so case gives no answer away', () => {
    for (const seed of SEEDS) {
      const content = pickOf(roundFor(asked, idioms, { seed }));
      for (const { text } of content.options)
        expect(text.charAt(0)).toBe(text.charAt(0).toUpperCase());
      expect(content.options[content.correct]?.text).toBe('На ладан дихати');
    }
  });
});

describe('a Synonym Row Round of «Вгадай слово»', () => {
  const rowOf = (id: string, members: readonly string[]): SynonymRow =>
    synonymRow(id, {
      dominant: { text: id.slice(2), stress: [0] },
      members: members.map((text) => ({ text, stress: [0] })),
    });
  const asked = rowOf('r_walk', ['stroll', 'stride', 'amble']);

  it('says it asks a Synonym Row', () => {
    const rows = [
      asked,
      rowOf('r_run', ['dash']),
      rowOf('r_eat', ['dine']),
      rowOf('r_say', ['tell']),
    ];

    expect(roundFor(asked, rows)).toMatchObject({ form: 'pick', labelKind: 'synonymRow' });
  });

  it('asks nothing when the other rows give fewer than three members the row lacks', () => {
    const rows = [
      asked,
      rowOf('r_go', ['stroll', 'amble']),
      rowOf('r_eat', ['dine']),
      rowOf('r_say', ['tell']),
    ];

    for (const seed of SEEDS) expect(roundFor(asked, rows, { seed })).toBeUndefined();
  });

  it('offers from each other row the member that ends most like the right one, the rows that fit best first', () => {
    const walking = rowOf('r_walk', ['strolling', 'striding']);
    const rows = [
      walking,
      rowOf('r_run', ['dash', 'running']),
      rowOf('r_eat', ['eating', 'dine']),
      rowOf('r_say', ['tell', 'saying']),
      rowOf('r_box', ['box', 'crate']),
    ];

    for (const seed of SEEDS)
      expect(
        textsOf(roundFor(walking, rows, { seed }))
          .map((text) => text.normalize('NFD').replace(/\p{M}/gu, ''))
          .filter((text) => !text.startsWith('str'))
          .sort(),
      ).toEqual(['eating', 'running', 'saying']);
  });

  it('never offers one text twice, though two other rows share it', () => {
    const rows = [
      asked,
      rowOf('r_run', ['dash']),
      rowOf('r_rush', ['dash']),
      rowOf('r_eat', ['dine']),
      rowOf('r_say', ['tell']),
    ];

    for (const seed of SEEDS)
      expect(new Set(textsOf(roundFor(asked, rows, { seed }))).size).toBe(4);
  });
});

describe('a Tip Round of «Вгадай слово»', () => {
  it('says it asks a Tip', () => {
    const asked = tip('t_time');

    expect(roundFor(asked, [asked])).toMatchObject({ form: 'pick', labelKind: 'tip' });
  });
});

describe('the face of the questions the Definition modes ask', () => {
  // Owner, app pass 06.12: a short Definition came in the display face and a long one in the text
  // face, so one Game set its questions in two faces.
  it.each([
    ['«Вгадай слово»', guessWord.presentation],
    ['«На час»', timedMode.presentation],
    ['«Виживання»', survivalMode.presentation],
  ])('sets every question of %s in the text face, whatever its length', (_, presentation) => {
    expect(presentation?.questionFace).toBe('text');
  });
});
