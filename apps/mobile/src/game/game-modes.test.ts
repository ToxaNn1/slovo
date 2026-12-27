import type { MixPlace, Word } from '@slovo/contracts';
import { openComposition, systemRandom, type Composition, type GameModeOffer } from '@slovo/core';
import {
  createMemoryContentPort,
  testEdition,
  seedUserState,
  type GameHubGroup,
  type GameMode,
} from '@slovo/core/testing';
import { describe, expect, it } from 'vitest';

import {
  chosenGameMode,
  firstChosenMode,
  gameHubMode,
  gameModeGroups,
  gameModeStrings,
  gameModeToast,
  gameRules,
} from './game-modes';
import { strings as allStrings } from '../test-support';

const { game: strings } = allStrings;

/** A Word of the test Category, with nothing but what the Game reads. */
const word = (index: number): Word => ({
  kind: 'word',
  id: `w_test${String(index)}`,
  lemma: `test${String(index)}`,
  stress: [0],
  partOfSpeech: 'noun',
  primaryDefinition: `The meaning of test${String(index)}.`,
  extraDefinitions: [],
  examples: [],
  synonyms: [],
  antonyms: [],
  registers: [],
  categoryId: 'test',
  rarity: 3,
  sources: [{ title: 'Test source' }],
  correctionIds: [],
  outOfGame: false,
  retired: false,
});

/** A Game Mode an Edition would register, which the Edition gives no strings. */
const unnamedMode: GameMode = {
  id: 'test-unnamed',
  entryKind: 'word',
  group: 'new',
  isOn: () => true,
  buildRound: () => undefined,
};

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

/** The composition with every Feature Switch on, the Game and Corrections among them, over as many Words. */
async function open({
  words,
  correctionsInMix = true,
  gameModes,
  switchedOff = [],
  marksStress = false,
}: {
  words: number;
  /** Whether the Edition's language marks Stress, which «Наголос» needs. */
  marksStress?: boolean;
  correctionsInMix?: boolean;
  gameModes?: readonly GameMode[];
  /** The Feature Switches turned off; every other one is on. */
  switchedOff?: readonly string[];
}): Promise<Composition> {
  const app = await openComposition({
    content: createMemoryContentPort({ words: Array.from({ length: words }, (_, i) => word(i)) }),
    edition: testEdition({
      isFeatureEnabled: (feature) => !switchedOff.includes(feature),
      userSettingDefaults: { mix: { kinds: { correction: correctionsInMix } } },
      ...(marksStress ? { languageTraits: { stress: { marked: true, vowels: ['e'] } } } : {}),
    }),
    userState: await seedUserState(),
    clock: { now: () => new Date('2026-10-15T09:00:00Z'), timeZone: () => 'Europe/Kyiv' },
    random: systemRandom,
    ...(gameModes === undefined ? {} : { gameModes }),
  });
  return offersPlanned(app);
}

/** The rows of the modes on offer, as the Game screen shows them. */
const cardsOf = ({ game }: Composition, mixPlace: MixPlace = 'tab') =>
  game.state.modes.map((offer) => gameHubMode(offer, strings, mixPlace));

const guessWordCard = {
  glyph: 'Д?',
  title: 'Вгадай слово',
  line: 'Визначення є. Яке це слово?',
};
const correctionCard = {
  glyph: '?!',
  title: 'Обери правильне',
  line: 'Як кажуть українською',
};

describe('the row of each Game Mode on offer', () => {
  it('draws a mode that can start and was not played as fresh, with no note', async () => {
    const [guessWord] = cardsOf(await open({ words: 15 }));

    expect(guessWord).toEqual({ ...guessWordCard, note: undefined, mark: 'fresh' });
  });

  it('draws a mode still planned as locked, «Ще розминається»', () => {
    const card = gameHubMode(
      { modeId: 'guess-word', entryKind: 'word', group: 'lead', canStart: false, planning: true },
      strings,
      'tab',
    );

    expect(card).toEqual({ ...guessWordCard, note: 'Ще розминається', mark: 'locked' });
  });

  it("says why a mode can't start, in its own text for each refusal", async () => {
    const tooFew = cardsOf(await open({ words: 14 }));
    const outOfMix = cardsOf(await open({ words: 14, correctionsInMix: false }));

    expect(tooFew.slice(0, 2)).toEqual([
      {
        ...guessWordCard,
        note: 'Цьому режиму бракує слів і висловів. Поверни категорії на вкладці «Теми».',
        mark: 'locked',
      },
      {
        ...correctionCard,
        note: 'Цьому режиму бракує виправлень. Розшир «Рідкість» або поверни категорії виправлень на вкладці «Теми».',
        mark: 'locked',
      },
    ]);
    expect(outOfMix[1]).toEqual({
      ...correctionCard,
      note: 'Виправлення вимкнено. Увімкни їх на вкладці «Теми».',
      mark: 'locked',
    });
  });

  it('sends the reader to Settings, «Мої Теми», while the Mix has no tab (CONTEXT.md, Mix)', async () => {
    const tooFew = cardsOf(await open({ words: 14 }), 'settings');
    const outOfMix = cardsOf(await open({ words: 14, correctionsInMix: false }), 'settings');

    expect(tooFew[0]?.note).toBe(
      'Цьому режиму бракує слів і висловів. Поверни категорії в Налаштуваннях, «Мої Теми».',
    );
    expect(outOfMix[1]?.note).toBe('Виправлення вимкнено. Увімкни їх у Налаштуваннях, «Мої Теми».');
  });

  it.each([
    [{ result: 12, of: 15 }, 'Рекорд: 12 з 15'],
    [{ result: 23 }, 'Рекорд: 23'],
    [{ result: 0, of: 15 }, undefined],
  ])('marks a mode with the Best result %j as played, «%s»', (best, text) => {
    const card = gameHubMode(
      { modeId: 'stress', entryKind: 'word', group: 'sound', canStart: true, best },
      strings,
      'tab',
    );

    expect(card).toEqual({
      glyph: 'А́',
      title: 'Наголос',
      line: 'Торкнись наголошеної голосної',
      note: text,
      mark: 'played',
    });
  });

  it('fails loudly for a registered mode the Edition gives no strings', async () => {
    const app = await open({ words: 15, gameModes: [unnamedMode] });

    expect(app.game.state.modes.map(({ modeId }) => modeId)).toContain('test-unnamed');
    expect(() => app.game.state.modes.map((offer) => gameHubMode(offer, strings, 'tab'))).toThrow(
      'test-unnamed',
    );
  });
});

describe('the mode chosen on the hub at first', () => {
  const offer = (modeId: string, canStart: boolean): GameModeOffer =>
    canStart
      ? { modeId, entryKind: 'word', group: 'lead', canStart }
      : { modeId, entryKind: 'word', group: 'lead', canStart, planning: true };

  it('is the first mode that can start', () => {
    expect(firstChosenMode([offer('a', false), offer('b', true), offer('c', true)])).toBe('b');
  });

  it('is the first mode while none can start, and none on an empty hub', () => {
    expect(firstChosenMode([offer('a', false), offer('b', false)])).toBe('a');
    expect(firstChosenMode([])).toBeUndefined();
  });
});

describe('the mode chosen on the hub', () => {
  const offer = (modeId: string, canStart: boolean): GameModeOffer =>
    canStart
      ? { modeId, entryKind: 'word', group: 'lead', canStart }
      : { modeId, entryKind: 'word', group: 'lead', canStart, planning: true };
  const offers = [offer('a', true), offer('b', true), offer('c', false)];

  it('is the mode picked on this visit, even one that cannot start', () => {
    expect(chosenGameMode(offers, { picked: 'c', kept: 'b' })).toBe('c');
  });

  it('is the mode kept from an earlier visit while it can start', () => {
    expect(chosenGameMode(offers, { picked: undefined, kept: 'b' })).toBe('b');
  });

  it('falls back to the first chosen when the kept mode cannot start or is not on offer', () => {
    expect(chosenGameMode(offers, { picked: undefined, kept: 'c' })).toBe('a');
    expect(chosenGameMode(offers, { picked: undefined, kept: 'gone' })).toBe('a');
    expect(chosenGameMode(offers, { picked: 'gone', kept: undefined })).toBe('a');
  });
});

describe('the label over a Round', () => {
  it.each([
    ['guess-word', 'Визначення'],
    ['correction', 'Як сказати краще?'],
    ['stress', 'Де наголос?'],
    ['pairs', 'Знайди пари'],
    ['anagram', 'Визначення'],
    ['by-letters', 'Визначення'],
    ['type-word', 'Як сказати краще?'],
    ['build-idiom', 'Склади вислів'],
    ['anglicism', 'Як сказати по-нашому?'],
    ['idiom-meaning', 'Що це означає?'],
    ['origin', 'Звідки це слово?'],
    ['survival', 'Твій хід'],
    ['timed', 'Визначення'],
  ])('reads the %s mode’s own label', (modeId, label) => {
    expect(gameModeStrings(strings.modes, modeId).roundLabel).toBe(label);
  });

  it('fails loudly for a mode the Edition gives no strings', () => {
    expect(() => gameModeStrings(strings.modes, 'test-unnamed')).toThrow('test-unnamed');
  });
});

/** An offer of the mode in the group that can't start, for too few Entries in the Mix. */
const stuckOffer = (modeId: string, group: GameHubGroup): GameModeOffer => ({
  modeId,
  entryKind: 'word',
  group,
  canStart: false,
  refusal: 'too-few-entries',
});

/** An offer of the mode in the group that can start, with nothing else on it. */
const offer = (modeId: string, group: GameHubGroup = 'new'): GameModeOffer => ({
  modeId,
  entryKind: 'word',
  group,
  canStart: true,
});

/** The groups as their titles and the ids of their modes, in order. */
const shapeOf = (groups: ReturnType<typeof gameModeGroups>) =>
  groups.map(({ title, offers }) => [title, offers.map(({ modeId }) => modeId)]);

describe("the toast on a mode that can't start", () => {
  const stuck = stuckOffer('pairs', 'meaning');

  it('names the reason the reader took out of their Mix, in the version for where the Mix is', () => {
    const outOfMix: GameModeOffer = {
      modeId: 'correction',
      entryKind: 'correction',
      group: 'lead',
      canStart: false,
      refusal: 'corrections-out-of-mix',
    };

    expect(gameModeToast(outOfMix, [outOfMix], strings, 'tab')).toBe(
      'Виправлення вимкнено. Увімкни їх на вкладці «Теми».',
    );
    expect(gameModeToast(outOfMix, [outOfMix], strings, 'settings')).toBe(
      'Виправлення вимкнено. Увімкни їх у Налаштуваннях, «Мої Теми».',
    );
  });

  it('sends the reader to «Наголос» while it can start', () => {
    const offers = [offer('guess-word', 'lead'), offer('stress', 'sound'), stuck];

    expect(gameModeToast(stuck, offers, strings, 'tab')).toBe(
      '«Пари» ще розминається. Влучай поки в «Наголос»!',
    );
  });

  it('sends the reader to «Пари» while «Наголос» itself cannot start', () => {
    const stress = stuckOffer('stress', 'sound');
    const offers = [offer('anagram', 'letters'), stress, offer('pairs', 'meaning')];

    expect(gameModeToast(stress, offers, strings, 'tab')).toBe(
      '«Наголос» ще розминається. Спробуй поки «Пари»!',
    );
  });

  it('sends the reader to the first mode that can start while neither «Наголос» nor «Пари» can', () => {
    const offers = [
      stuckOffer('stress', 'sound'),
      stuck,
      offer('anagram', 'letters'),
      offer('timed', 'speed'),
    ];

    expect(gameModeToast(stuck, offers, strings, 'tab')).toBe(
      '«Пари» ще розминається. Спробуй поки «Анаграми»!',
    );
  });
});

/** «Вгадай слово» in the leading row, with no title, then the board's five groups with every mode in its own. */
const HUB_GROUPS = [
  [undefined, ['guess-word']],
  ['Звук', ['stress']],
  ['Значення', ['correction', 'pairs', 'word-definition', 'synonyms', 'fill-gap', 'idiom-meaning']],
  ['Букви', ['anagram']],
  ['Швидкість', ['timed']],
  ['Нове', ['by-letters', 'type-word', 'origin', 'anglicism', 'build-idiom', 'survival']],
];

describe('the groups of the modes on offer', () => {
  it('puts every mode in the group it declares, the groups in the agreed order and the modes in the order offered', () => {
    const offers = [
      offer('timed', 'speed'),
      offer('build-idiom'),
      offer('anagram', 'letters'),
      offer('origin'),
      offer('idiom-meaning', 'meaning'),
      offer('stress', 'sound'),
      offer('correction', 'meaning'),
      offer('guess-word', 'lead'),
    ];

    expect(shapeOf(gameModeGroups(offers, strings))).toEqual([
      [undefined, ['guess-word']],
      ['Звук', ['stress']],
      ['Значення', ['idiom-meaning', 'correction']],
      ['Букви', ['anagram']],
      ['Швидкість', ['timed']],
      ['Нове', ['build-idiom', 'origin']],
    ]);
  });

  it("puts every mode on offer in the board's five groups, in the board's order", async () => {
    const app = await open({ words: 15, marksStress: true });

    expect(shapeOf(gameModeGroups(app.game.state.modes, strings))).toEqual(HUB_GROUPS);
  });

  it('lists only the modes the Core offers, and no group without one', async () => {
    const app = await open({ words: 15 });

    expect(shapeOf(gameModeGroups(app.game.state.modes, strings))).toEqual([
      [undefined, ['guess-word']],
      [
        'Значення',
        ['correction', 'pairs', 'word-definition', 'synonyms', 'fill-gap', 'idiom-meaning'],
      ],
      ['Букви', ['anagram']],
      ['Швидкість', ['timed']],
      ['Нове', ['by-letters', 'type-word', 'origin', 'anglicism', 'build-idiom', 'survival']],
    ]);
  });

  it('leaves out a mode the Edition switches off', async () => {
    const app = await open({ words: 15, switchedOff: ['corrections'] });

    expect(shapeOf(gameModeGroups(app.game.state.modes, strings))).toEqual([
      [undefined, ['guess-word']],
      ['Значення', ['pairs', 'word-definition', 'synonyms', 'fill-gap', 'idiom-meaning']],
      ['Букви', ['anagram']],
      ['Швидкість', ['timed']],
      ['Нове', ['by-letters', 'origin', 'build-idiom']],
    ]);
  });

  it('puts a Game Mode added only in the Core under the group its offer names', () => {
    expect(
      shapeOf(gameModeGroups([offer('guess-word', 'lead'), offer('test-new', 'letters')], strings)),
    ).toEqual([
      [undefined, ['guess-word']],
      ['Букви', ['test-new']],
    ]);
  });
});

describe('gameRules', () => {
  it('gives «На час» its lines in order, each with the picture of what it says', () => {
    expect(gameRules('timed', strings)).toEqual([
      { text: '60 секунд, без життів.', picture: { kind: 'timeWithoutLives', seconds: 60 } },
      { text: 'Прочитай визначення, обери слово.', picture: { kind: 'pickedWord' } },
      { text: 'Помилка забирає 3 секунди.', picture: { kind: 'timeLost', label: '−3 с' } },
    ]);
  });

  it('leaves no rule of the Edition without a picture', () => {
    const all = Object.keys(strings.modes).flatMap((modeId) => gameRules(modeId, strings) ?? []);

    expect(all.length).toBeGreaterThan(0);
    expect(all.filter(({ picture }) => picture === undefined)).toEqual([]);
  });

  it('gives none for a mode without rules', () => {
    expect(gameRules('guess-word', strings)).toBeUndefined();
  });
});
