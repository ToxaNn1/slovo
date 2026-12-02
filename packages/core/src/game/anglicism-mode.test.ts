import { describe, expect, it } from 'vitest';

import type { Correction, CorrectionType } from '@slovo/contracts';

import {
  buildGameReview,
  GAME_ROUNDS,
  openComposition,
  type Composition,
  type CurrentGame,
  type Round,
  type RoundOption,
} from '../index';
import { createMemoryContentPort } from '../testing';
import { optionsOf, seededRandom, testComparison, testEdition } from '../test-support';
import { createTextComparison } from '../text/text-comparison';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import { anglicismMode } from './anglicism-mode';

function correction(id: string, correctionType: CorrectionType, first = false): Correction {
  const name = id.slice(2);
  return {
    kind: 'correction',
    id,
    nonStandardForm: `bad ${name}`,
    correctionType,
    standardEquivalents: [`good ${name}`],
    explanation: `Why ${name} reads better.`,
    examplePair: {
      nonStandard: first ? `Bad ${name} is what they said.` : `They said bad ${name} again.`,
      standard: `They said ${name}.`,
    },
    categoryId: 'everyday',
    sources: [{ title: 'Test source' }],
    literaryUses: [],
    retired: false,
  };
}

/** The 15 anglicisms, just enough for a Game; the last one opens its sentence. */
const anglicisms = Array.from({ length: GAME_ROUNDS }, (_, index) =>
  correction(
    `c_anglicism${String(index + 1).padStart(2, '0')}`,
    'anglicism',
    index === GAME_ROUNDS - 1,
  ),
);

/** Corrections of other Correction Types, which the mode never asks about nor offers. */
const others = [
  ...Array.from({ length: 10 }, (_, index) => correction(`c_calque${String(index + 1)}`, 'calque')),
  correction('c_surzhyk1', 'surzhyk'),
];

const corrections = [...anglicisms, ...others];

const mainOf = ({ standardEquivalents }: Correction) => standardEquivalents[0];

/** An anglicism whose «people often say» sentence doesn't hold it. */
const unmarked: Correction = {
  ...correction('c_anglicismUnmarked', 'anglicism'),
  examplePair: { nonStandard: 'They said it again.', standard: 'They said it.' },
};

/** An anglicism with a capital past its first letter: «bad anglicismInner». */
const innerCapital = correction('c_anglicismInner', 'anglicism');

/** An anglicism whose own equivalents leave only two other anglicisms for its Distractors. */
const crowded: Correction = {
  ...correction('c_anglicismCrowded', 'anglicism'),
  standardEquivalents: [
    'good anglicismCrowded',
    ...[...anglicisms.slice(2), unmarked, innerCapital].map(mainOf),
  ],
};

/** The anglicisms a run adds to the pack when asked. */
const extras = [unmarked, innerCapital, crowded];

/** The Core composition of one app run, every Feature Switch on but those turned off. */
async function run({
  seed = 7,
  off = [],
  correctionsInMix = true,
  withExtras = false,
}: {
  seed?: number;
  off?: readonly string[];
  correctionsInMix?: boolean;
  withExtras?: boolean;
} = {}): Promise<Composition> {
  const app = await openComposition({
    content: createMemoryContentPort({
      corrections: withExtras ? [...corrections, ...extras] : corrections,
    }),
    edition: testEdition({
      isFeatureEnabled: (feature) => !off.includes(feature),
      userSettingDefaults: { mix: { categoryIds: [], kinds: { correction: correctionsInMix } } },
    }),
    userState: await openUserState({ port: createMemoryUserStatePort(new Map()) }),
    clock: {
      now: () => new Date('2026-10-27T09:00:00+02:00'),
      timeZone: () => 'Europe/Kyiv',
    },
    random: seededRandom(seed),
  });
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

function current(app: Composition): CurrentGame {
  const game = app.game.state.current;
  if (game === undefined) throw new Error('No Game in play');
  return game;
}

const anglicismOffer = (app: Composition) =>
  app.game.state.modes.find(({ modeId }) => modeId === 'anglicism');

/** The Correction the Round asks about, by its «people often say» sentence. */
function askedOf({ prompt }: Round): Correction {
  const asked = [...corrections, ...extras].find((c) => c.examplePair.nonStandard === prompt);
  if (asked === undefined) throw new Error(`No Correction says «${prompt}»`);
  return asked;
}

/** Where the anglicism stands in its «people often say» sentence, case ignored. */
const atOf = ({ examplePair, nonStandardForm }: Correction): number =>
  examplePair.nonStandard.toLowerCase().indexOf(nonStandardForm.toLowerCase());

/** The replacement an option puts in the sentence, as the range it tells marks it. */
function replacementOf({ text, highlight }: RoundOption): string {
  if (highlight === undefined) throw new Error(`The option «${text}» tells no replacement`);
  return text.slice(highlight.start, highlight.end);
}

const rightOf = (round: Round) =>
  optionsOf(round).findIndex(
    (option) =>
      (option.highlight === undefined ? option.text : replacementOf(option)).toLowerCase() ===
      askedOf(round).standardEquivalents[0].toLowerCase(),
  );

/** Starts «Англіцизми» and plays it to its end, always right, keeping each answered Round. */
async function playGame(app: Composition): Promise<Round[]> {
  await app.game.start('anglicism');
  const rounds: Round[] = [];
  while (current(app).status === 'playing') {
    await app.game.answer({ form: 'pick', option: rightOf(current(app).round) });
    rounds.push(current(app).round);
    if (current(app).status === 'answered') await app.game.next();
  }
  return rounds;
}

describe('«Англіцизми» on offer', () => {
  it('is offered when the Edition turns the mode on', async () => {
    const app = await run();

    expect(anglicismOffer(app)).toEqual({
      modeId: 'anglicism',
      entryKind: 'correction',
      group: 'new',
      canStart: true,
    });
  });

  it('is off with its Feature Switch off', async () => {
    const app = await run({ off: ['gameAnglicism'] });

    expect(anglicismOffer(app)).toBeUndefined();
  });

  it('is off when the Edition turns Corrections off', async () => {
    const app = await run({ off: ['corrections'] });

    expect(anglicismOffer(app)).toBeUndefined();
  });

  it("says it can't start with fewer than 15 anglicisms, other Corrections not counted", async () => {
    const app = await run();
    await app.hide({ kind: 'entry', entryId: 'c_anglicism01' });

    expect(anglicismOffer(app)).toEqual({
      modeId: 'anglicism',
      entryKind: 'correction',
      group: 'new',
      canStart: false,
      refusal: 'too-few-entries',
    });
    expect(app.game.state.modes.find(({ modeId }) => modeId === 'correction')).toMatchObject({
      canStart: true,
    });

    await app.game.start('anglicism');

    expect(app.game.state.current).toBeUndefined();
  });

  it("can't start while Corrections are out of the Mix, says so, and can once they are back", async () => {
    const app = await run({ correctionsInMix: false });

    expect(anglicismOffer(app)).toEqual({
      modeId: 'anglicism',
      entryKind: 'correction',
      group: 'new',
      canStart: false,
      refusal: 'corrections-out-of-mix',
    });

    await app.mix.setKind('correction', true);

    expect(anglicismOffer(app)).toMatchObject({ canStart: true });
  });
});

describe('a Round of «Англіцизми»', () => {
  it('asks about every anglicism once, with only anglicisms as options', async () => {
    const standards = new Set(anglicisms.map(({ standardEquivalents }) => standardEquivalents[0]));
    for (const seed of [1, 2, 3]) {
      const app = await run({ seed });
      const rounds = await playGame(app);

      expect(rounds).toHaveLength(GAME_ROUNDS);
      expect(new Set(rounds.map((round) => askedOf(round).id))).toEqual(
        new Set(anglicisms.map(({ id }) => id)),
      );
      for (const round of rounds) {
        const asked = askedOf(round);
        expect(round).toMatchObject({
          form: 'pick',
          entryKind: 'correction',
          prompt: asked.examplePair.nonStandard,
          highlight: { start: atOf(asked), end: atOf(asked) + asked.nonStandardForm.length },
        });
        expect(optionsOf(round)).toHaveLength(4);
        for (const option of optionsOf(round))
          expect(standards.has(replacementOf(option).toLowerCase())).toBe(true);
      }
      expect(current(app)).toMatchObject({ lives: 3, status: 'won' });
    }
  });

  it("offers the sentence with each replacement in the anglicism's place, telling the replacement's range", async () => {
    const app = await run();
    await app.game.start('anglicism');
    const { round } = current(app);
    const asked = askedOf(round);
    const sentence = asked.examplePair.nonStandard;
    const at = atOf(asked);

    for (const option of optionsOf(round)) {
      const replacement = replacementOf(option);
      expect(option.stressedVowels).toEqual([]);
      expect(option.highlight?.start).toBe(at);
      expect(option.text).toBe(
        sentence.slice(0, at) + replacement + sentence.slice(at + asked.nonStandardForm.length),
      );
    }
    expect(
      replacementOf(optionsOf(round)[rightOf(round)] ?? { text: '', stressedVowels: [] }),
    ).toBe(asked.standardEquivalents[0]);
  });

  it('opens the sentence with a capital when the anglicism did', async () => {
    const app = await run();
    const rounds = await playGame(app);
    const first = rounds.find((round) => askedOf(round).id === 'c_anglicism15');

    expect(first === undefined ? [] : optionsOf(first).map(replacementOf)).toEqual(
      expect.arrayContaining([expect.stringMatching(/^Good /u)]),
    );
    for (const option of first === undefined ? [] : optionsOf(first)) {
      expect(option.text).toMatch(/^Good .* is what they said\.$/u);
      expect(option.highlight?.start).toBe(0);
    }
    expect(first).toBeDefined();
  });

  it('offers bare replacements for an anglicism its sentence does not hold, keeps a replacement in lower case past a capital inside the anglicism, and never asks one short of other anglicisms for its Distractors', async () => {
    const rounds: Round[] = [];
    for (const seed of [1, 2, 3, 4])
      rounds.push(...(await playGame(await run({ seed, withExtras: true }))));
    const asking = (asked: Correction) => rounds.filter((round) => askedOf(round) === asked);
    const standards = new Set([...anglicisms, ...extras].map(mainOf));

    expect(asking(unmarked).length).toBeGreaterThan(0);
    for (const round of asking(unmarked)) {
      expect(round).toMatchObject({ highlight: undefined });
      for (const option of optionsOf(round)) {
        expect(option.highlight).toBeUndefined();
        expect(standards.has(option.text)).toBe(true);
      }
    }
    expect(asking(innerCapital).length).toBeGreaterThan(0);
    for (const round of asking(innerCapital)) {
      for (const option of optionsOf(round)) expect(option.text).toMatch(/^They said good /u);
    }
    expect(asking(crowded)).toEqual([]);
  });

  it('marks the anglicism of a wrong pick «Не знаю», moves no Review and shows the explanation', async () => {
    const app = await run();
    await app.game.start('anglicism');
    const { round } = current(app);
    const asked = askedOf(round);

    await app.game.answer({ form: 'pick', option: (rightOf(round) + 1) % optionsOf(round).length });

    expect(current(app).lives).toBe(2);
    expect(current(app).round.answer).toMatchObject({
      right: false,
      sheet: {
        answer: { text: asked.standardEquivalents[0], stressedVowels: [] },
        explanation: asked.explanation,
      },
    });
    expect(app.knowledge.state.shown.get(asked.id)).toBe('unknown');
    expect(app.knowledge.state.due).toEqual([]);
    expect(buildGameReview(current(app).played)).toMatchObject([{ number: 1, right: false }]);
  });

  // The weak Entries take places drawn at random among the first 15 Rounds.
  it('asks about the anglicisms the reader marked «Не знаю» at places drawn among the first 15 Rounds, never about other weak Corrections', async () => {
    const weak = ['c_anglicism03', 'c_anglicism07', 'c_anglicism12'];
    const places: number[] = [];
    for (const seed of [1, 2, 3, 4]) {
      const app = await run({ seed });
      for (const id of [...weak, 'c_calque1', 'c_surzhyk1']) await app.knowledge.tap(id, 'unknown');

      const asked = (await playGame(app)).map((round) => askedOf(round).id);

      expect(asked.every((id) => id.startsWith('c_anglicism'))).toBe(true);
      places.push(...weak.map((one) => asked.indexOf(one)));
    }

    expect(places.every((place) => place >= 0 && place < 15)).toBe(true);
    expect(places.some((place) => place >= weak.length)).toBe(true);
  });
});

/** An anglicism whose standard sentence marks its standard form inflected. */
const inflected = (id: string, nonStandard: string, standard: string): Correction => ({
  ...correction(id, 'anglicism'),
  nonStandardForm: 'фоловер',
  standardEquivalents: ['підписник'],
  examplePair: { nonStandard, standard },
});

/** An anglicism whose standard sentence marks its main equivalent as `form`. */
const markedAs = (id: string, main: string, form: string, rest: string): Correction => ({
  ...correction(id, 'anglicism'),
  standardEquivalents: [main],
  examplePair: { nonStandard: `not ${main}${rest}`, standard: `**${form}**${rest}` },
});

const anglicismRoundOf = (answer: Correction, eligible = anglicisms.slice(0, 3)) =>
  anglicismMode.buildRound({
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

describe('the standard form a Round of «Англіцизми» puts in its sentence', () => {
  /** Anglicisms whose sentences inflect their standard forms as «підписників». */
  const followersAlike = [
    markedAs('c_members', 'учасник', 'учасників', ' тут.'),
    markedAs('c_listeners', 'слухач', 'слухачів', ' тут.'),
    markedAs('c_viewers', 'глядач', 'глядачів', ' тут.'),
  ];

  it('puts the standard form in as its standard sentence marks it and shows it once answered', () => {
    const round = anglicismRoundOf(
      inflected('c_followers', 'У неї тисяча фоловерів.', 'У неї тисяча **підписників**.'),
      followersAlike,
    );

    expect(round?.form === 'pick' && round.options[round.correct]?.text).toBe(
      'У неї тисяча підписників.',
    );
    expect(round).toMatchObject({ sheet: { answer: { text: 'підписників' } } });
  });

  it('opens the sentence with a capital where the anglicism did, whatever case the standard form opens with', () => {
    const round = anglicismRoundOf(
      inflected('c_opening', 'Фоловери прийшли.', '**Підписники** прийшли.'),
      [
        markedAs('c_members', 'учасник', 'Учасники', ' прийшли.'),
        markedAs('c_singers', 'співак', 'Співаки', ' прийшли.'),
        markedAs('c_workers', 'робітник', 'Робітники', ' прийшли.'),
      ],
    );

    expect(round?.form === 'pick' && round.options[round.correct]?.text).toBe(
      'Підписники прийшли.',
    );
    expect(round).toMatchObject({ sheet: { answer: { text: 'підписники' } } });
  });
});

/** An anglicism of the Edition's language whose standard sentence marks its standard form. */
const ukrainian = (
  id: string,
  nonStandardForm: string,
  main: string,
  [nonStandard, standard]: readonly [string, string],
): Correction => ({
  ...correction(id, 'anglicism'),
  nonStandardForm,
  standardEquivalents: [main],
  examplePair: { nonStandard, standard },
});

const fastFood = ukrainian('c_fastFood', 'фаст-фуд', 'їжа нашвидкуруч', [
  'Ми перекусили фаст-фудом у дорозі.',
  'Ми перекусили **їжею нашвидкуруч** у дорозі.',
]);

const goalkeeper = ukrainian('c_goalkeeper', 'голкіпер', 'воротар', [
  'Голкіпер відбив пенальті.',
  '**Воротар** відбив пенальті.',
]);

/** Anglicisms whose standard forms fit «їжею нашвидкуруч» or not, by their sentences' forms. */
const fitting = [
  ukrainian('c_loser', 'лузер', 'невдаха', ['Не почувайся лузером.', 'Не почувайся **невдахою**.']),
  ukrainian('c_stakeholder', 'стейкхолдер', 'зацікавлена сторона', [
    'Погодь зі стейкхолдером.',
    'Погодь із **зацікавленою стороною**.',
  ]),
  ukrainian('c_coffee', 'кофі', 'кава', ['Снідаю кофі.', 'Снідаю **кавою**.']),
];

const unfitting = [
  ukrainian('c_fake', 'фейк', 'підробка', ['Це фейк.', 'Це **підробка**.']),
  ukrainian('c_wow', 'вау', 'ого', ['Вау, гарно!', '**Ого**, гарно!']),
  ukrainian('c_device', 'девайс', 'пристрій', ['Новий девайс.', 'Новий **пристрій**.']),
  ukrainian('c_discount', 'дисконт', 'знижка', ['Даємо дисконт.', 'Даємо **знижку**.']),
];

const replacementsOf = (answer: Correction, eligible: readonly Correction[], seed: number) => {
  const round = anglicismMode.buildRound({
    answer,
    eligible: [answer, ...eligible],
    next: [],
    weakNext: new Set(),
    upTo: 1,
    round: 1,
    random: seededRandom(seed),
    edition: testEdition(),
    comparison: testComparison,
  });
  if (round?.form !== 'pick') throw new Error('No pick Round');
  return round.options.map(replacementOf).sort();
};

describe('the Distractors a Round of «Англіцизми» puts in its sentence', () => {
  it('fit the form the sentence needs, taken as other anglicisms’ sentences mark them', () => {
    for (const seed of [1, 2, 3, 4, 5])
      expect(replacementsOf(fastFood, [...unfitting, ...fitting], seed)).toEqual(
        ['їжею нашвидкуруч', 'зацікавленою стороною', 'кавою', 'невдахою'].sort(),
      );
  });

  it('are other anglicisms’ main equivalents where the sentence needs the standard form as it is', () => {
    for (const seed of [1, 2, 3])
      for (const replacement of replacementsOf(goalkeeper, [...fitting, ...unfitting], seed))
        expect([
          'Воротар',
          'Невдаха',
          'Зацікавлена сторона',
          'Кава',
          'Підробка',
          'Ого',
          'Пристрій',
          'Знижка',
        ]).toContain(replacement);
  });
});

describe('the Distractors a Round of «Англіцизми» puts in a sentence that needs a verb', () => {
  /** The Edition's language, whose reflexive endings tell a reflexive verb. */
  const uk = createTextComparison({
    languageTraits: { sortLocale: 'uk', reflexiveEndings: ['ся', 'сь'] },
    searchLetters: {},
  });
  const google = ukrainian('c_google', 'гуглити', 'шукати', [
    'Я довго **гуглив** цей рецепт.',
    'Я довго **шукав** цей рецепт.',
  ]);
  const verbs = [
    ukrainian('c_implement', 'імплементувати', 'впроваджувати', [
      'Уряд обіцяє імплементувати правила.',
      'Уряд обіцяє **впроваджувати** правила.',
    ]),
    ukrainian('c_use', 'юзати', 'користуватися', [
      'Я давно юзаю цей застосунок.',
      'Я давно **користуюся** цим застосунком.',
    ]),
  ];
  const nouns = [
    ukrainian('c_cleaning', 'клінінг', 'прибирання', [
      'Замовили клінінг.',
      'Замовили **прибирання**.',
    ]),
    ukrainian('c_cover', 'кавер', 'переспів', [
      'Гурт виконав кавер.',
      'Гурт виконав **переспів**.',
    ]),
    ukrainian('c_craft', 'крафтовий', 'ремісничий', ['Крафтовий сир.', '**Ремісничий** сир.']),
  ];

  it('are verbs, a reflexive one too, while other anglicisms are verbs, the right one as written among infinitives', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const round = anglicismMode.buildRound({
        answer: google,
        eligible: [google, ...nouns, ...verbs],
        next: [],
        weakNext: new Set(),
        upTo: 1,
        round: 1,
        random: seededRandom(seed),
        edition: testEdition(),
        comparison: uk,
      });
      if (round?.form !== 'pick') throw new Error('No pick Round');

      expect(round.options.map(replacementOf)).toEqual(
        expect.arrayContaining(['шукати', 'впроваджувати', 'користуватися']),
      );
    }
  });
});

describe('the sentences a Round of «Англіцизми» offers', () => {
  const workout = ukrainian('c_workout', 'воркаут', 'тренування', [
    '**Ранковий воркаут** триває годину.',
    '**Ранкове тренування** триває годину.',
  ]);

  /** Anglicisms whose sentences mark their standard forms as «Ранкове тренування». */
  const alike = [
    ukrainian('c_reading', 'рідінг', 'читання', ['Вечірній рідінг.', '**Вечірнє читання**.']),
    ukrainian('c_cleaning', 'клінінг', 'прибирання', ['Клінінг.', '**Щотижневе прибирання**.']),
    ukrainian('c_swimming', 'свімінг', 'плавання', ['Свімінг.', '**Ранкове плавання**.']),
  ];

  const roundAbout = (answer: Correction) => {
    const round = anglicismMode.buildRound({
      answer,
      eligible: [answer, ...unfitting, ...alike],
      next: [],
      weakNext: new Set(),
      upTo: 1,
      round: 1,
      random: seededRandom(1),
      edition: testEdition(),
      comparison: testComparison,
    });
    if (round?.form !== 'pick') throw new Error('No pick Round');
    return round;
  };

  it("offers the editor's standard sentence as the right one, so no neighbour of the form is left unagreed", () => {
    const round = roundAbout(workout);

    expect(round.prompt).toBe('Ранковий воркаут триває годину.');
    expect(round.highlight).toEqual({ start: 0, end: 16 });
    expect(round.options[round.correct]).toEqual({
      text: 'Ранкове тренування триває годину.',
      stressedVowels: [],
      highlight: { start: 0, end: 18 },
    });
  });

  it("puts each Distractor in the standard sentence's frame in place of its marked form", () => {
    const round = roundAbout(workout);

    for (const option of round.options) expect(option.text.endsWith(' триває годину.')).toBe(true);
    expect(round.options.map(replacementOf)).toContain('Ранкове тренування');
  });
});

describe('the Distractors a Round of «Англіцизми» puts in a sentence that needs a noun', () => {
  /** The Edition's language, with the signs that tell its parts of speech. */
  const uk = createTextComparison({
    languageTraits: {
      sortLocale: 'uk',
      partOfSpeechSigns: {
        adjective: { endings: ['ий', 'ній'] },
        interjection: { words: ['ого'] },
      },
    },
    searchLetters: {},
  });
  const retail = ukrainian('c_retail', 'ретейл', 'роздріб', ['Ретейл зріс.', '**Роздріб** зріс.']);
  const others = [
    ukrainian('c_fake', 'фейк', 'підробка', ['Це фейк.', 'Це **підробка**.']),
    ukrainian('c_lifestyle', 'лайфстайл', 'спосіб життя', [
      'Мій лайфстайл.',
      'Мій **спосіб життя**.',
    ]),
    ukrainian('c_handy', 'юзабельний', 'зручний', ['Юзабельний сайт.', '**Зручний** сайт.']),
    ukrainian('c_wow', 'вау', 'ого', ['Вау, як гарно!', '**Ого**, як гарно!']),
    ukrainian('c_keeper', 'голкіпер', 'воротар', ['Голкіпер упав.', '**Воротар** упав.']),
  ];

  it('are nouns, never an adjective or an interjection while nouns are left («Ретейл зріс»)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const round = anglicismMode.buildRound({
        answer: retail,
        eligible: [retail, ...others],
        next: [],
        weakNext: new Set(),
        upTo: 1,
        round: 1,
        random: seededRandom(seed),
        edition: testEdition(),
        comparison: uk,
      });
      if (round?.form !== 'pick') throw new Error('No pick Round');

      expect(round.options.map(replacementOf).sort()).toEqual(
        ['Воротар', 'Підробка', 'Роздріб', 'Спосіб життя'].sort(),
      );
    }
  });
});

describe('the sentences a Round of «Англіцизми» offers when few Distractors take the right form', () => {
  /** The Edition's language, with the signs that tell its parts of speech. */
  const uk = createTextComparison({
    languageTraits: {
      sortLocale: 'uk',
      reflexiveEndings: ['ся', 'сь'],
      partOfSpeechSigns: { verb: { endings: ['ти', 'тися', 'тись'] } },
    },
    searchLetters: {},
  });
  const google = ukrainian('c_google', 'гуглити', 'шукати', [
    'Я довго **гуглив** цей рецепт.',
    'Я довго **шукав** цей рецепт.',
  ]);
  const verbs = [
    ukrainian('c_implement', 'імплементувати', 'впроваджувати', [
      'Уряд обіцяє імплементувати правила.',
      'Уряд обіцяє **впроваджувати** правила.',
    ]),
    ukrainian('c_use', 'юзати', 'користуватися', [
      'Я давно юзаю цей застосунок.',
      'Я давно **користуватися** не хочу.',
    ]),
    ukrainian('c_chill', 'чилити', 'відпочивати', ['Ми чилимо.', 'Ми любимо **відпочивати**.']),
  ];

  it('puts the main equivalent as written in the frame for the right one too, so all four stand alike', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const round = anglicismMode.buildRound({
        answer: google,
        eligible: [google, ...verbs],
        next: [],
        weakNext: new Set(),
        upTo: 1,
        round: 1,
        random: seededRandom(seed),
        edition: testEdition(),
        comparison: uk,
      });
      if (round?.form !== 'pick') throw new Error('No pick Round');

      expect(round.options[round.correct]).toEqual({
        text: 'Я довго шукати цей рецепт.',
        stressedVowels: [],
        highlight: { start: 8, end: 14 },
      });
      expect(round.options.map(replacementOf).sort()).toEqual(
        ['відпочивати', 'користуватися', 'впроваджувати', 'шукати'].sort(),
      );
      expect(round.sheet.answer.text).toBe('шукати');
    }
  });
});

describe('the Distractors a Round of «Англіцизми» puts in a sentence that needs an interjection (sim 02.12)', () => {
  /** The Edition's language, with the signs the uk Edition gives the words below. */
  const uk = createTextComparison({
    languageTraits: {
      sortLocale: 'uk',
      partOfSpeechSigns: {
        adverb: { words: ['легко', 'днями'] },
        preposition: { words: ['залежно', 'від', 'по'] },
        interjection: { words: ['ого'] },
      },
    },
    searchLetters: {},
  });
  const wow = ukrainian('c_wow', 'вау', 'ого', [
    'Вау, яке гарне місто!',
    '**Ого**, яке гарне місто!',
  ]);
  const others = [
    ukrainian('c_shopping', 'шопінг', 'ходіння по крамницях', [
      'Люблю шопінг.',
      'Люблю **ходіння по крамницях**.',
    ]),
    ukrainian('c_easy', 'ізі', 'легко', ['Це ізі.', 'Це **легко**.']),
    ukrainian('c_scam', 'скам', 'шахрайство', ['Це скам.', 'Це **шахрайство**.']),
    ukrainian('c_lately', 'на днях', 'днями', ['Я на днях був.', 'Я **днями** був.']),
    ukrainian('c_depending', 'в залежності від', 'залежно від', [
      'В залежності від погоди.',
      '**Залежно від** погоди.',
    ]),
  ];

  it('leave no Round with no other interjection, never adverbs, nouns or a preposition in their place («Вау, яке гарне місто!»)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8])
      expect(
        anglicismMode.buildRound({
          answer: wow,
          eligible: [wow, ...others],
          next: [],
          weakNext: new Set(),
          upTo: 1,
          round: 1,
          random: seededRandom(seed),
          edition: testEdition(),
          comparison: uk,
        }),
      ).toBe(undefined);
  });
});

describe('the Distractors a Round of «Англіцизми» puts in a noun’s frame', () => {
  /** The Edition's language, with the classes of nouns that take the same case forms. */
  const uk = createTextComparison({
    languageTraits: {
      sortLocale: 'uk',
      nounClasses: {
        masculine: ['відгук', 'цінник', 'рецепт', 'обід', 'знімок'],
        masculineAnimate: ['кадровик', 'воротар'],
        feminine: ['сторона', 'знижка'],
      },
    },
    searchLetters: {},
  });
  const feedback = ukrainian('c_feedback', 'фідбек', 'відгук', [
    'Дякую за фідбек.',
    'Дякую за **відгук**.',
  ]);
  const screenshot = ukrainian('c_screenshot', 'скріншот', 'знімок екрана', [
    'Надішли мені скріншот.',
    'Надішли мені **знімок екрана**.',
  ]);
  const others = [
    ukrainian('c_hr', 'ейчар', 'кадровик', ['Ейчар подзвонив.', '**Кадровик** подзвонив.']),
    ukrainian('c_stakeholder', 'стейкхолдер', 'зацікавлена сторона', [
      'Стейкхолдер прийшов.',
      '**Зацікавлена сторона** прийшла.',
    ]),
    ukrainian('c_keeper', 'голкіпер', 'воротар', ['Голкіпер упав.', '**Воротар** упав.']),
    ukrainian('c_discount', 'дисконт', 'знижка', ['Дай дисконт.', 'Дай **знижку**.']),
    ukrainian('c_price', 'прайс', 'цінник', ['Глянь прайс.', 'Глянь **цінник**.']),
    ukrainian('c_lunch', 'ланч', 'обід', ['Час на ланч.', 'Час на **обід**.']),
  ];
  const roundOf = (answer: Correction, eligible: readonly Correction[], seed: number) =>
    anglicismMode.buildRound({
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

  it('are nouns of the right one’s gender, number and animacy, so each fits after «за» («Дякую за фідбек»)', () => {
    const recipe = ukrainian('c_recipe', 'ресіпі', 'рецепт', ['Дай ресіпі.', 'Дай **рецепт**.']);
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const round = roundOf(feedback, [...others, recipe, screenshot], seed);
      if (round?.form !== 'pick') throw new Error('No pick Round');
      const offered = round.options.map(replacementOf);

      expect(offered).toContain('відгук');
      expect(offered).not.toContain('кадровик');
      expect(offered).not.toContain('зацікавлена сторона');
      expect(offered).not.toContain('воротар');
      expect(offered).not.toContain('знижка');
      expect(offered).toHaveLength(4);
    }
  });

  it('read a phrase’s class from its first listed word («знімок екрана» is masculine)', () => {
    for (const seed of [1, 2, 3, 4]) {
      const round = roundOf(screenshot, [...others, feedback], seed);
      if (round?.form !== 'pick') throw new Error('No pick Round');

      expect(round.options.map(replacementOf).sort()).toEqual(
        ['знімок екрана', 'відгук', 'цінник', 'обід'].sort(),
      );
    }
  });

  it('leave no Round when fewer than three nouns of that class are left, never a noun of another form instead', () => {
    for (const seed of [1, 2, 3, 4])
      expect(
        roundOf(
          screenshot,
          others.filter(({ id }) => id !== 'c_lunch'),
          seed,
        ),
      ).toBe(undefined);
  });
});

describe('the Distractors a Round of «Англіцизми» offers by the right option’s head (sim replay 02.12)', () => {
  /** The Edition's language, with the signs and noun classes the uk Edition gives the words below. */
  const uk = createTextComparison({
    languageTraits: {
      sortLocale: 'uk',
      partOfSpeechSigns: {
        adjective: { endings: ['ий', 'ній'] },
        interjection: { words: ['ого', 'ой', 'вибач', 'дякую'] },
      },
      nounClasses: {
        masculine: ['кінець'],
        masculineAnimate: ['користувач'],
        feminine: ['зустріч', 'їжа'],
      },
    },
    searchLetters: {},
  });
  const sorry = ukrainian('c_sorry', 'сорі', 'вибач', [
    'Сорі, я запізнився.',
    '**Вибач**, я запізнився.',
  ]);
  const random = ukrainian('c_random', 'рандомний', 'випадковий', [
    'Це рандомний вибір.',
    'Це **випадковий** вибір.',
  ]);
  const of = (main: string) =>
    ukrainian(`c_${main}`, `not ${main}`, main, [`Тут ${main}.`, `Тут **${main}**.`]);
  const roundOf = (answer: Correction, pool: readonly string[], seed: number) =>
    anglicismMode.buildRound({
      answer,
      eligible: [answer, ...pool.map(of)],
      next: [],
      weakNext: new Set(),
      upTo: 1,
      round: 1,
      random: seededRandom(seed),
      edition: testEdition(),
      comparison: uk,
    });
  const replacements = (answer: Correction, pool: readonly string[], seed: number) => {
    const round = roundOf(answer, pool, seed);
    if (round?.form !== 'pick') throw new Error('No pick Round');
    return round.options.map(replacementOf).sort();
  };
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8];

  it('are no nouns for an interjection («Сорі, я запізнився» → Вибач)', () => {
    const nouns = ['зустріч', 'користувач', 'їжа нашвидкуруч'];
    for (const seed of seeds) {
      expect(roundOf(sorry, nouns, seed)).toBe(undefined);
      expect(replacements(sorry, [...nouns, 'ого', 'ой', 'дякую'], seed)).toEqual(
        ['Вибач', 'Дякую', 'Ого', 'Ой'].sort(),
      );
    }
  });

  it('are no noun phrases for an adjective («рандомний» → випадковий)', () => {
    const pool = ['зручний', 'щасливий кінець', 'ремісничий'];
    for (const seed of seeds) {
      expect(roundOf(random, pool, seed)).toBe(undefined);
      expect(replacements(random, [...pool, 'цікавий'], seed)).toEqual(
        ['випадковий', 'зручний', 'ремісничий', 'цікавий'].sort(),
      );
    }
  });
});
