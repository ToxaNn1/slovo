import { describe, expect, it } from 'vitest';

import type { Idiom, IdiomType } from '@slovo/contracts';

import {
  buildGameReview,
  GAME_ROUNDS,
  openComposition,
  type Composition,
  type CurrentGame,
  type Round,
} from '../index';
import { createMemoryContentPort } from '../testing';
import { seededRandom, testComparison, testEdition } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import { idiomMeaningMode } from './idiom-meaning-mode';

function idiom(id: string, idiomType: IdiomType = 'idiom'): Idiom {
  return {
    kind: 'idiom',
    id,
    expression: `expression ${id.slice(2)}`,
    idiomType,
    primaryDefinition: `meaning ${id.slice(2)}`,
    extraDefinitions: [],
    examples: [{ text: `They said expression ${id.slice(2)}.` }],
    ...(idiomType === 'placeName' ? { etymology: `Named after ${id.slice(2)}.` } : {}),
    sources: [{ title: 'Test source' }],
    outOfGame: false,
    retired: false,
  };
}

/** The 15 Idioms that play, 12 idioms proper and 3 proverbs, and a place name, which never plays. */
const playing = [
  ...Array.from({ length: 12 }, (_, index) =>
    idiom(`i_idiom${String(index + 1).padStart(2, '0')}`),
  ),
  ...Array.from({ length: 3 }, (_, index) => idiom(`i_proverb${String(index + 1)}`, 'proverb')),
];

const placeName = idiom('i_place1', 'placeName');

const content = createMemoryContentPort({ idioms: [...playing, placeName] });

/** The Core composition of one app run, every Feature Switch on but those turned off. */
async function run({
  seed = 7,
  off = [],
  idiomsInMix = true,
}: { seed?: number; off?: readonly string[]; idiomsInMix?: boolean } = {}): Promise<Composition> {
  const app = await openComposition({
    content,
    edition: testEdition({
      isFeatureEnabled: (feature) => !off.includes(feature),
      userSettingDefaults: { mix: { categoryIds: [], kinds: { idiom: idiomsInMix } } },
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

const idiomMeaningOffer = (app: Composition) =>
  app.game.state.modes.find(({ modeId }) => modeId === 'idiom-meaning');

/** The Idiom the Round asks about, by its expression. */
function askedOf({ prompt }: Round): Idiom {
  const asked = [...playing, placeName].find(({ expression }) => expression === prompt);
  if (asked === undefined) throw new Error(`No Idiom reads «${prompt}»`);
  return asked;
}

/** The place of the asked Idiom's meaning among the Round's options. */
function rightOf(round: Round): number {
  if (round.form !== 'pick') throw new Error(`A ${round.form} Round`);
  return round.options.findIndex(({ text }) => text === askedOf(round).primaryDefinition);
}

/** Starts «Фразеологізми» and plays it to its end, always picking the right meaning, keeping each answered Round. */
async function playGame(app: Composition): Promise<Round[]> {
  await app.game.start('idiom-meaning');
  const rounds: Round[] = [];
  while (current(app).status === 'playing') {
    await app.game.answer({ form: 'pick', option: rightOf(current(app).round) });
    rounds.push(current(app).round);
    if (current(app).status === 'answered') await app.game.next();
  }
  return rounds;
}

/** Starts «Фразеологізми» with seeds until its first Round asks about the Idiom. */
async function startAt(id: string): Promise<Composition> {
  for (let seed = 1; seed < 200; seed += 1) {
    const app = await run({ seed });
    await app.game.start('idiom-meaning');
    if (askedOf(current(app).round).id === id) return app;
  }
  throw new Error(`No Game starts with «${id}»`);
}

describe('«Фразеологізми» on offer', () => {
  it('is offered when the Edition turns the mode on', async () => {
    const app = await run();

    expect(idiomMeaningOffer(app)).toEqual({
      modeId: 'idiom-meaning',
      entryKind: 'idiom',
      group: 'meaning',
      canStart: true,
    });
  });

  it('is off with its Feature Switch off', async () => {
    const app = await run({ off: ['gameIdiomMeaning'] });

    expect(idiomMeaningOffer(app)).toBeUndefined();
  });

  it('is off when the Edition turns Idioms off', async () => {
    const app = await run({ off: ['idioms'] });

    expect(idiomMeaningOffer(app)).toBeUndefined();
  });

  it("says it can't start with fewer than 15 Idioms that play, a place name not counted", async () => {
    const app = await run();
    await app.hide({ kind: 'entry', entryId: 'i_proverb1' });

    expect(idiomMeaningOffer(app)).toEqual({
      modeId: 'idiom-meaning',
      entryKind: 'idiom',
      group: 'meaning',
      canStart: false,
      refusal: 'too-few-entries',
    });

    await app.game.start('idiom-meaning');

    expect(app.game.state.current).toBeUndefined();
  });

  it("can't start while Idioms are out of the Mix, says so, and can once they are back", async () => {
    const app = await run({ idiomsInMix: false });

    expect(idiomMeaningOffer(app)).toEqual({
      modeId: 'idiom-meaning',
      entryKind: 'idiom',
      group: 'meaning',
      canStart: false,
      refusal: 'idioms-out-of-mix',
    });

    await app.mix.setKind('idiom', true);

    expect(idiomMeaningOffer(app)).toMatchObject({ canStart: true });
  });
});

describe('a Round of «Фразеологізми»', () => {
  it("shows an expression and four meanings, the expression's own the one right", async () => {
    const app = await run();
    const rounds = await playGame(app);
    const meaningsThatPlay = new Set(playing.map(({ primaryDefinition }) => primaryDefinition));

    expect(rounds).toHaveLength(GAME_ROUNDS);
    for (const round of rounds) {
      if (round.form !== 'pick') throw new Error(`A ${round.form} Round`);
      const asked = askedOf(round);
      const texts = round.options.map(({ text }) => text);
      expect(round).toMatchObject({
        entryKind: 'idiom',
        prompt: asked.expression,
        labelKind: 'meaning',
      });
      expect(texts).toHaveLength(4);
      expect(new Set(texts).size).toBe(4);
      expect(texts.filter((text) => text === asked.primaryDefinition)).toHaveLength(1);
      for (const text of texts) expect(meaningsThatPlay.has(text)).toBe(true);
      expect(round.answer).toMatchObject({ form: 'pick', right: true });
    }
    expect(current(app)).toMatchObject({ lives: 3, status: 'won' });
  });

  it('asks about idioms and proverbs and never about a place name, nor offers its meaning', async () => {
    const asked = new Set<string>();
    const offered = new Set<string>();
    for (const seed of [1, 2, 3]) {
      for (const round of await playGame(await run({ seed }))) {
        asked.add(askedOf(round).id);
        if (round.form === 'pick') for (const { text } of round.options) offered.add(text);
      }
    }

    expect(asked.has(placeName.id)).toBe(false);
    expect(asked.has('i_proverb2')).toBe(true);
    expect(asked.size).toBe(playing.length);
    expect(offered.has(placeName.primaryDefinition)).toBe(false);
  });

  it('costs a Life for a wrong meaning, marks the Idiom «Не знаю», moves no Review and lists it in the Game Review', async () => {
    const app = await startAt('i_proverb3');
    const { round } = current(app);
    if (round.form !== 'pick') throw new Error(`A ${round.form} Round`);
    const wrong = rightOf(round) === 0 ? 1 : 0;

    await app.game.answer({ form: 'pick', option: wrong });

    expect(current(app).lives).toBe(2);
    expect(current(app).round.answer).toMatchObject({
      right: false,
      sheet: {
        answer: { text: 'meaning proverb3', stressedVowels: [] },
        example: { text: 'They said expression proverb3.' },
      },
    });
    expect(app.knowledge.state.shown.get('i_proverb3')).toBe('unknown');
    expect(app.knowledge.state.due).toEqual([]);
    expect(buildGameReview(current(app).played)).toMatchObject([
      { number: 1, right: false, word: { text: 'expression proverb3', stressedVowels: [] } },
    ]);
  });

  // The weak Entries take places drawn at random among the first 15 Rounds.
  it('asks about the Idioms the reader marked «Не знаю» at places drawn among the first 15 Rounds', async () => {
    const weak = ['i_idiom03', 'i_idiom09', 'i_proverb2'];
    const places: number[] = [];
    for (const seed of [1, 2, 3, 4]) {
      const app = await run({ seed });
      for (const id of weak) await app.knowledge.tap(id, 'unknown');

      const asked = (await playGame(app)).map((round) => askedOf(round).id);

      places.push(...weak.map((one) => asked.indexOf(one)));
    }

    expect(places.every((place) => place >= 0 && place < 15)).toBe(true);
    expect(places.some((place) => place >= weak.length)).toBe(true);
  });
});

describe('the Distractors of «Фразеологізми»', () => {
  /** Seeds far apart, so their first draws differ. */
  const seeds = Array.from({ length: 12 }, (_, index) => 1 + index * 104_729);

  /** The meanings a Round about the answer offers, one list per seed; nothing when it can't be built. */
  const meaningsOffered = (answer: Idiom, others: readonly Idiom[]) =>
    seeds.map((seed) => {
      const round = idiomMeaningMode.buildRound({
        answer,
        eligible: [answer, ...others],
        next: [],
        weakNext: new Set(),
        upTo: 1,
        round: 1,
        random: seededRandom(seed),
        edition: testEdition(),
        comparison: testComparison,
      });
      if (round === undefined) return undefined;
      if (round.form !== 'pick') throw new Error(`A ${round.form} Round`);
      return round.options.map(({ text }) => text);
    });

  /** Proverbs of meanings that read apart, so none is kept back as reading like another. */
  const proverbs = ['walking', 'running', 'sitting', 'eating'].map((name) => ({
    ...idiom(`i_proverb${name}`, 'proverb'),
    primaryDefinition: `${name} proverb`,
  }));
  const idioms = ['a', 'b', 'c', 'd', 'e'].map((name) => idiom(`i_idiom${name}`));
  const [asked, ...otherProverbs] = proverbs;
  if (asked === undefined) throw new Error('No proverb to ask');

  it('are the meanings of Idioms of the same Idiom Type first', () => {
    const expected = new Set(
      [asked, ...otherProverbs].map(({ primaryDefinition }) => primaryDefinition),
    );

    for (const offered of meaningsOffered(asked, [...idioms, ...otherProverbs])) {
      expect(new Set(offered)).toEqual(expected);
    }
  });

  it("are the meanings whose first word ends like the right one's first, the same Idiom Type still first", () => {
    const meaning = (base: Idiom, primaryDefinition: string): Idiom => ({
      ...base,
      id: `${base.id}_${primaryDefinition}`,
      primaryDefinition,
    });
    const walking = meaning(asked, 'walking slowly');
    const sameType = ['running fast', 'sitting still', 'eating well', 'a cat', 'the dog'].map(
      (text) => meaning(asked, text),
    );
    const otherType = ['singing loud', 'going home'].map((text) => meaning(idiom('i_x'), text));

    for (const offered of meaningsOffered(walking, [...otherType, ...sameType])) {
      expect(new Set(offered)).toEqual(
        new Set(['walking slowly', 'running fast', 'sitting still', 'eating well']),
      );
    }
  });

  it("never are the Idiom's own extra Definitions, nor one meaning twice", () => {
    const own: Idiom = { ...asked, extraDefinitions: ['meaning idioma'] };
    const twin: Idiom = { ...idiom('i_twin'), primaryDefinition: 'meaning idiomb' };

    for (const offered of meaningsOffered(own, [...idioms, twin])) {
      expect(offered).toHaveLength(4);
      expect(new Set(offered).size).toBe(4);
      expect(offered).not.toContain('meaning idioma');
    }
  });

  it('offer no two meanings that read as one while others are left (QA 10.12)', () => {
    const named = (name: string, primaryDefinition: string) => ({
      ...idiom(`i_${name}`),
      primaryDefinition,
    });
    const answer = named('asked', 'Дуже швидко бігти.');
    const one = named('one', 'Нічого не робити.');
    const twin = named('twin', 'Нічого не робити зовсім.');
    const rest = [named('x', 'Сильно сердитися.'), named('y', 'Говорити неправду.')];

    for (const offered of meaningsOffered(answer, [one, twin, ...rest])) {
      expect(offered?.filter((text) => text.startsWith('Нічого'))).toHaveLength(1);
    }
  });

  it('offer meanings of a length like the right one’s while others are left (QA 10.12)', () => {
    const named = (name: string, primaryDefinition: string) => ({
      ...idiom(`i_${name}`),
      primaryDefinition,
    });
    const answer = named(
      'asked',
      'Говорити багато й порожньо, не кажучи нічого путнього, аби лише згаяти час.',
    );
    const short = ['Брехати.', 'Лінуватися.', 'Сердитися.'].map((text, index) =>
      named(`short${String(index)}`, text),
    );
    const long = [
      'Робити щось марне, від чого нікому немає жодної користі, лише втрата сил.',
      'Бути вкрай здивованим чимось несподіваним, аж не знайти слів у відповідь.',
      'Жити в достатку й не знати клопоту, маючи все потрібне для щасливого життя.',
    ].map((text, index) => named(`long${String(index)}`, text));

    for (const offered of meaningsOffered(answer, [...short, ...long])) {
      for (const text of offered ?? []) expect(text.length).toBeGreaterThan(50);
    }
  });

  it("leave a Round unbuilt with fewer than three meanings to offer, a place name's not counted", () => {
    const others = [
      idiom('i_idiomx'),
      idiom('i_proverbx', 'proverb'),
      idiom('i_placex', 'placeName'),
    ];

    expect(meaningsOffered(idiom('i_asked'), others)).toEqual(seeds.map(() => undefined));
  });
});
