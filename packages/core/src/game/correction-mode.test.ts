import { describe, expect, it } from 'vitest';

import type { Correction, CorrectionType, FeatureSwitch, Word } from '@slovo/contracts';

import {
  buildGameReview,
  GAME_ROUNDS,
  openComposition,
  type Composition,
  type ContentReadPort,
  type CurrentGame,
  type Round,
} from '../index';
import { createMemoryContentPort } from '../testing';
import { optionsOf, seededRandom, testComparison, testEdition } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';
import { correctionMode } from './correction-mode';
import { createTextComparison, type TextComparison } from '../text/text-comparison';

function correction(
  id: string,
  correctionType: CorrectionType,
  {
    nonStandardForm = `bad ${id.slice(2)}`,
    standardEquivalents = [`good ${id.slice(2)}`],
    sentence = `They said ${nonStandardForm} again.`,
    retired = false,
  }: {
    nonStandardForm?: string;
    standardEquivalents?: Correction['standardEquivalents'];
    sentence?: string;
    retired?: boolean;
  } = {},
): Correction {
  return {
    kind: 'correction',
    id,
    nonStandardForm,
    correctionType,
    standardEquivalents,
    explanation: `Why ${id.slice(2)} reads better.`,
    examplePair: { nonStandard: sentence, standard: `They said ${id.slice(2)} right.` },
    categoryId: 'everyday',
    sources: [{ title: 'Test source' }],
    literaryUses: [],
    retired,
  };
}

const numbered = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, index) => `${prefix}${String(index + 1).padStart(2, '0')}`);

/**
 * The pack's Corrections: 8 calques, 6 surzhyk, 3 officialese and a lone
 * russianism, and a Retired calque. One calque has a second equivalent that
 * is another calque's main one, and two surzhyk share their main equivalent.
 * Two sentences hold the form as written, in other case; one holds it
 * inflected, one with an ending after it.
 */
const corrections = [
  ...numbered('c_calque', 8).map((id) =>
    id === 'c_calque01'
      ? correction(id, 'calque', {
          nonStandardForm: 'на протязі',
          standardEquivalents: ['протягом', 'good calque02'],
          sentence: 'На протязі року нічого не змінилося.',
        })
      : correction(id, 'calque'),
  ),
  ...numbered('c_surzhyk', 6).map((id) =>
    id === 'c_surzhyk01' || id === 'c_surzhyk02'
      ? correction(id, 'surzhyk', { standardEquivalents: ['наступний'] })
      : id === 'c_surzhyk03'
        ? correction(id, 'surzhyk', {
            nonStandardForm: 'получати',
            standardEquivalents: ['отримувати'],
            sentence: 'Щомісяця вона получає пенсію.',
          })
        : id === 'c_surzhyk04'
          ? correction(id, 'surzhyk', {
              nonStandardForm: 'гружчик',
              sentence: 'Гружчики пішли додому.',
            })
          : correction(id, 'surzhyk'),
  ),
  ...numbered('c_official', 3).map((id) => correction(id, 'officialese')),
  correction('c_russian01', 'russianism', {
    nonStandardForm: 'ПРИЙМАТИ МІРИ',
    standardEquivalents: ['вживати заходів'],
    sentence: 'Місто приймати міри не поспішає, кажуть приймати Міри.',
  }),
  correction('c_retired', 'calque', { retired: true }),
];

const word: Word = {
  kind: 'word',
  id: 'w_one',
  lemma: 'one',
  stress: [0],
  partOfSpeech: 'noun',
  primaryDefinition: 'The meaning of one.',
  extraDefinitions: [],
  examples: [],
  synonyms: [],
  antonyms: [],
  registers: [],
  categoryId: 'nature',
  rarity: 3,
  sources: [{ title: 'Test source' }],
  correctionIds: [],
  retired: false,
};

const content = createMemoryContentPort({ words: [word], corrections });

/** The Correction a Round asks about: the one whose "people often say" sentence is its prompt. */
function askedOf(round: Round): Correction {
  const asked = corrections.find((c) => c.examplePair.nonStandard === round.prompt);
  if (asked === undefined) throw new Error(`No Correction says «${round.prompt}»`);
  return asked;
}

/** The option that is the asked Correction's main standard equivalent. */
const rightOf = (round: Round) =>
  optionsOf(round).findIndex(({ text }) => text === askedOf(round).standardEquivalents[0]);

/** Waits until the Game has planned its offers, which it does once the composition is open. */
async function offersPlanned(app: Composition): Promise<Composition> {
  const planning = () => app.game.state.modes.some((offer) => 'planning' in offer);
  if (planning()) {
    await new Promise<void>((resolve) => {
      const stop = app.game.subscribe(() => {
        if (planning()) return;
        stop();
        resolve();
      });
    });
  }
  return app;
}

/** The Core composition of one app run over the records. */
async function run({
  records = new Map<string, string>(),
  seed = 7,
  withCorrections = true,
  correctionsInMix = true,
  pack = content,
  off = [],
}: {
  records?: Map<string, string>;
  seed?: number;
  withCorrections?: boolean;
  /** The Feature Switches off, whatever `withCorrections` says. */
  off?: readonly FeatureSwitch[];
  correctionsInMix?: boolean;
  pack?: ContentReadPort;
} = {}): Promise<Composition> {
  const app = await openComposition({
    content: pack,
    edition: testEdition({
      isFeatureEnabled: (feature) =>
        !off.includes(feature) &&
        (feature === 'game' || feature === 'gameGuessWord' || withCorrections),
      userSettingDefaults: {
        mix: { categoryIds: ['nature'], kinds: { correction: correctionsInMix } },
      },
    }),
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock: {
      now: () => new Date('2026-10-15T09:00:00+03:00'),
      timeZone: () => 'Europe/Kyiv',
    },
    random: seededRandom(seed),
  });
  return offersPlanned(app);
}

/** History records of the Entries, as the Feed would have kept them. */
function historyOf(ids: readonly string[]): Map<string, string> {
  return new Map(
    ids.flatMap((id, index) => [
      ...userStateRecords.history.record(id).change({
        seenAt: new Date(Date.UTC(2026, 9, 1, 9, index)).toISOString(),
        wordOfTheDay: false,
      }),
    ]) as [string, string][],
  );
}

function current(app: Composition): CurrentGame {
  const game = app.game.state.current;
  if (game === undefined) throw new Error('No Game in play');
  return game;
}

/** Starts «Обери правильне» and plays it to its end, always right, keeping each answered Round. */
async function playGame(app: Composition): Promise<Round[]> {
  await app.game.start('correction');
  const rounds: Round[] = [];
  while (current(app).status === 'playing') {
    void app.game.answer({ form: 'pick', option: rightOf(current(app).round) });
    rounds.push(current(app).round);
    await app.game.next();
  }
  return rounds;
}

/** Every Round of a full Game for each of the seeds. */
async function roundsOfSeeds(seeds: readonly number[]): Promise<Round[]> {
  const rounds: Round[] = [];
  for (const seed of seeds) rounds.push(...(await playGame(await run({ seed }))));
  return rounds;
}

describe('«Обери правильне» on offer', () => {
  it('is offered after «Вгадай слово» when the Edition turns Corrections on', async () => {
    const app = await run({ withCorrections: true });

    expect(app.game.state.modes.slice(0, 2)).toEqual([
      {
        modeId: 'guess-word',
        entryKind: 'word',
        group: 'lead',
        canStart: false,
        refusal: 'too-few-entries',
      },
      { modeId: 'correction', entryKind: 'correction', group: 'meaning', canStart: true },
    ]);
  });

  it('is off when the Edition turns Corrections off', async () => {
    const app = await run({ withCorrections: false });

    expect(app.game.state.modes.map(({ modeId }) => modeId)).toEqual(['guess-word']);
  });

  it('is off when its Feature Switch is off, though Corrections are on', async () => {
    const app = await run({ withCorrections: true, off: ['gameCorrection'] });

    expect(app.game.state.modes.map(({ modeId }) => modeId)).not.toContain('correction');
    expect(app.game.state.modes.map(({ modeId }) => modeId)).toContain('anglicism');
  });

  it("can't start while Corrections are out of the Mix, says so, and can once they are back", async () => {
    const app = await run({ correctionsInMix: false });
    expect(app.game.state.modes[1]).toEqual({
      modeId: 'correction',
      entryKind: 'correction',
      group: 'meaning',
      canStart: false,
      refusal: 'corrections-out-of-mix',
    });

    await app.game.start('correction');

    expect(app.game.state.current).toBeUndefined();
    expect(app.game.state.modes[1]).toMatchObject({ refusal: 'corrections-out-of-mix' });

    await app.mix.setKind('correction', true);

    expect(app.game.state.modes[1]).toEqual({
      modeId: 'correction',
      entryKind: 'correction',
      group: 'meaning',
      canStart: true,
    });
  });

  it('reads each Correction of the pack once a session, however often the offers are planned', async () => {
    const read: string[] = [];
    const pack: ContentReadPort = {
      ...content,
      getEntries(ids) {
        read.push(...ids.filter((id) => id.startsWith('c_')));
        return content.getEntries(ids);
      },
    };
    const app = await run({ pack });

    await app.mix.setKind('correction', false);
    await app.mix.setKind('correction', true);
    await app.game.start('correction');

    expect(current(app).status).toBe('playing');
    expect(read.length).toBeGreaterThan(GAME_ROUNDS);
    expect(new Set(read).size).toBe(read.length);
  });

  it("says it can't start with fewer than 15 eligible Corrections", async () => {
    const app = await run();
    for (const id of numbered('c_calque', 4)) await app.hide({ kind: 'entry', entryId: id });

    expect(app.game.state.modes[1]).toEqual({
      modeId: 'correction',
      entryKind: 'correction',
      group: 'meaning',
      canStart: false,
      refusal: 'too-few-entries',
    });
  });
});

describe('a Round of «Обери правильне»', () => {
  it("asks a Correction's «people often say» sentence, with its main standard equivalent among four", async () => {
    const rounds = await roundsOfSeeds([1, 2]);

    expect(rounds).toHaveLength(2 * GAME_ROUNDS);
    for (const round of rounds) {
      const asked = askedOf(round);
      expect(optionsOf(round)).toHaveLength(4);
      expect(optionsOf(round)[rightOf(round)]).toEqual({
        text: asked.standardEquivalents[0],
        stressedVowels: [],
      });
      expect(round.answer).toMatchObject({ form: 'pick', correct: rightOf(round) });
    }
  });

  it('highlights the first occurrence of the non-standard form, whatever its case', async () => {
    const rounds = await roundsOfSeeds([1, 2, 3, 4, 5]);
    const highlighted = (id: string) =>
      rounds
        .filter((round) => askedOf(round).id === id)
        .map(({ prompt, highlight, gap }) => ({
          highlight,
          gap,
          text: highlight === undefined ? undefined : prompt.slice(highlight.start, highlight.end),
        }));

    expect(highlighted('c_calque01')[0]).toEqual({
      highlight: { start: 0, end: 10 },
      gap: undefined,
      text: 'На протязі',
    });
    expect(highlighted('c_russian01')[0]).toEqual({
      highlight: { start: 6, end: 19 },
      gap: undefined,
      text: 'приймати міри',
    });
    expect(highlighted('c_calque05')[0]).toEqual({
      highlight: { start: 10, end: 22 },
      gap: undefined,
      text: 'bad calque05',
    });
  });

  // App pass finding 27: «Гружчик» was highlighted inside «Гружчики».
  it('highlights the whole word when the sentence holds the form with an ending after it', async () => {
    const rounds = (await roundsOfSeeds([1, 2, 3, 4, 5])).filter(
      (round) => askedOf(round).id === 'c_surzhyk04',
    );

    expect(rounds.length).toBeGreaterThan(0);
    for (const { prompt, highlight } of rounds) {
      expect(highlight).toEqual({ start: 0, end: 8 });
      expect(prompt.slice(0, 8)).toBe('Гружчики');
    }
  });

  it('highlights nothing when the sentence holds the form inflected', async () => {
    const rounds = (await roundsOfSeeds([1, 2, 3, 4, 5])).filter(
      (round) => askedOf(round).id === 'c_surzhyk03',
    );

    expect(rounds.length).toBeGreaterThan(0);
    for (const round of rounds) expect(round.highlight).toBeUndefined();
  });

  it("never offers one of the asked Correction's own equivalents, nor two options alike", async () => {
    const rounds = await roundsOfSeeds([1, 2, 3, 4, 5, 6]);
    const askingCalque01 = rounds.filter((round) => askedOf(round).id === 'c_calque01');
    expect(askingCalque01.length).toBeGreaterThan(0);

    for (const round of rounds) {
      const texts = optionsOf(round).map(({ text }) => text);
      expect(new Set(texts).size).toBe(4);
      const own = askedOf(round).standardEquivalents;
      expect(texts.filter((text) => own.includes(text))).toEqual([own[0]]);
      expect(texts).not.toContain('good retired');
    }
  });

  it("shows the main standard equivalent and the Correction's explanation once answered", async () => {
    const app = await run();
    await app.game.start('correction');
    const { round } = current(app);
    const wrong = (rightOf(round) + 1) % 4;

    void app.game.answer({ form: 'pick', option: wrong });

    const asked = askedOf(round);
    expect(current(app).round.answer).toEqual({
      form: 'pick',
      chosen: wrong,
      correct: rightOf(round),
      right: false,
      sheet: {
        answer: { text: asked.standardEquivalents[0], stressedVowels: [] },
        example: undefined,
        explanation: `Why ${asked.id.slice(2)} reads better.`,
      },
    });
  });
  it('lists the Round in the Game Review led by the non-standard form', async () => {
    const app = await run();
    await app.game.start('correction');
    const { round } = current(app);
    const wrong = (rightOf(round) + 1) % 4;

    void app.game.answer({ form: 'pick', option: wrong });

    const asked = askedOf(round);
    expect(buildGameReview(current(app).played)).toEqual([
      { number: 1, right: false, word: { text: asked.nonStandardForm, stressedVowels: [] } },
    ]);
  });
});

describe('the Corrections a Game asks about', () => {
  const met = [...numbered('c_calque', 8), ...numbered('c_surzhyk', 6), 'c_official01'];

  it('asks only Corrections in History once 15 eligible ones are there', async () => {
    const app = await run({ records: historyOf([...met, 'w_one']) });

    const rounds = await playGame(app);

    expect(rounds.map((round) => askedOf(round).id).toSorted()).toEqual(met.toSorted());
  });

  it('asks every eligible Correction while fewer than 15 eligible ones are in History', async () => {
    const app = await run({ records: historyOf(met) });
    await app.hide({ kind: 'entry', entryId: 'c_calque08' });

    const rounds = await playGame(app);

    expect(rounds.some((round) => !met.includes(askedOf(round).id))).toBe(true);
    expect(rounds.some((round) => askedOf(round).id === 'c_calque08')).toBe(false);
  });
});

// Spec #461: a wrong answer marks the Entry «Не знаю», in every Game Mode.
describe('the Knowledge Marks «Обери правильне» leaves', () => {
  it('marks the Correction of a wrong answer «Не знаю», due for Review tomorrow', async () => {
    const app = await run();
    await app.game.start('correction');
    const { round } = current(app);

    await app.game.answer({ form: 'pick', option: (rightOf(round) + 1) % optionsOf(round).length });
    await app.game.next();

    expect(app.knowledge.state.shown.get(askedOf(round).id)).toBe('unknown');
    expect(
      app.knowledge.state.learning.map(({ entryId, daysUntilReview }) => [
        entryId,
        daysUntilReview,
      ]),
    ).toEqual([[askedOf(round).id, 1]]);
  });
});

describe('a stress trap in «Обери правильне»', () => {
  it('builds no Round, whatever Corrections it could take its Distractors from', () => {
    const trap = correction('c_trap', 'wrongStress', { standardEquivalents: ['ви́кличе'] });
    const others = ['one', 'two', 'three', 'four'].map((name) => correction(`c_${name}`, 'calque'));

    expect(
      correctionMode.buildRound({
        answer: trap,
        eligible: [trap, ...others],
        next: [],
        weakNext: new Set(),
        upTo: 1,
        round: 1,
        random: seededRandom(1),
        edition: testEdition(),
        comparison: testComparison,
      }),
    ).toBeUndefined();
  });
});

/** A Correction whose standard sentence marks its standard form as a real Edition's content does. */
function marked(
  id: string,
  correctionType: CorrectionType,
  {
    nonStandardForm,
    standardEquivalents,
    nonStandard,
    standard,
  }: {
    nonStandardForm: string;
    standardEquivalents: Correction['standardEquivalents'];
    nonStandard: string;
    standard: string;
  },
): Correction {
  return {
    ...correction(id, correctionType, { nonStandardForm, standardEquivalents }),
    examplePair: { nonStandard, standard },
  };
}

const followers = marked('c_followers', 'calque', {
  nonStandardForm: 'підписчик',
  standardEquivalents: ['підписник', 'читач'],
  nonStandard: 'У каналі тисяча підписчиків.',
  standard: 'У каналі тисяча **підписників**.',
});

const takeIntoAccount = marked('c_account', 'calque', {
  nonStandardForm: 'прийняти до уваги',
  standardEquivalents: ['взяти до уваги'],
  nonStandard: 'Просимо прийняти наші рекомендації до уваги.',
  standard: 'Просимо **взяти** наші рекомендації **до уваги**.',
});

const tookPart = marked('c_part', 'calque', {
  nonStandardForm: 'прийняли участь',
  standardEquivalents: ['взяти участь'],
  nonStandard: 'Прийняли участь усі.',
  standard: '**Взяли участь** усі.',
});

const toKyiv = marked('c_kyiv', 'calque', {
  nonStandardForm: 'в Київ',
  standardEquivalents: ['до Києва'],
  nonStandard: 'Ми їдемо в Київ.',
  standard: 'Ми їдемо **до Києва**.',
});

const distractorPool = ['one', 'two', 'three'].map((name) => correction(`c_${name}`, 'calque'));

/** Three Corrections whose standard sentences mark each main equivalent as its form. */
const inFormPool = (forms: readonly (readonly [string, string])[]) =>
  forms.map(([main, form]) =>
    marked(`c_${main}`, 'calque', {
      nonStandardForm: `not ${main}`,
      standardEquivalents: [main],
      nonStandard: `Say not ${main}.`,
      standard: `Тут **${form}** було.`,
    }),
  );

/** Nouns the sentence inflects as it does «підписників». */
const followersAlike = inFormPool([
  ['учасник', 'учасників'],
  ['слухач', 'слухачів'],
  ['глядач', 'глядачів'],
]);

const roundOf = (answer: Correction, eligible: readonly Correction[] = distractorPool) =>
  correctionMode.buildRound({
    answer,
    eligible: [answer, ...eligible],
    next: [],
    weakNext: new Set(),
    upTo: 1,
    round: 1,
    random: seededRandom(1),
    edition: testEdition(),
    comparison: testComparison,
  });

const rightTextOf = (round: ReturnType<typeof roundOf>) => {
  if (round?.form !== 'pick') throw new Error('No pick Round');
  return round.options[round.correct]?.text;
};

describe('the standard form a Round of «Обери правильне» offers', () => {
  it('offers the standard form as its standard sentence marks it, and shows it once answered', () => {
    const round = roundOf(followers, followersAlike);

    expect(rightTextOf(round)).toBe('підписників');
    expect(round).toMatchObject({
      sheet: { answer: { text: 'підписників', stressedVowels: [] } },
    });
  });

  it('joins a standard form marked in parts with a space, and highlights nothing it cannot find', () => {
    const round = roundOf(takeIntoAccount);

    expect(rightTextOf(round)).toBe('взяти до уваги');
    expect(round).toMatchObject({ sheet: { answer: { text: 'взяти до уваги' } } });
    expect(round?.highlight).toBeUndefined();
  });

  it('writes the first letter in lower case only when the standard form opens its sentence', () => {
    const tookAlike = inFormPool([
      ['дати згоду', 'дали згоду'],
      ['мати рацію', 'мали рацію'],
      ['пити каву', 'пили каву'],
    ]);

    expect(rightTextOf(roundOf(tookPart, tookAlike))).toBe('взяли участь');
    expect(rightTextOf(roundOf(toKyiv))).toBe('до Києва');
  });

  it("offers other Corrections' main equivalents, never one alike the standard form", () => {
    const clash = correction('c_clash', 'calque', { standardEquivalents: ['Підписни́ків'] });
    const round = roundOf(followers, [clash, ...followersAlike]);

    expect(round?.form === 'pick' && round.options.map(({ text }) => text).sort()).toEqual(
      ['глядачів', 'слухачів', 'учасників', 'підписників'].sort(),
    );
  });

  it('offers the main standard equivalent as written when fewer than three Distractors take the form the sentence needs, and shows it once answered', () => {
    const round = roundOf(followers);

    expect(round?.form === 'pick' && round.options.map(({ text }) => text).sort()).toEqual([
      'good one',
      'good three',
      'good two',
      'підписник',
    ]);
    expect(round).toMatchObject({ sheet: { answer: { text: 'підписник' } } });
  });
});

describe('the non-standard form a Round of «Обери правильне» highlights', () => {
  it('is the part the non-standard sentence marks, inflected as the sentence holds it, the marks left out of the prompt', () => {
    const round = roundOf(
      marked('c_understand', 'surzhyk', {
        nonStandardForm: 'понімати',
        standardEquivalents: ['розуміти'],
        nonStandard: 'Я тебе **понімаю**.',
        standard: 'Я тебе **розумію**.',
      }),
    );

    expect(round).toMatchObject({ prompt: 'Я тебе понімаю.', highlight: { start: 7, end: 14 } });
  });

  it('spans a form marked in parts from its first part to its last', () => {
    const round = roundOf(
      marked('c_account', 'calque', {
        nonStandardForm: 'прийняти до уваги',
        standardEquivalents: ['взяти до уваги'],
        nonStandard: '**Прийняти** це **до уваги**.',
        standard: '**Взяти** це **до уваги**.',
      }),
    );

    expect(round).toMatchObject({
      prompt: 'Прийняти це до уваги.',
      highlight: { start: 0, end: 20 },
    });
  });

  it('is found by the non-standard form as written when the sentence marks nothing', () => {
    expect(roundOf(toKyiv)).toMatchObject({
      prompt: 'Ми їдемо в Київ.',
      highlight: { start: 9, end: 15 },
    });
  });
});

describe('the Distractors a Round of «Обери правильне» offers', () => {
  const asWritten = (id: string, main: string) =>
    marked(id, 'calque', {
      nonStandardForm: `not ${main}`,
      standardEquivalents: [main],
      nonStandard: `Say not ${main}.`,
      standard: `Say **${main}**.`,
    });

  it('end like the right form over their last three letters, not two', () => {
    const answer = asWritten('c_dress', 'вбрання');
    const fitting = ['оновлення', 'тренування', 'вподобання'].map((main, index) =>
      asWritten(`c_fit${String(index)}`, main),
    );
    const near = ['пісня', 'вишня', 'кухня'].map((main, index) =>
      asWritten(`c_near${String(index)}`, main),
    );
    for (const seed of [1, 2, 3, 4]) {
      const round = correctionMode.buildRound({
        answer,
        eligible: [answer, ...near, ...fitting],
        next: [],
        weakNext: new Set(),
        upTo: 1,
        round: 1,
        random: seededRandom(seed),
        edition: testEdition(),
        comparison: testComparison,
      });
      if (round?.form !== 'pick') throw new Error('No pick Round');
      expect(round.options.map(({ text }) => text).sort()).toEqual(
        ['вбрання', 'оновлення', 'тренування', 'вподобання'].sort(),
      );
    }
  });
});

describe('the Distractors a Round of an inflected right form offers', () => {
  /** An anglicism whose standard sentence marks its main equivalent inflected as `form`. */
  const inflected = (id: string, main: string, form: string) =>
    marked(id, 'anglicism', {
      nonStandardForm: `not ${main}`,
      standardEquivalents: [main],
      nonStandard: `Say not ${main}.`,
      standard: `Тут **${form}** було.`,
    });

  const offer = marked('c_offer', 'anglicism', {
    nonStandardForm: 'офер',
    standardEquivalents: ['пропозиція'],
    nonStandard: 'Вона отримала офер від нової компанії.',
    standard: 'Вона отримала **пропозицію** від нової компанії.',
  });
  const failure = inflected('c_fail', 'невдача', 'невдачею');
  const loser = inflected('c_loser', 'невдаха', 'невдахою');
  const trick = inflected('c_hack', 'хитрість', 'хитрістю');
  const deadline = inflected('c_deadline', 'термін', 'терміном');

  const distractorsOf = (eligible: readonly Correction[], seed: number) => {
    const round = correctionMode.buildRound({
      answer: offer,
      eligible: [offer, ...eligible],
      next: [],
      weakNext: new Set(),
      upTo: 1,
      round: 1,
      random: seededRandom(seed),
      edition: testEdition(),
      comparison: testComparison,
    });
    if (round?.form !== 'pick') throw new Error('No pick Round');
    return round.options.filter((_, place) => place !== round.correct).map(({ text }) => text);
  };

  const fitting = [
    inflected('c_pitch', 'презентація', 'презентацію'),
    inflected('c_info', 'інформація', 'інформацію'),
    inflected('c_idea', 'ідея', 'ідею'),
  ];

  it('are the shapes inflected like the right form, never a form of another case', () => {
    for (const seed of [1, 2, 3, 4, 5, 6])
      expect(distractorsOf([failure, loser, trick, ...fitting], seed).sort()).toEqual(
        ['ідею', 'інформацію', 'презентацію'].sort(),
      );
  });

  it('are main equivalents as written, the right one too, when only two shapes fit, never a form of another case', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const round = correctionMode.buildRound({
        answer: offer,
        eligible: [offer, failure, loser, trick, ...fitting.slice(0, 2)],
        next: [],
        weakNext: new Set(),
        upTo: 1,
        round: 1,
        random: seededRandom(seed),
        edition: testEdition(),
        comparison: testComparison,
      });
      if (round?.form !== 'pick') throw new Error('No pick Round');
      const texts = round.options.map(({ text }) => text);

      expect(round.options[round.correct]?.text).toBe('пропозиція');
      for (const inflectedForm of ['невдачею', 'невдахою', 'хитрістю', 'презентацію', 'інформацію'])
        expect(texts).not.toContain(inflectedForm);
    }
  });

  it('are main equivalents as written when no shape fits, never two a few letters apart', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const distractors = distractorsOf([failure, loser, trick, deadline], seed);

      expect(distractors).toEqual(expect.arrayContaining(['хитрість', 'термін']));
      expect(['невдача', 'невдаха']).toContain(
        distractors.find((text) => !['хитрість', 'термін'].includes(text)),
      );
    }
  });

  it('still takes two a few letters apart when the pool holds no others', () => {
    expect(distractorsOf([failure, loser, trick], 1).sort()).toEqual(
      ['невдача', 'невдаха', 'хитрість'].sort(),
    );
  });
});

describe('the Distractors a Round of «Обери правильне» offers, by part of speech and form', () => {
  /** The Edition's language, whose reflexive endings tell a reflexive verb. */
  const uk = createTextComparison({
    languageTraits: { sortLocale: 'uk', reflexiveEndings: ['ся', 'сь'] },
    searchLetters: {},
  });

  /** A Correction whose standard sentence marks its main equivalent as `form`. */
  const standing = (
    id: string,
    correctionType: CorrectionType,
    main: string,
    form: string = main,
  ): Correction =>
    marked(id, correctionType, {
      nonStandardForm: `not ${main}`,
      standardEquivalents: [main],
      nonStandard: `Say not ${main}.`,
      standard: `Тут **${form}** було.`,
    });

  const distractorsOf = (
    answer: Correction,
    eligible: readonly Correction[],
    seed: number,
  ): string[] => {
    const round = correctionMode.buildRound({
      answer,
      eligible: [answer, ...eligible],
      next: [],
      weakNext: new Set(),
      upTo: 1,
      round: 1,
      random: seededRandom(seed),
      edition: testEdition(),
      comparison: uk,
    });
    if (round?.form !== 'pick') throw new Error('No pick Round');
    return round.options
      .filter((_, place) => place !== round.correct)
      .map(({ text }) => text)
      .sort();
  };

  const nouns = [
    standing('c_cleaning', 'anglicism', 'прибирання'),
    standing('c_cover', 'anglicism', 'переспів'),
    standing('c_keeper', 'anglicism', 'воротар'),
    standing('c_refund', 'anglicism', 'повернення коштів'),
  ];
  const adjective = standing('c_craft', 'anglicism', 'ремісничий');

  it('are verbs for a verb, a reflexive one too, while other verbs are left', () => {
    const search = standing('c_google', 'anglicism', 'шукати', 'шукав');
    const verbs = [
      standing('c_implement', 'anglicism', 'впроваджувати'),
      standing('c_use', 'anglicism', 'користуватися', 'користуюся'),
    ];
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const distractors = distractorsOf(search, [...nouns, adjective, ...verbs], seed);

      expect(distractors).toEqual(expect.arrayContaining(['впроваджувати', 'користуватися']));
    }
  });

  const followers = standing('c_follower', 'anglicism', 'підписник', 'підписників');
  const teen = standing('c_teen', 'anglicism', 'підліток', 'підлітків');
  const broker = standing('c_broker', 'anglicism', 'посередник', 'посередника');

  it('are nouns in the case the sentence needs while three take it', () => {
    const pool = [
      ...nouns,
      adjective,
      teen,
      broker,
      standing('c_member', 'anglicism', 'учасник', 'учасників'),
      standing('c_listener', 'anglicism', 'слухач', 'слухачів'),
    ];
    for (const seed of [1, 2, 3, 4, 5, 6])
      expect(distractorsOf(followers, pool, seed)).toEqual(
        ['підлітків', 'учасників', 'слухачів'].sort(),
      );
  });

  it('are main equivalents as written, nouns ending like its noun first, when fewer take the case', () => {
    const pool = [...nouns, adjective, teen, broker];
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const distractors = distractorsOf(followers, pool, seed);

      expect(distractors).toEqual(expect.arrayContaining(['підліток', 'посередник']));
      expect(['прибирання', 'переспів', 'воротар', 'повернення коштів', 'ремісничий']).toContain(
        distractors.find((text) => !['підліток', 'посередник'].includes(text)),
      );
    }
  });

  it('take a fitting form of another Correction Type over an unfitting one of the same Type', () => {
    const parts = standing('c_parts', 'surzhyk', 'запчастини');
    const sameType = [
      standing('c_always', 'surzhyk', 'завжди'),
      standing('c_call', 'surzhyk', 'дзвонити'),
      standing('c_fees', 'surzhyk', 'збори'),
    ];
    const otherType = [
      standing('c_news', 'calque', 'новини'),
      standing('c_tires', 'russianism', 'шини'),
      standing('c_pills', 'officialese', 'таблетки'),
    ];
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const distractors = distractorsOf(parts, [...sameType, ...otherType], seed);

      expect(distractors).toEqual(expect.arrayContaining(['новини', 'шини']));
    }
  });

  it('take one of the same Correction Type when it fits as well as one of another', () => {
    const parts = standing('c_parts', 'surzhyk', 'запчастини');
    const pool = [
      standing('c_news', 'calque', 'новини'),
      standing('c_tires', 'russianism', 'шини'),
      standing('c_lines', 'surzhyk', 'лінії'),
      standing('c_bins', 'surzhyk', 'смітники'),
      standing('c_pills', 'officialese', 'таблетки'),
    ];
    for (const seed of [1, 2, 3, 4, 5, 6])
      expect(distractorsOf(parts, pool, seed)).toEqual(['новини', 'смітники', 'шини'].sort());
  });
});

describe('the Distractors a Round of «Обери правильне» offers when few fit its part of speech', () => {
  /** The Edition's language, with the signs that tell its parts of speech. */
  const uk = createTextComparison({
    languageTraits: {
      sortLocale: 'uk',
      reflexiveEndings: ['ся', 'сь'],
      partOfSpeechSigns: {
        verb: { endings: ['ти', 'тися', 'тись'] },
        adjective: { endings: ['ий', 'ній'] },
        adverb: { words: ['легко'] },
        preposition: { words: ['щодо'] },
        conjunction: { words: ['бо'] },
        interjection: { words: ['ого'] },
      },
    },
    searchLetters: {},
  });

  /** A Correction whose standard sentence marks its main equivalent as `form`. */
  const standing = (id: string, main: string, form: string = main): Correction =>
    marked(id, 'anglicism', {
      nonStandardForm: `not ${main}`,
      standardEquivalents: [main],
      nonStandard: `Say not ${main}.`,
      standard: `Тут **${form}** було.`,
    });

  const roundOf = (answer: Correction, eligible: readonly Correction[], seed: number) =>
    correctionMode.buildRound({
      answer,
      eligible: [answer, ...eligible],
      next: [],
      weakNext: new Set(),
      upTo: 1,
      round: 1,
      random: seededRandom(seed),
      edition: testEdition(),
      comparison: uk,
    });

  const distractorsOf = (answer: Correction, eligible: readonly Correction[], seed: number) => {
    const round = roundOf(answer, eligible, seed);
    if (round?.form !== 'pick') throw new Error('No pick Round');
    return round.options
      .filter((_, place) => place !== round.correct)
      .map(({ text }) => text)
      .sort();
  };

  const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
  const wow = standing('c_wow', 'ого');
  const because = standing('c_because', 'бо');
  const regarding = standing('c_regarding', 'щодо');
  const easily = standing('c_easily', 'легко');
  const handy = standing('c_handy', 'зручний');

  it('are never function words or an adverb next to a noun in another case («скамом»)', () => {
    const scam = standing('c_scam', 'шахрайство', 'шахрайством');
    const pool = [
      standing('c_workshop', 'практикум'),
      standing('c_fake', 'підробка'),
      standing('c_screenshot', 'знімок екрана'),
      easily,
      wow,
    ];
    for (const seed of seeds)
      expect(distractorsOf(scam, pool, seed)).toEqual(
        ['знімок екрана', 'підробка', 'практикум'].sort(),
      );
  });

  it('are never interjections, prepositions or conjunctions that end like the answer («приємного апетиту»)', () => {
    const tasty = standing('c_tasty', 'смачного');
    const pool = [
      wow,
      regarding,
      because,
      standing('c_cleaning', 'прибирання'),
      standing('c_cover', 'переспів'),
      standing('c_keeper', 'воротар'),
    ];
    for (const seed of seeds)
      expect(distractorsOf(tasty, pool, seed)).toEqual(
        ['воротар', 'переспів', 'прибирання'].sort(),
      );
  });

  it('are never an adjective among nouns while nouns are left («Ретейл зріс»)', () => {
    const retail = standing('c_retail', 'роздріб');
    const pool = [
      standing('c_fake', 'підробка'),
      standing('c_lifestyle', 'спосіб життя'),
      handy,
      standing('c_keeper', 'воротар'),
    ];
    for (const seed of seeds)
      expect(distractorsOf(retail, pool, seed)).toEqual(
        ['воротар', 'підробка', 'спосіб життя'].sort(),
      );
  });

  it('are phrases of as many words for a phrase, never a lone interjection («Надішли мені скріншот»)', () => {
    const screenshot = standing('c_screenshot', 'знімок екрана');
    const pool = [
      standing('c_backup', 'резервна копія'),
      standing('c_handmade', 'ручна робота'),
      standing('c_stakeholder', 'зацікавлена сторона'),
      wow,
      because,
    ];
    for (const seed of seeds)
      expect(distractorsOf(screenshot, pool, seed)).toEqual(
        ['зацікавлена сторона', 'резервна копія', 'ручна робота'].sort(),
      );
  });

  it('are verbs only for a verb, and no Round with fewer than three', () => {
    const search = standing('c_google', 'шукати', 'шукав');
    const pool = [
      standing('c_implement', 'впроваджувати'),
      standing('c_cover', 'переспів'),
      handy,
      wow,
    ];
    for (const seed of seeds) {
      expect(roundOf(search, pool, seed)).toBe(undefined);
      expect(
        distractorsOf(
          search,
          [...pool, standing('c_read', 'читати'), standing('c_write', 'писати')],
          seed,
        ),
      ).toEqual(['впроваджувати', 'писати', 'читати'].sort());
    }
  });

  it('leave no Round when too few share its part of speech, never another kind in their place', () => {
    const retail = standing('c_retail', 'роздріб');
    const pool = [standing('c_fake', 'підробка'), handy, easily, wow, because, regarding];
    for (const seed of seeds) expect(roundOf(retail, pool, seed)).toBe(undefined);
  });

  it('are function words of the same kind only for a function word', () => {
    const pool = [standing('c_cleaning', 'прибирання'), standing('c_cover', 'переспів'), wow];
    for (const seed of seeds) expect(roundOf(regarding, [because, ...pool], seed)).toBe(undefined);
  });
});

describe('the right option a Round of «Обери правильне» offers when few Distractors take its form', () => {
  /** The Edition's language, with the signs that tell its parts of speech. */
  const uk = createTextComparison({
    languageTraits: {
      sortLocale: 'uk',
      reflexiveEndings: ['ся', 'сь'],
      partOfSpeechSigns: { verb: { endings: ['ти', 'тися', 'тись'] } },
    },
    searchLetters: {},
  });

  /** A Correction whose standard sentence marks its main equivalent as `form`. */
  const standing = (id: string, main: string, form: string = main): Correction =>
    marked(id, 'surzhyk', {
      nonStandardForm: `not ${main}`,
      standardEquivalents: [main],
      nonStandard: `Say not ${main}.`,
      standard: `Тут **${form}** було.`,
    });

  const roundOf = (answer: Correction, eligible: readonly Correction[], seed: number) => {
    const round = correctionMode.buildRound({
      answer,
      eligible: [answer, ...eligible],
      next: [],
      weakNext: new Set(),
      upTo: 1,
      round: 1,
      random: seededRandom(seed),
      edition: testEdition(),
      comparison: uk,
    });
    if (round?.form !== 'pick') throw new Error('No pick Round');
    return {
      right: round.options[round.correct]?.text,
      sheet: round.sheet.answer.text,
      distractors: round.options
        .filter((_, place) => place !== round.correct)
        .map(({ text }) => text)
        .sort(),
    };
  };

  const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
  const infinitives = [
    standing('c_happen', 'траплятися'),
    standing('c_recover', 'отямитися'),
    standing('c_call', 'подзвонити'),
  ];

  it('is the main equivalent as written among infinitives («Ми вечорами смотримо фільми»)', () => {
    const watch = standing('c_watch', 'дивитися', 'дивимося');
    for (const seed of seeds)
      expect(roundOf(watch, infinitives, seed)).toEqual({
        right: 'дивитися',
        sheet: 'дивитися',
        distractors: ['отямитися', 'подзвонити', 'траплятися'],
      });
  });

  it('is the main equivalent as written among infinitives («Співставте ці два поняття»)', () => {
    const compare = marked('c_compare', 'calque', {
      nonStandardForm: 'співставляти',
      standardEquivalents: ['зіставляти'],
      nonStandard: '**Співставте** ці два поняття.',
      standard: '**Зіставте** ці два поняття.',
    });
    for (const seed of seeds) expect(roundOf(compare, infinitives, seed).right).toBe('зіставляти');
  });

  it('stays in the form the sentence needs while three Distractors take that form', () => {
    const watch = standing('c_watch', 'дивитися', 'дивимося');
    const inForm = [
      standing('c_learn', 'вчитися', 'вчимося'),
      standing('c_pray', 'молитися', 'молимося'),
      standing('c_boast', 'хвалитися', 'хвалимося'),
    ];
    for (const seed of seeds)
      expect(roundOf(watch, [...infinitives, ...inForm], seed)).toEqual({
        right: 'дивимося',
        sheet: 'дивимося',
        distractors: ['вчимося', 'молимося', 'хвалимося'],
      });
  });

  it('is the main equivalent as written when only two Distractors take its form, and they come as written too', () => {
    const watch = standing('c_watch', 'дивитися', 'дивимося');
    const inForm = [
      standing('c_learn', 'вчитися', 'вчимося'),
      standing('c_pray', 'молитися', 'молимося'),
    ];
    for (const seed of seeds) {
      const { right, distractors } = roundOf(watch, [...infinitives, ...inForm], seed);

      expect(right).toBe('дивитися');
      expect(distractors).toEqual(expect.arrayContaining(['вчитися', 'молитися']));
      expect(distractors).not.toEqual(expect.arrayContaining(['вчимося']));
    }
  });

  it('keeps a right form as written among nouns as written («Дякую за фідбек»)', () => {
    const feedback = standing('c_feedback', 'відгук');
    const nouns = [
      standing('c_hr', 'кадровик'),
      standing('c_teen', 'підліток', 'підлітків'),
      standing('c_speaker', 'речник'),
    ];
    for (const seed of seeds)
      expect(roundOf(feedback, nouns, seed)).toEqual({
        right: 'відгук',
        sheet: 'відгук',
        distractors: ['кадровик', 'підліток', 'речник'],
      });
  });
});

describe('the Distractors a Round of «Обери правильне» offers by the part of speech of the right option (sim 02.12)', () => {
  /** The Edition's language, with the signs the uk Edition gives the words below. */
  const uk = createTextComparison({
    languageTraits: {
      sortLocale: 'uk',
      reflexiveEndings: ['ся', 'сь'],
      partOfSpeechSigns: {
        verb: { endings: ['ти', 'тися', 'тись'] },
        adjective: { endings: ['ий', 'ній'] },
        adverb: { words: ['поруч', 'теж', 'також', 'досить', 'днями', 'легко'] },
        preposition: { words: ['упродовж', 'завдяки', 'протягом', 'залежно', 'щодо', 'від', 'по'] },
        conjunction: { words: ['бо', 'як'] },
        particle: { words: ['лише'] },
        interjection: { words: ['ого', 'ой', 'ах', 'ух'] },
      },
    },
    searchLetters: {},
  });

  /** A Correction whose standard sentence marks its main equivalent as written. */
  const standing = (id: string, main: string): Correction =>
    marked(id, 'anglicism', {
      nonStandardForm: `not ${main}`,
      standardEquivalents: [main],
      nonStandard: `Say not ${main}.`,
      standard: `Тут **${main}** було.`,
    });

  const roundOf = (answer: Correction, eligible: readonly Correction[], seed: number) =>
    correctionMode.buildRound({
      answer,
      eligible: [answer, ...eligible],
      next: [],
      weakNext: new Set(),
      upTo: 1,
      round: 1,
      random: seededRandom(seed),
      edition: testEdition(),
      comparison: uk,
    });

  const distractorsOf = (answer: Correction, eligible: readonly Correction[], seed: number) => {
    const round = roundOf(answer, eligible, seed);
    if (round?.form !== 'pick') throw new Error('No pick Round');
    return round.options
      .filter((_, place) => place !== round.correct)
      .map(({ text }) => text)
      .sort();
  };

  const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
  const of = (main: string) => standing(`c_${main}`, main);

  it('are adverbs for an adverb («Хлопець стояв рядом» → поруч)', () => {
    const pool = ['їжа нашвидкуруч', 'завідувач', 'користувач', 'теж', 'також', 'досить'].map(of);
    for (const seed of seeds)
      expect(distractorsOf(of('поруч'), pool, seed)).toEqual(['досить', 'також', 'теж'].sort());
  });

  it('leave no Round for an adverb with too few adverbs, never a preposition or a noun filling in («Я тоже піду» → теж)', () => {
    const pool = ['кошик', 'розпродаж', 'упродовж', 'поруч'].map(of);
    for (const seed of seeds) expect(roundOf(of('теж'), pool, seed)).toBe(undefined);
  });

  it('are never an adverb or a preposition for a noun while nouns are left («Мультитаскінг»)', () => {
    const pool = ['досить', 'хитрість', 'можливість', 'відступ від теми', 'залежно від'].map(of);
    for (const seed of seeds)
      expect(distractorsOf(of('багатозадачність'), pool, seed)).toEqual(
        ['відступ від теми', 'можливість', 'хитрість'].sort(),
      );
  });

  it('leave no Round for an adverb among prepositions and phrases of another head («на днях» → днями)', () => {
    const pool = ['завдяки', 'двома словами', 'відступ від теми', 'залежно від', 'шахрайство'].map(
      of,
    );
    for (const seed of seeds) expect(roundOf(of('днями'), pool, seed)).toBe(undefined);
  });

  it('are other interjections alone for an interjection («Вау» → ого)', () => {
    const pool = ['ой', 'ах', 'ух', 'лише', 'бо', 'щодо', 'легко', 'шахрайство'].map(of);
    for (const seed of seeds)
      expect(distractorsOf(of('ого'), pool, seed)).toEqual(['ах', 'ой', 'ух'].sort());
  });

  it('leave no Round for an interjection with too few others, never a particle, an adverb, a noun, a preposition or a conjunction in their place', () => {
    const pool = ['ой', 'лише', 'бо', 'щодо', 'як', 'легко', 'теж', 'шахрайство'].map(of);
    for (const seed of seeds) expect(roundOf(of('ого'), pool, seed)).toBe(undefined);
  });
});

describe('the Distractors a Round of «Обери правильне» offers for a noun', () => {
  /** The Edition's language, with the classes of nouns that take the same case forms. */
  const uk = createTextComparison({
    languageTraits: {
      sortLocale: 'uk',
      partOfSpeechSigns: { verb: { endings: ['ти'] } },
      nounClasses: {
        masculine: ['відгук', 'цінник', 'рецепт', 'обід'],
        masculineAnimate: ['кадровик', 'речник', 'підліток'],
        feminine: ['сторона'],
      },
    },
    searchLetters: {},
  });
  const noun = (id: string, main: string): Correction =>
    marked(id, 'calque', {
      nonStandardForm: `not ${main}`,
      standardEquivalents: [main],
      nonStandard: `Дякую за not ${main}.`,
      standard: `Дякую за **${main}**.`,
    });
  const roundOf = (answer: Correction, eligible: readonly Correction[], seed: number) =>
    correctionMode.buildRound({
      answer,
      eligible: [answer, ...eligible],
      next: [],
      weakNext: new Set(),
      upTo: 1,
      round: 1,
      random: seededRandom(seed),
      edition: testEdition(),
      comparison: uk,
    });
  const feedback = noun('c_feedback', 'відгук');
  const pool = [
    noun('c_hr', 'кадровик'),
    noun('c_speaker', 'речник'),
    noun('c_stakeholder', 'зацікавлена сторона'),
    noun('c_price', 'цінник'),
    noun('c_recipe', 'рецепт'),
    noun('c_seek', 'шукати'),
    noun('c_unknown', 'щось'),
  ];

  it('are nouns of the right one’s class alone, whatever else is left', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const round = roundOf(feedback, [...pool, noun('c_lunch', 'обід')], seed);
      if (round?.form !== 'pick') throw new Error('No pick Round');

      expect(round.options.map(({ text }) => text).sort()).toEqual(
        ['відгук', 'обід', 'рецепт', 'цінник'].sort(),
      );
    }
  });

  it('leave no Round with fewer than three of them', () => {
    for (const seed of [1, 2, 3]) expect(roundOf(feedback, pool, seed)).toBe(undefined);
  });

  it('are words no class lists either for a right option no class lists, its part of speech unknown', () => {
    for (const seed of [1, 2, 3]) {
      const round = roundOf(
        noun('c_other', 'щастя'),
        [...pool, noun('c_joy', 'радість'), noun('c_calm', 'спокій')],
        seed,
      );
      if (round?.form !== 'pick') throw new Error('No pick Round');

      expect(round.options.map(({ text }) => text).sort()).toEqual(
        ['щастя', 'щось', 'радість', 'спокій'].sort(),
      );
    }
  });
});

describe('the Distractors a Round of «Обери правильне» offers by the right option’s head (sim replay 02.12)', () => {
  /** The Edition's language, with the signs and noun classes the uk Edition gives the words below. */
  const uk = createTextComparison({
    languageTraits: {
      sortLocale: 'uk',
      reflexiveEndings: ['ся', 'сь'],
      partOfSpeechSigns: {
        verb: { endings: ['ти', 'тися', 'тись', 'чи'] },
        adjective: { endings: ['ий', 'ній'] },
        adverb: {
          words: ['раптом', 'загалом', 'тепер', 'легко'],
          phrases: ['до речі', 'одне слово', 'між іншим'],
        },
        preposition: {
          words: ['з', 'на', 'до', 'між', 'протягом', 'згідно', 'відповідно'],
          phrases: ['зважаючи на'],
        },
      },
      nounClasses: {
        masculine: ['приклад', 'наказ', 'рік'],
        feminine: ['задача'],
        neuter: ['запитання', "м'ясо", 'слово'],
        plural: ['помилки'],
      },
    },
    searchLetters: {},
  });

  /** A Correction whose standard sentence marks its main equivalent as written. */
  const of = (main: string): Correction =>
    marked(`c_${main}`, 'calque', {
      nonStandardForm: `not ${main}`,
      standardEquivalents: [main],
      nonStandard: `Say not ${main}.`,
      standard: `Тут **${main}** було.`,
    });

  const roundOf = (main: string, pool: readonly string[], seed: number) =>
    correctionMode.buildRound({
      answer: of(main),
      eligible: [of(main), ...pool.map(of)],
      next: [],
      weakNext: new Set(),
      upTo: 1,
      round: 1,
      random: seededRandom(seed),
      edition: testEdition(),
      comparison: uk,
    });

  const distractorsOf = (main: string, pool: readonly string[], seed: number): string[] => {
    const round = roundOf(main, pool, seed);
    if (round?.form !== 'pick') throw new Error('No pick Round');
    return round.options
      .filter((_, place) => place !== round.correct)
      .map(({ text }) => text)
      .sort();
  };

  const seeds = [1, 2, 3, 4, 5, 6, 7, 8];

  it('are no verb phrases for a preposition («Виходячи з бюджету» → зважаючи на)', () => {
    const verbs = ['ставити запитання', 'наводити приклад', "розв'язати задачу"];
    for (const seed of seeds) {
      expect(roundOf('зважаючи на', verbs, seed)).toBe(undefined);
      expect(
        distractorsOf(
          'зважаючи на',
          [...verbs, 'згідно з наказом', 'протягом року', 'відповідно до'],
          seed,
        ),
      ).toEqual(['відповідно до', 'згідно з наказом', 'протягом року'].sort());
    }
  });

  it('are no prepositional phrases for an adverb («Вдруг» → раптом)', () => {
    const pool = ['загалом', 'згідно з наказом', 'протягом року'];
    for (const seed of seeds) {
      expect(roundOf('раптом', pool, seed)).toBe(undefined);
      expect(distractorsOf('раптом', [...pool, 'тепер', 'легко'], seed)).toEqual(
        ['загалом', 'легко', 'тепер'].sort(),
      );
    }
  });

  it('are no noun phrases for a discourse word («Кстаті» → до речі)', () => {
    const pool = ["жорстке м'ясо", 'одне слово', 'численні помилки'];
    for (const seed of seeds) {
      expect(roundOf('до речі', pool, seed)).toBe(undefined);
      expect(distractorsOf('до речі', [...pool, 'між іншим', 'загалом'], seed)).toEqual(
        ['загалом', 'між іншим', 'одне слово'].sort(),
      );
    }
  });
});

describe('«Обери правильне» planned again over the same Corrections', () => {
  /** The test comparison with every call of it counted, a fresh one each time, so nothing is kept from another test. */
  function countedComparison() {
    const comparison = createTextComparison(testEdition());
    const calls = { count: 0 };
    const counted = new Proxy(comparison, {
      get(target, property, receiver) {
        const value: unknown = Reflect.get(target, property, receiver);
        if (typeof value !== 'function') return value;
        return (...args: unknown[]) => {
          calls.count += 1;
          const result: unknown = Reflect.apply(value, target, args);
          return result;
        };
      },
    });
    return { comparison: counted, calls };
  }

  const corrections = numbered('c_calque', 40).map((id) => correction(id, 'calque'));
  const [answer] = corrections;
  const roundOf = (comparison: TextComparison, seed: number) => {
    if (answer === undefined) throw new Error('No answer');
    return correctionMode.buildRound({
      answer,
      eligible: corrections,
      next: [],
      weakNext: new Set(),
      upTo: 1,
      round: 1,
      random: seededRandom(seed),
      edition: testEdition(),
      comparison,
    });
  };

  it('reads each Correction once per comparison, so a Mix change never reads them all again', () => {
    const { comparison, calls } = countedComparison();
    roundOf(comparison, 1);
    const first = calls.count;
    roundOf(comparison, 2);

    expect(first).toBeGreaterThan(corrections.length);
    expect(calls.count - first).toBeLessThan(corrections.length);
  });

  it('builds the same Rounds as a comparison that kept nothing', () => {
    const warm = countedComparison().comparison;
    for (const seed of [1, 2, 3]) roundOf(warm, seed);
    for (const seed of [4, 5, 6]) {
      const round = roundOf(warm, seed);
      expect(round).toBeDefined();
      expect(round).toEqual(roundOf(countedComparison().comparison, seed));
    }
  });
});
