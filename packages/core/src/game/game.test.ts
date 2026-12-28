import { describe, expect, it } from 'vitest';

import type {
  Badge,
  Category,
  Example,
  Idiom,
  PartOfSpeech,
  Rarity,
  SynonymRow,
  Tip,
  Word,
} from '@slovo/contracts';

import {
  buildGameReview,
  createGameHaptics,
  createHaptics,
  insteadOf,
  openComposition,
  withoutStress,
  type AnalyticsPort,
  type Clock,
  type Composition,
  type ContentReadPort,
  type CurrentGame,
  type FeatureSwitch,
  type GameModeOffer,
  type PlayedRound,
  type Round,
  type Schedule,
  type UserStatePort,
} from '../index';
import { renderStress } from '../entries/stress';
import { SEEN_DWELL_MS } from '../feed/feed';
import { askedId } from './answer-form';
import { type GameMode } from './game-mode';
import { type UserStateChanges } from '../ports';
import { GAME_LIVES } from './game';
import { GAME_ROUNDS, createMemoryContentPort } from '../testing';
import {
  fakeClock,
  idiom,
  optionsOf,
  pickPlayed,
  seededRandom,
  settle,
  testEdition,
  analyticsInto,
} from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';

function word(
  id: string,
  categoryId: string,
  {
    partOfSpeech = 'noun',
    lemma = id.slice(2),
    stress = [0],
    // The Lemma in a longer word, so no Round asks the Word with a gap (L10).
    examples = [{ text: `An example of ${id.slice(2)}s.`, author: 'An author' }],
    rarity = 3,
    retired = false,
    primaryDefinition = `The meaning of ${id.slice(2)}.`,
  }: {
    partOfSpeech?: PartOfSpeech;
    lemma?: string;
    stress?: number[];
    examples?: Example[];
    rarity?: Rarity;
    retired?: boolean;
    primaryDefinition?: string;
  } = {},
): Word {
  return {
    kind: 'word',
    id,
    lemma,
    stress,
    partOfSpeech,
    primaryDefinition,
    extraDefinitions: [],
    examples,
    synonyms: [],
    antonyms: [],
    registers: [],
    categoryId,
    rarity,
    sources: [{ title: 'Test source' }],
    correctionIds: [],
    outOfGame: false,
    retired,
  };
}

/** The Language Pack's Categories, in its order. */
const nature: Category = {
  id: 'nature',
  displayName: 'Nature',
  description: 'Nature.',
  tone: 'loud',
};
const speech: Category = {
  id: 'speech',
  displayName: 'Speech',
  description: 'Speech.',
  tone: 'loud',
};
const crafts: Category = {
  id: 'crafts',
  displayName: 'Crafts',
  description: 'Crafts.',
  tone: 'loud',
};
const categories = [nature, speech, crafts];

const numbered = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, index) => `${prefix}${String(index + 1).padStart(2, '0')}`);

/**
 * The pack: 14 nouns and 3 adjectives in Nature, 6 nouns, 2 verbs and two
 * homonyms (one Lemma, two Stresses) in Speech, 3 nouns in Crafts, and a
 * Retired noun. Two Words have no Example.
 */
const words = [
  ...numbered('w_nnoun', 14).map((id) => word(id, 'nature')),
  ...numbered('w_nadj', 3).map((id) => word(id, 'nature', { partOfSpeech: 'adjective' })),
  ...numbered('w_snoun', 6).map((id) =>
    word(id, 'speech', id === 'w_snoun01' || id === 'w_snoun02' ? { examples: [] } : {}),
  ),
  ...numbered('w_sverb', 2).map((id) => word(id, 'speech', { partOfSpeech: 'verb' })),
  word('w_kupyna1', 'speech', { lemma: 'kupyna', stress: [1] }),
  word('w_kupyna2', 'speech', { lemma: 'kupyna', stress: [4] }),
  ...numbered('w_cnoun', 3).map((id) => word(id, 'crafts')),
  word('w_retired', 'nature', { retired: true }),
];
const content = createMemoryContentPort({ categories, words });

const byDefinition = new Map(words.map((w) => [w.primaryDefinition, w]));

/** The Word a Round asks about: the one whose primary Definition is its prompt. */
function answerOf(round: Round): Word {
  const answer = byDefinition.get(round.prompt);
  if (answer === undefined) throw new Error(`No Word has the Definition «${round.prompt}»`);
  return answer;
}

/** The Words a Round offers, in the order shown. */
const optionWordsOf = (round: Round) =>
  optionsOf(round).map(({ text }) => {
    const option = words.find((w) => renderStress(w) === text);
    if (option === undefined) throw new Error(`No Word reads «${text}»`);
    return option;
  });

/** The Words a Round shows: the options of a pick, the Word asked in a typed Round. */
const shownWordsOf = (round: Round) =>
  round.form === 'pick' ? optionWordsOf(round) : [answerOf(round)];

/** The option that names the answer. */
const rightOf = (round: Round) =>
  optionsOf(round).findIndex(({ text }) => text === renderStress(answerOf(round)));

const clock: Clock = {
  now: () => new Date('2026-10-11T09:00:00+03:00'),
  timeZone: () => 'Europe/Kyiv',
};

/** A user-state port over the records that keeps every write it is given. */
function recordingPort(records: Map<string, string>) {
  const port = createMemoryUserStatePort(records);
  const writes: UserStateChanges[] = [];
  return {
    writes,
    port: {
      ...port,
      write(changes) {
        writes.push(changes);
        return port.write(changes);
      },
    } satisfies UserStatePort,
  };
}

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
  port = createMemoryUserStatePort(records),
  seed = 7,
  game = true,
  gameModes,
  time = clock,
  pack = content,
  planned = true,
  schedule,
  analytics,
  on = ['rarityCeiling', 'knowledge'],
  off = [],
  badges,
  marksStress = false,
}: {
  /** Whether the Edition marks Stress, which «Наголос» needs. */
  marksStress?: boolean;
  records?: Map<string, string>;
  port?: UserStatePort;
  seed?: number;
  game?: boolean;
  /** The Feature Switches on besides the Game's. */
  on?: readonly FeatureSwitch[];
  /** The Feature Switches off, the Game's own included. */
  off?: readonly FeatureSwitch[];
  gameModes?: readonly GameMode[];
  time?: Clock;
  pack?: ContentReadPort;
  /** Whether to wait for the Game to plan its offers. */
  planned?: boolean;
  schedule?: Schedule;
  analytics?: AnalyticsPort;
  badges?: readonly Badge[];
} = {}): Promise<Composition> {
  const app = await openComposition({
    content: pack,
    edition: testEdition({
      isFeatureEnabled: (feature) =>
        !off.includes(feature) &&
        (((feature === 'game' || feature === 'gameGuessWord') && game) || on.includes(feature)),
      userSettingDefaults: {
        mix: { categoryIds: categories.map(({ id }) => id), kinds: { correction: false } },
      },
      ...(badges === undefined ? {} : { badges }),
      ...(marksStress ? { languageTraits: { stress: { marked: true, vowels: ['a', 'e'] } } } : {}),
    }),
    userState: await openUserState({ port }),
    clock: time,
    random: seededRandom(seed),
    ...(gameModes === undefined ? {} : { gameModes }),
    ...(schedule === undefined ? {} : { schedule }),
    ...(analytics === undefined ? {} : { analytics: analyticsInto(analytics) }),
  });
  return planned ? offersPlanned(app) : app;
}

/** History records of the Words, as the Feed would have kept them. */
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

/** The Game in play; fails the test when there is none. */
function current(app: Composition): CurrentGame {
  const game = app.game.state.current;
  if (game === undefined) throw new Error('No Game in play');
  return game;
}

/** The Rounds of a pick among them, which offer options. */
const picksOf = <T extends Round | PlayedRound>(rounds: readonly T[]): T[] =>
  rounds.filter(({ form }) => form === 'pick');

/** The right answer to a Round of «Вгадай слово» about a Word: the right option, or its Lemma typed. */
const rightAnswerTo = (round: Round) =>
  round.form === 'typed'
    ? ({ form: 'typed', text: answerOf(round).lemma } as const)
    : ({ form: 'pick', option: rightOf(round) } as const);

/** Answers the current Round right or wrong and taps «Далі». */
async function play(app: Composition, right: boolean, rightOption = rightOf): Promise<void> {
  const { round } = current(app);
  if (round.form === 'typed') {
    void app.game.answer({ form: 'typed', text: right ? answerOf(round).lemma : 'no such word' });
  } else {
    const option = rightOption(round);
    void app.game.answer({
      form: 'pick',
      option: right ? option : (option + 1) % optionsOf(round).length,
    });
  }
  await app.game.next();
}

/** Starts «Вгадай слово» and plays it to its end, wrong only in the Rounds listed (from 1). */
async function playGame(app: Composition, wrongIn: readonly number[] = []): Promise<Round[]> {
  await app.game.start('guess-word');
  const rounds: Round[] = [];
  while (current(app).status === 'playing') {
    rounds.push(current(app).round);
    await play(app, !wrongIn.includes(current(app).round.number));
  }
  return rounds;
}

// Spec #886 story 44: a Game answer is not the reader's judgement of a word.
describe('the Game and the Community Counters', () => {
  it('counts nothing for the Unknown mark a wrong answer sets', async () => {
    const app = await run({ on: ['rarityCeiling', 'knowledge', 'communityCounters'] });

    const [first] = await playGame(app, [1]);
    if (first === undefined) throw new Error('No Round');

    expect(app.knowledge.state.shown.get(answerOf(first).id)).toBe('unknown');
    // The answers count as Game answers (#2492), never as a mark.
    const unsent = [...(await app.communityCounters.unsent()).values()];
    expect(unsent.map(({ known, unknown, saved }) => [known, unknown, saved])).toEqual(
      unsent.map(() => [0, 0, 0]),
    );
    expect(unsent.some(({ gameWrong }) => gameWrong === 1)).toBe(true);
  });
});

// Spec #1358 story 85; ADR 0068: a Game started and finished reach the Analytics port.
describe('the Game and Analytics', () => {
  /** A port that keeps the Game events that reached it. */
  function fakePort() {
    const events: unknown[][] = [];
    const port: AnalyticsPort = {
      track: (event, properties) => {
        if (event.startsWith('game')) events.push([event, properties]);
      },
      stop: () => undefined,
    };
    return { port, events };
  }

  it('sends the Game started with its mode, and finished with its mode, duration, result and status', async () => {
    const { port, events } = fakePort();
    const time = fakeClock('2026-10-11T09:00:00+03:00');
    const app = await run({
      on: ['rarityCeiling', 'knowledge', 'analytics', 'analyticsGames'],
      analytics: port,
      time: time.clock,
    });

    await app.game.start('guess-word');
    time.advance(42_000);
    while (current(app).status === 'playing') await play(app, current(app).round.number !== 1);

    expect(events).toEqual([
      ['gameStarted', { mode: 'guess-word' }],
      [
        'gameFinished',
        { mode: 'guess-word', durationSeconds: 42, right: 14, played: 15, status: 'won' },
      ],
    ]);
  });

  it('sends a Game lost with its last Life as lost', async () => {
    const { port, events } = fakePort();
    const app = await run({
      on: ['rarityCeiling', 'knowledge', 'analytics', 'analyticsGames'],
      analytics: port,
    });

    await playGame(app, [1, 2, 3]);

    expect(events.at(-1)).toEqual([
      'gameFinished',
      { mode: 'guess-word', durationSeconds: 0, right: 0, played: 3, status: 'lost' },
    ]);
  });

  it('sends a Game left in play as abandoned, with its mode, duration and Rounds answered', async () => {
    const { port, events } = fakePort();
    const time = fakeClock('2026-10-11T09:00:00+03:00');
    const app = await run({
      on: ['rarityCeiling', 'knowledge', 'analytics', 'analyticsGames'],
      analytics: port,
      time: time.clock,
    });

    await app.game.start('guess-word');
    await play(app, true);
    await play(app, true);
    time.advance(27_400);
    app.game.leave();
    await settle();

    expect(events).toEqual([
      ['gameStarted', { mode: 'guess-word' }],
      ['gameAbandoned', { mode: 'guess-word', durationSeconds: 27, played: 2 }],
    ]);
  });

  it('sends no Game abandoned for leaving a Game already over, or the mode screen', async () => {
    const { port, events } = fakePort();
    const app = await run({
      on: ['rarityCeiling', 'knowledge', 'analytics', 'analyticsGames'],
      analytics: port,
    });

    app.game.leave();
    await playGame(app, [1, 2, 3]);
    app.game.leave();
    await settle();

    expect(events.map(([event]) => event)).toEqual(['gameStarted', 'gameFinished']);
  });

  it('sends no Game started for a mode that cannot start', async () => {
    const { port, events } = fakePort();
    const app = await run({
      on: ['rarityCeiling', 'knowledge', 'analytics', 'analyticsGames'],
      analytics: port,
      gameModes: [{ ...lemmaMode, buildRound: () => undefined }],
    });

    await app.game.start('test-lemma');

    expect(app.game.state.current).toBeUndefined();
    expect(events).toEqual([]);
  });

  it('sends nothing of a Game while sharing is off', async () => {
    const { port, events } = fakePort();
    const records = new Map<string, string>();
    for (const [key, value] of userStateRecords.shareCounters.change(false)) {
      if (value !== undefined) records.set(key, value);
    }
    const app = await run({
      records,
      on: ['rarityCeiling', 'knowledge', 'analytics'],
      analytics: port,
    });

    await playGame(app, [1]);

    expect(events).toEqual([]);
  });
});

describe('the Game Modes on offer', () => {
  it('offers «Вгадай слово», ready to start, and no Game in play', async () => {
    const app = await run();

    expect(app.game.state).toEqual({
      modes: [{ modeId: 'guess-word', entryKind: 'word', group: 'lead', canStart: true }],
      current: undefined,
      bestResults: {},
    });
  });

  it('offers no mode when the Edition turns the Game off', async () => {
    const app = await run({ game: false });

    expect(app.game.state.modes).toEqual([]);
  });

  it('leaves out «Вгадай слово» when its Feature Switch is off', async () => {
    const app = await run({ off: ['gameGuessWord'] });

    expect(app.game.state.modes).toEqual([]);
  });

  /** Every Core Game Mode's Feature Switch but «Вгадай слово»'s, which the Game's own turn on. */
  const everyMode: readonly FeatureSwitch[] = [
    'gameCorrection',
    'gameStress',
    'gamePairs',
    'gameAnagram',
    'gameByLetters',
    'gameTypeWord',
    'gameAnglicism',
    'gameWordDefinition',
    'gameSynonyms',
    'gameFillGap',
    'gameIdiomMeaning',
    'gameBuildIdiom',
    'gameSurvival',
    'gameTimed',
    'gameOrigin',
  ];
  const groupsOf = (app: Composition) =>
    app.game.state.modes.map(({ modeId, group }) => [modeId, group]);

  it('puts «Вгадай слово» and «Виживання» in the leading rows and every other mode in one of the board’s four groups', async () => {
    const app = await run({
      marksStress: true,
      on: ['rarityCeiling', 'knowledge', 'corrections', 'idioms', ...everyMode],
    });

    expect(groupsOf(app)).toEqual([
      ['guess-word', 'lead'],
      ['correction', 'meaning'],
      ['stress', 'sound'],
      ['pairs', 'meaning'],
      ['idiom-meaning', 'meaning'],
      ['anagram', 'letters'],
      ['by-letters', 'letters'],
      ['type-word', 'meaning'],
      ['origin', 'meaning'],
      ['anglicism', 'meaning'],
      ['word-definition', 'meaning'],
      ['synonyms', 'meaning'],
      ['fill-gap', 'meaning'],
      ['build-idiom', 'meaning'],
      ['survival', 'lead'],
      ['timed', 'speed'],
    ]);
  });

  it("says a mode can't start with fewer than 15 eligible Words, and can once there are again", async () => {
    const app = await run();
    // Nature's 14 nouns and Crafts' 3 leave 17 Words of one part of speech; two hidden leave 15.
    await app.hide({ kind: 'category', categoryId: 'speech' });
    for (const entryId of numbered('w_nadj', 3)) await app.hide({ kind: 'entry', entryId });
    await app.hide({ kind: 'entry', entryId: 'w_nnoun01' });
    await app.hide({ kind: 'entry', entryId: 'w_nnoun02' });
    expect(app.game.state.modes).toEqual([
      { modeId: 'guess-word', entryKind: 'word', group: 'lead', canStart: true },
    ]);

    await app.hide({ kind: 'entry', entryId: 'w_nnoun03' });

    expect(app.game.state.modes).toEqual([
      {
        modeId: 'guess-word',
        entryKind: 'word',
        group: 'lead',
        canStart: false,
        refusal: 'too-few-entries',
      },
    ]);
    await app.game.start('guess-word');
    expect(app.game.state.current).toBeUndefined();

    await app.unhide({ kind: 'entry', entryId: 'w_nnoun03' });

    expect(app.game.state.modes).toEqual([
      { modeId: 'guess-word', entryKind: 'word', group: 'lead', canStart: true },
    ]);
  });
  it('keeps the same offers while hiding a Word leaves what they say unchanged', async () => {
    const app = await run();
    const before = app.game.state.modes;
    await app.hide({ kind: 'entry', entryId: 'w_nnoun01' });
    expect(app.game.state.modes).toBe(before);
    await app.hide({ kind: 'category', categoryId: 'speech' });
    await app.hide({ kind: 'category', categoryId: 'crafts' });
    await app.hide({ kind: 'entry', entryId: 'w_nnoun02' });
    await app.hide({ kind: 'entry', entryId: 'w_nnoun03' });
    expect(app.game.state.modes).not.toBe(before);
  });

  it('keeps the same offers, their Best results included, while hiding a Word leaves them unchanged', async () => {
    const app = await run({
      records: userStateRecords.gameBest.record('guess-word').change(12) as Map<string, string>,
    });
    const before = app.game.state.modes;
    expect(before).toMatchObject([{ best: { result: 12, of: 15 } }]);

    await app.hide({ kind: 'entry', entryId: 'w_nnoun01' });

    expect(app.game.state.modes).toBe(before);
  });
});

describe('a Round of «Вгадай слово»', () => {
  it("asks a Word's primary Definition, with four Lemmas with Stress, the answer among them", async () => {
    const app = await run();

    await app.game.start('guess-word');

    const game = current(app);
    expect(game).toMatchObject({
      modeId: 'guess-word',
      roundsPassed: 0,
      roundLimit: GAME_ROUNDS,
      lives: GAME_LIVES,
      livesAtStart: GAME_LIVES,
      status: 'playing',
    });
    expect(game.round).toMatchObject({ number: 1, answer: undefined });
    expect(optionsOf(game.round)).toHaveLength(4);
    const answer = answerOf(game.round);
    const options = optionWordsOf(game.round);
    expect(options).toContain(answer);
    expect(optionsOf(game.round).map((option) => option.stressedVowels)).toEqual(
      options.map((option) => [option.lemma[option.stress[0] ?? 0]]),
    );
  });

  it('shows the Lemma with its Stress and the first Example with its author once answered', async () => {
    const app = await run();
    await app.game.start('guess-word');
    const { round } = current(app);

    void app.game.answer({ form: 'pick', option: rightOf(round) });

    const answer = answerOf(round);
    expect(current(app).round.answer).toEqual({
      form: 'pick',
      chosen: rightOf(round),
      correct: rightOf(round),
      right: true,
      sheet: {
        answer: { text: renderStress(answer), stressedVowels: [answer.lemma[0]] },
        example: { text: `An example of ${answer.id.slice(2)}s.`, author: 'An author' },
      },
    });
  });

  it('never asks a Word kept out of the games nor offers it as a Distractor (ADR 0232)', async () => {
    const keptOut = ['w_nnoun01', 'w_nnoun02', 'w_snoun03'];
    const pack = createMemoryContentPort({
      categories,
      words: words.map((each) => (keptOut.includes(each.id) ? { ...each, outOfGame: true } : each)),
    });
    for (const seed of [1, 2, 3, 4, 5]) {
      const app = await run({ seed, pack });

      const shown = (await playGame(app))
        .flatMap((round) => shownWordsOf(round))
        .map(({ id }) => id);
      expect(shown.length).toBeGreaterThan(0);
      expect(shown.filter((id) => keptOut.includes(id))).toEqual([]);
    }
  });

  it('shows the Lemma alone for a Word without an Example', async () => {
    const app = await run({ seed: 3 });
    const sheets = [];
    for (let game = 0; game < 4; game += 1) {
      await app.game.start('guess-word');
      while (current(app).status === 'playing') {
        const { round } = current(app);
        void app.game.answer(rightAnswerTo(round));
        sheets.push({ answer: answerOf(round), sheet: current(app).round.answer?.sheet });
        await app.game.next();
      }
    }

    const withoutExample = sheets.filter(({ answer }) => answer.examples.length === 0);
    expect(withoutExample.length).toBeGreaterThan(0);
    for (const { answer, sheet } of withoutExample) {
      expect(sheet).toEqual({
        answer: { text: renderStress(answer), stressedVowels: [answer.lemma[0]] },
        example: undefined,
      });
    }
  });

  it("offers Distractors of the answer's part of speech first, then other Words", async () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const app = await run({ seed });

      for (const round of picksOf(await playGame(app))) {
        const answer = answerOf(round);
        const distractors = optionWordsOf(round).filter((option) => option !== answer);
        const samePartOfSpeech = words.filter(
          (w) => !w.retired && w.partOfSpeech === answer.partOfSpeech && w.lemma !== answer.lemma,
        );
        expect(distractors.filter((d) => d.partOfSpeech === answer.partOfSpeech)).toHaveLength(
          Math.min(3, samePartOfSpeech.length),
        );
      }
    }
  });

  it('offers no Word of another part of speech, so a Word whose part of speech has too few others is never picked', async () => {
    for (const seed of [1, 2, 3, 4]) {
      const app = await run({ seed });

      // The pack has 3 adjectives and 2 verbs, too few to offer three Distractors of their own.
      for (const round of picksOf(await playGame(app))) {
        const answer = answerOf(round);
        expect(answer.partOfSpeech).toBe('noun');
        for (const option of optionWordsOf(round)) expect(option.partOfSpeech).toBe('noun');
      }
    }
  });

  it('never offers two options with the same Lemma, so homonyms never share a Round', async () => {
    let homonymRounds = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const app = await run({ seed });

      for (const round of picksOf(await playGame(app))) {
        const lemmas = optionWordsOf(round).map((option) => option.lemma);
        expect(new Set(lemmas).size).toBe(4);
        if (answerOf(round).lemma === 'kupyna') homonymRounds += 1;
      }
    }
    expect(homonymRounds).toBeGreaterThan(0);
  });

  it('puts the answer in different places, as the random source has it', async () => {
    const app = await run();

    const places = picksOf(await playGame(app)).map(rightOf);

    expect(new Set(places).size).toBeGreaterThan(1);
  });
});

describe('the idioms «Вгадай слово» asks about', () => {
  const idiomOf = (id: string, overrides: Partial<Idiom> = {}) =>
    idiom(id, {
      expression: `to ${id.slice(2)}`,
      primaryDefinition: `The sense of ${id.slice(2)}.`,
      examples: [{ text: `An example of ${id.slice(2)}.`, author: 'An author' }],
      ...overrides,
    });

  /** 16 idioms, two more that share one Definition, 3 place names, 2 proverbs and a Retired idiom. */
  const idioms = [
    ...numbered('i_idiom', 16).map((id) => idiomOf(id)),
    idiomOf('i_twin1', { primaryDefinition: 'A shared sense.' }),
    idiomOf('i_twin2', { primaryDefinition: 'A shared sense.' }),
    ...numbered('i_place', 3).map((id) =>
      idiomOf(id, { idiomType: 'placeName', etymology: 'The story of its name.' }),
    ),
    ...numbered('i_proverb', 2).map((id) => idiomOf(id, { idiomType: 'proverb' })),
    idiomOf('i_old', { retired: true }),
  ];
  const twins = ['i_twin1', 'i_twin2'];
  const placeNames = numbered('i_place', 3);
  const proverbs = numbered('i_proverb', 2);
  const entries: readonly (Word | Idiom)[] = [...words, ...idioms];

  /** What an idiom's option reads: its expression, opening with a capital. */
  const shown = (expression: string) => expression.charAt(0).toUpperCase() + expression.slice(1);

  /** What an option of the Entry reads. */
  const textOf = (entry: Word | Idiom) =>
    entry.kind === 'word' ? renderStress(entry) : shown(entry.expression);

  /** The Entries a Round offers, in the order shown. */
  const offered = (round: Round) =>
    (round.form === 'pick' ? round.options : []).map(({ text }) => {
      const option = entries.find((entry) => textOf(entry) === text);
      if (option === undefined) throw new Error(`No Entry reads «${text}»`);
      return option;
    });

  /** The option whose Entry has the prompt for its primary Definition. */
  const rightAmong = (round: Round) =>
    offered(round).findIndex(({ primaryDefinition }) => primaryDefinition === round.prompt);

  /** The Core composition over a pack of the Words and the idioms, with Idioms on. */
  const runWith = (
    pack: { words?: readonly Word[]; idioms?: readonly Idiom[] },
    on: readonly FeatureSwitch[] = ['knowledge', 'idioms'],
    seed?: number,
  ) =>
    run({
      pack: createMemoryContentPort({ categories, ...pack }),
      on,
      ...(seed === undefined ? {} : { seed }),
    });

  /** Plays «Вгадай слово» to its end, wrong only in the Rounds about the Entries listed. */
  async function playAll(app: Composition, wrongOn: readonly string[] = []) {
    await app.game.start('guess-word');
    while (current(app).status === 'playing') {
      const { round } = current(app);
      const asked = offered(round)[rightAmong(round)];
      await play(app, !wrongOn.includes(asked?.id ?? ''), rightAmong);
    }
    return current(app).played;
  }

  it("asks an idiom's primary Definition with four idioms, and shows it with its first Example once answered", async () => {
    const app = await runWith({ idioms });

    const played = await playAll(app);

    expect(played).toHaveLength(GAME_ROUNDS);
    for (const { entry, prompt, options, answer } of played.map(pickPlayed)) {
      if (entry.kind !== 'idiom') throw new Error(`A Round asked about ${askedId(entry)}`);
      expect(prompt).toBe(entry.primaryDefinition);
      expect(options).toHaveLength(4);
      expect(options.map(({ text }) => text)).toContain(shown(entry.expression));
      expect(options.every(({ stressedVowels }) => stressedVowels.length === 0)).toBe(true);
      expect(answer.sheet).toEqual({
        answer: { text: shown(entry.expression), stressedVowels: [] },
        example: entry.examples[0],
      });
    }
  });

  it('lists an idiom Round in the Game Review led by its expression', async () => {
    const app = await runWith({ idioms });

    const played = await playAll(app);

    expect(buildGameReview(played)).toMatchObject(
      played.map((round) => {
        if (round.entry.kind !== 'idiom')
          throw new Error(`A Round asked about ${askedId(round.entry)}`);
        const { entry } = round;
        return {
          number: round.number,
          right: true,
          word: { text: entry.expression, stressedVowels: [] },
        };
      }),
    );
  });

  it("never offers an idiom with the answer's primary Definition, whatever the draw", async () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const app = await runWith({ idioms }, undefined, seed);
      for (const id of twins) await app.knowledge.tap(id, 'unknown');

      const played = await playAll(app);

      const twinRounds = played.filter(({ entry }) => twins.includes(askedId(entry)));
      expect(twinRounds.map(({ entry }) => askedId(entry)).toSorted()).toEqual(twins);
      for (const round of twinRounds) {
        expect(offered(round).filter(({ id }) => twins.includes(id))).toEqual([round.entry]);
      }
    }
  });

  it("never offers an idiom whose extra Definition is the answer's primary Definition", async () => {
    const pack = [
      ...numbered('i_idiom', 16).map((id) => idiomOf(id)),
      idiomOf('i_narrow', { primaryDefinition: 'A narrow sense.' }),
      idiomOf('i_wide', { extraDefinitions: ['A narrow sense.'] }),
    ];
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const app = await runWith({ idioms: pack }, undefined, seed);
      await app.knowledge.tap('i_narrow', 'unknown');
      await app.game.start('guess-word');
      const right = (round: Round) =>
        optionsOf(round).findIndex(
          ({ text }) =>
            pack.find(({ expression }) => shown(expression) === text)?.primaryDefinition ===
            round.prompt,
        );
      while (current(app).status === 'playing' && current(app).round.prompt !== 'A narrow sense.')
        await play(app, true, right);

      const options = optionsOf(current(app).round).map(({ text }) => text);

      expect(options).toContain('To narrow');
      expect(options).not.toContain('To wide');
    }
  });

  it('never offers a Word that fits the prompt too: a synonym of the answer, a Word that shares a synonym with it, or a Word whose extra Definition is the prompt', async () => {
    const noun = (lemma: string, overrides: Partial<Word> = {}): Word => ({
      ...word(`w_${lemma}`, 'nature', { lemma, stress: [] }),
      ...overrides,
    });
    const pack = [
      ...numbered('n', 16).map((lemma) => noun(lemma)),
      noun('brisk', { synonyms: ['showy'] }),
      noun('showy'),
      noun('proud', { synonyms: ['vain', 'smug'] }),
      noun('haughty', { synonyms: ['VAIN'] }),
      noun('narrow', { primaryDefinition: 'A narrow meaning.' }),
      noun('wide', { extraDefinitions: ['A narrow meaning.'] }),
    ];
    /** The Lemmas that must not be offered in the Round that asks the Lemma. */
    const fitsToo = new Map([
      ['brisk', 'showy'],
      ['showy', 'brisk'],
      ['proud', 'haughty'],
      ['haughty', 'proud'],
      ['narrow', 'wide'],
    ]);
    const asked = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const app = await runWith({ words: pack }, ['knowledge'], seed);
      for (const lemma of fitsToo.keys()) await app.knowledge.tap(`w_${lemma}`, 'unknown');
      await app.game.start('guess-word');
      while (current(app).status === 'playing' && current(app).round.form === 'pick') {
        const { round } = current(app);
        const answer = pack.find(({ primaryDefinition }) => primaryDefinition === round.prompt);
        if (answer === undefined) throw new Error(`No Word has the Definition «${round.prompt}»`);
        const options = optionsOf(round).map(({ text }) => text);
        asked.add(answer.lemma);
        expect(options).toContain(answer.lemma);
        expect(options).not.toContain(fitsToo.get(answer.lemma));
        await play(app, true, () => options.indexOf(answer.lemma));
      }
    }
    expect([...fitsToo.keys()].filter((lemma) => !asked.has(lemma))).toEqual([]);
  });

  it('never asks about or offers a place name, a proverb or a Retired idiom, even one marked «Не знаю»', async () => {
    const app = await runWith({ idioms });
    for (const id of [...placeNames, ...proverbs]) await app.knowledge.tap(id, 'unknown');

    const played = await playAll(app);

    const shown = played.flatMap((round) => [round.entry, ...offered(round)]).map(askedId);
    expect(
      shown.filter((id) => placeNames.includes(id) || proverbs.includes(id) || id === 'i_old'),
    ).toEqual([]);
  });

  it("can't start with 14 idioms and 3 place names: a place name makes no Round", async () => {
    const app = await runWith({
      idioms: idioms.filter(({ id }) => ![...twins, 'i_idiom15', 'i_idiom16'].includes(id)),
    });

    expect(app.game.state.modes).toEqual([
      {
        modeId: 'guess-word',
        entryKind: 'word',
        group: 'lead',
        canStart: false,
        refusal: 'too-few-entries',
      },
    ]);
  });

  it("doesn't ask about History with 14 Words and 2 place names in it: a place name makes no Round", async () => {
    const met = numbered('w_nnoun', 14);
    const app = await run({
      pack: createMemoryContentPort({ categories, words, idioms }),
      on: ['knowledge', 'idioms'],
      records: historyOf([...met, 'i_place01', 'i_place02']),
    });

    const played = await playAll(app);

    // History is below the threshold, so the Game asks about the whole pack, not History first.
    expect(played.filter(({ entry }) => !met.includes(askedId(entry))).length).toBeGreaterThan(1);
  });

  it('asks about Words and idioms in one Game: a Word Round offers Words only, an idiom Round idioms only', async () => {
    const unknown = ['i_idiom01', 'i_idiom02', 'i_idiom03'];
    const app = await runWith({ words, idioms });
    for (const id of unknown) await app.knowledge.tap(id, 'unknown');

    const played = await playAll(app);

    const kinds = played.map(({ entry }) => entry.kind);
    expect(kinds).toContain('word');
    expect(kinds).toContain('idiom');
    for (const round of picksOf(played)) {
      expect(offered(round).map(({ kind }) => kind)).toEqual(Array(4).fill(round.entry.kind));
    }
    expect(played.filter(({ entry }) => unknown.includes(askedId(entry)))).toHaveLength(3);
  });

  it('asks an idiom due for Review today along with the Words in History', async () => {
    const history = historyOf(numbered('w_nnoun', 14).concat('w_snoun03'));
    const due = userStateRecords.knowledge
      .record('i_idiom01')
      .change({ mark: 'known', step: 3, reviewDay: '2026-10-11', learned: false }) as Map<
      string,
      string
    >;
    const runOver = (records: Map<string, string>) =>
      run({
        pack: createMemoryContentPort({ categories, words, idioms }),
        on: ['knowledge', 'idioms'],
        records,
      });

    const before = await playAll(await runOver(new Map(history)));
    const after = await playAll(await runOver(new Map([...history, ...due])));

    expect(before.map(({ entry }) => entry.kind)).not.toContain('idiom');
    expect(after.map(({ entry }) => askedId(entry))).toContain('i_idiom01');
  });

  it('never offers a Hidden idiom as a Distractor, whatever the draw', async () => {
    const hidden = ['i_idiom01', 'i_idiom02'];
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const app = await runWith({ idioms }, undefined, seed);
      for (const entryId of hidden) await app.hide({ kind: 'entry', entryId });

      const played = await playAll(app);

      const shown = played.flatMap((round) => [round.entry, ...offered(round)]).map(askedId);
      expect(shown.filter((id) => hidden.includes(id))).toEqual([]);
    }
  });

  it('marks the idiom of a wrong answer «Не знаю»', async () => {
    const app = await runWith({ idioms });
    await app.game.start('guess-word');
    const { round } = current(app);
    const asked = offered(round)[rightAmong(round)]?.id ?? '';

    await play(app, false, rightAmong);

    expect(app.knowledge.state.shown.get(asked)).toBe('unknown');
  });

  it('asks no idiom with Idioms out of the Mix or the Feature Switch off, and still plays the Words', async () => {
    const unknown = ['i_idiom01', 'i_idiom02', 'i_idiom03'];
    const outOfMix = await runWith({ words, idioms });
    for (const id of unknown) await outOfMix.knowledge.tap(id, 'unknown');
    await outOfMix.mix.setKind('idiom', false);
    const switchedOff = await runWith({ words, idioms }, ['knowledge']);

    for (const app of [outOfMix, switchedOff]) {
      expect(app.game.state.modes).toEqual([
        { modeId: 'guess-word', entryKind: 'word', group: 'lead', canStart: true },
      ]);
      const played = await playAll(app);
      expect(played).toHaveLength(GAME_ROUNDS);
      expect(
        played.flatMap((round) => [round.entry, ...offered(round)]).map(({ kind }) => kind),
      ).not.toContain('idiom');
    }
  });
});

describe('the Synonym Rows «Вгадай слово» asks about', () => {
  const rowOf = (id: string, dominant: string, members: readonly string[]): SynonymRow => ({
    kind: 'synonymRow',
    id,
    dominant: { text: dominant, stress: [0] },
    meaning: `The sense of ${dominant}.`,
    members: members.map((text) => ({ text, stress: [1] })),
    example: { text: `An example of ${dominant}.` },
    sources: [{ title: 'Test source' }],
    retired: false,
  });

  /** Six live rows, two pairs of them sharing a member, and a Retired row. */
  const rows = [
    rowOf('r_go', 'іти', ['простувати', 'чимчикувати', 'шкандибати', 'дибати', 'чалапати']),
    rowOf('r_say', 'говорити', ['мовити', 'казати', 'балакати', 'гомоніти', 'проказувати']),
    rowOf('r_look', 'дивитися', ['глядіти', 'позирати', 'зиркати', 'споглядати', 'видивлятися']),
    rowOf('r_eat', 'їсти', ['споживати', 'трапезувати', 'уминати', 'наминати', 'смакувати']),
    rowOf('r_run', 'бігти', ['мчати', 'гнати', 'летіти', 'чимчикувати', 'дременути']),
    rowOf('r_shout', 'кричати', ['волати', 'горлати', 'репетувати', 'верещати', 'казати']),
    {
      ...rowOf('r_old', 'спати', ['дрімати', 'куняти', 'почивати', 'спочивати', 'ночувати']),
      retired: true,
    },
  ];
  const live = ['r_go', 'r_say', 'r_look', 'r_eat', 'r_run', 'r_shout'];

  /** What a word of a row reads in a Round: its text with its Stress. */
  const shownAs = ({ text, stress }: { text: string; stress: number[] }) =>
    renderStress({ lemma: text, stress });

  /** The row a Round asks about: the one whose dominant is its prompt, if any. */
  const rowOfRound = (round: Round) =>
    rows.find(({ dominant }) => shownAs(dominant) === round.prompt);

  /** The row a Round asks about; fails the test when it asks about a Word. */
  function rowAsked(round: Round): SynonymRow {
    const row = rowOfRound(round);
    if (row === undefined) throw new Error(`No row has the dominant «${round.prompt}»`);
    return row;
  }

  /** The texts of a row as it reads: its dominant and its members. */
  const textsOf = (row: SynonymRow) => [row.dominant, ...row.members].map(shownAs);

  /** The option that names a member of the row asked, or the Word asked. */
  const rightAmong = (round: Round) =>
    rowOfRound(round) !== undefined
      ? optionsOf(round).findIndex(({ text }) =>
          rowAsked(round).members.map(shownAs).includes(text),
        )
      : rightOf(round);

  /** The Core composition over a pack of the Words and the rows, with Synonym Rows on. */
  const runWith = ({
    synonymRows = rows,
    on = ['knowledge', 'confirmedEntries', 'synonymRows'],
    seed,
    records,
  }: {
    synonymRows?: readonly SynonymRow[];
    on?: readonly FeatureSwitch[];
    seed?: number;
    records?: Map<string, string>;
  } = {}) =>
    run({
      pack: createMemoryContentPort({ categories, words, synonymRows }),
      on,
      ...(records === undefined ? {} : { records }),
      ...(seed === undefined ? {} : { seed }),
    });

  /** Plays «Вгадай слово» to its end, wrong only in the Rounds about the Entries listed. */
  async function playAll(app: Composition, wrongOn: readonly string[] = []) {
    await app.game.start('guess-word');
    while (current(app).status === 'playing') {
      const { round } = current(app);
      const asked = (rowOfRound(round) ?? answerOf(round)).id;
      await play(app, !wrongOn.includes(asked), rightAmong);
    }
    return current(app).played;
  }

  /** Marks the Entries «Не знаю», so the Game asks about up to 5 of them. */
  async function unknown(app: Composition, ids: readonly string[]) {
    for (const id of ids) await app.knowledge.tap(id, 'unknown');
    return app;
  }

  it('asks the dominant of a row with four words, one of them its member, and shows the member with its Example once answered', async () => {
    const app = await unknown(await runWith(), live.slice(0, 5));

    const played = await playAll(app);

    const rowRounds = played.filter(({ entry }) => entry.kind === 'synonymRow');
    expect(rowRounds.map(({ entry }) => askedId(entry))).toEqual(
      expect.arrayContaining(live.slice(0, 5)),
    );
    for (const { entry, prompt, options, answer } of rowRounds.map(pickPlayed)) {
      if (entry.kind !== 'synonymRow') throw new Error(`A Round asked about ${askedId(entry)}`);
      expect(prompt).toBe(shownAs(entry.dominant));
      expect(options).toHaveLength(4);
      const members = options.filter(({ text }) => entry.members.map(shownAs).includes(text));
      expect(members).toEqual([options[answer.correct]]);
      expect(options.every(({ stressedVowels }) => stressedVowels.length === 1)).toBe(true);
      expect(answer.sheet).toEqual({ answer: options[answer.correct], example: entry.example });
    }
  });

  it('marks each Round with the kind of Entry it asks about, so the screen lays out a row Round as one', async () => {
    const app = await unknown(await runWith(), live.slice(0, 5));

    const played = await playAll(app);

    expect(played.some(({ entryKind }) => entryKind === 'synonymRow')).toBe(true);
    expect(played.some(({ entryKind }) => entryKind === 'word')).toBe(true);
    for (const { entry, entryKind } of played) expect(entryKind).toBe(entry.kind);
  });

  it('offers as Distractors only members of other live rows, never a text of the row asked, whatever the draw', async () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const app = await unknown(await runWith({ seed }), ['r_go', 'r_say', 'r_run', 'r_shout']);

      const played = await playAll(app);

      const rowRounds = played.filter(({ entry }) => entry.kind === 'synonymRow');
      expect(rowRounds.length).toBeGreaterThanOrEqual(4);
      for (const round of rowRounds) {
        const asked = rowAsked(round);
        const others = rows.filter(({ id }) => live.includes(id) && id !== asked.id);
        const distractors = optionsOf(round).filter(
          (_, index) => index !== pickPlayed(round).answer.correct,
        );
        expect(new Set(optionsOf(round).map(({ text }) => text)).size).toBe(4);
        for (const { text } of distractors) {
          expect(textsOf(asked)).not.toContain(text);
          expect(others.some((row) => row.members.map(shownAs).includes(text))).toBe(true);
        }
      }
    }
  });

  it('plays rows with 4 rows in the Mix, and none with fewer: 3 live rows, or 4 with one Hidden', async () => {
    const four = rows.filter(({ id }) =>
      ['r_go', 'r_say', 'r_look', 'r_eat', 'r_old'].includes(id),
    );
    const three = four.filter(({ id }) => id !== 'r_eat');
    const askedKinds = async (app: Composition) =>
      (await playAll(await unknown(app, live))).map(({ entry }) => entry.kind);
    const hidden = userStateRecords.hiddenEntries
      .record('r_eat')
      .change('2026-10-01T09:00:00.000Z') as Map<string, string>;
    const hiding = await runWith({ synonymRows: four, records: new Map(hidden) });

    expect(await askedKinds(await runWith({ synonymRows: four }))).toContain('synonymRow');
    for (const app of [await runWith({ synonymRows: three }), hiding]) {
      expect(app.game.state.modes).toEqual([
        { modeId: 'guess-word', entryKind: 'word', group: 'lead', canStart: true },
      ]);
      const kinds = await askedKinds(app);
      expect(kinds).toHaveLength(GAME_ROUNDS);
      expect(kinds).not.toContain('synonymRow');
    }
  });

  it('marks the row of a wrong answer «Не знаю», and leaves a row answered right unmarked', async () => {
    const app = await runWith({ seed: 3 });

    const played = await playAll(app, ['r_go', 'r_say', 'r_look']);

    const rowRounds = played.filter(({ entry }) => entry.kind === 'synonymRow');
    expect(rowRounds.length).toBeGreaterThan(0);
    for (const { entry, right } of rowRounds) {
      expect(app.knowledge.state.shown.get(askedId(entry))).toBe(right ? undefined : 'unknown');
    }
    expect(rowRounds.some(({ right }) => !right)).toBe(true);
  });

  it('confirms the Entry of every right answer, a Word by its rarity, and not the Entry of a wrong one', async () => {
    const app = await runWith({ seed: 3 });

    const played = await playAll(app, ['r_go', 'r_say', 'w_nnoun01', 'w_nnoun02']);

    const right = new Set(played.filter(({ right }) => right).map(({ entry }) => askedId(entry)));
    const wrong = played.filter(({ right }) => !right).map(({ entry }) => askedId(entry));
    expect(wrong.length).toBeGreaterThan(0);
    const rightWords = [...right].filter((id) => id.startsWith('w_'));
    expect(rightWords.length).toBeGreaterThan(0);
    expect(right.size).toBeGreaterThan(rightWords.length);
    expect(app.knowledge.state.confirmed).toEqual({
      total: right.size,
      byRarity: { 1: 0, 2: 0, 3: rightWords.length, 4: 0, 5: 0 },
    });
  });

  it('lists a row Round in the Game Review led by its dominant, right or wrong', async () => {
    const app = await unknown(await runWith({ seed: 3 }), live.slice(0, 5));

    const played = await playAll(app, ['r_go', 'r_say']);

    const rows = buildGameReview(played).flatMap((row) => {
      const round = played[row.number - 1];
      return round?.entry.kind === 'synonymRow' ? [{ row, round, entry: round.entry }] : [];
    });
    expect(rows.some(({ row }) => row.right)).toBe(true);
    expect(rows.some(({ row }) => !row.right)).toBe(true);
    for (const { row, round, entry } of rows) {
      expect(row).toMatchObject({
        number: round.number,
        right: !['r_go', 'r_say'].includes(entry.id),
        word: { text: round.prompt, stressedVowels: [expect.any(String)] },
      });
    }
  });

  it('asks no row with Synonym Rows out of the Mix or the Feature Switch off, and still plays the Words', async () => {
    const outOfMix = await unknown(await runWith(), live);
    await outOfMix.mix.setKind('synonymRow', false);
    const switchedOff = await unknown(await runWith({ on: ['knowledge'] }), live);

    for (const app of [outOfMix, switchedOff]) {
      const played = await playAll(app);
      expect(played).toHaveLength(GAME_ROUNDS);
      expect(played.map(({ entry }) => entry.kind)).not.toContain('synonymRow');
    }
  });
});

describe('the Tips «Вгадай слово» asks about', () => {
  const tipOf = (id: string, withExample = true): Tip => ({
    kind: 'tip',
    id,
    title: `The rule of ${id}`,
    standardForm: `The right way of ${id}`,
    explanation: `Why ${id} is said so.`,
    ...(withExample ? { example: { text: `An example of ${id}.` } } : {}),
    sources: [{ title: 'Test source' }],
    gameQuestion: {
      prompt: `How is ${id} said?`,
      rightAnswer: `${id}: right`,
      wrongAnswers: [`${id}: wrong 1`, `${id}: wrong 2`, `${id}: wrong 3`],
    },
    retired: false,
  });

  /** Five live Tips, one with no Example, and a Retired Tip. */
  const tips = [
    tipOf('t_time'),
    tipOf('t_greet', false),
    tipOf('t_comma'),
    tipOf('t_apology'),
    tipOf('t_thanks'),
    { ...tipOf('t_old'), retired: true },
  ];
  const live = ['t_time', 't_greet', 't_comma', 't_apology', 't_thanks'];

  /** The Tip a Round asks about: the one whose own question is its prompt, if any. */
  const tipOfRound = (round: Round) =>
    tips.find(({ gameQuestion }) => gameQuestion.prompt === round.prompt);

  /** The option that names the right answer of the Tip asked, or the Word asked. */
  const rightAmong = (round: Round) => {
    const tip = tipOfRound(round);
    return tip === undefined
      ? rightOf(round)
      : optionsOf(round).findIndex(({ text }) => text === tip.gameQuestion.rightAnswer);
  };

  /** The Core composition over a pack of the Words and the Tips, with Tips on. */
  const runWith = ({
    on = ['knowledge', 'tips'],
    seed,
  }: { on?: readonly FeatureSwitch[]; seed?: number } = {}) =>
    run({
      pack: createMemoryContentPort({ categories, words, tips }),
      on,
      ...(seed === undefined ? {} : { seed }),
    });

  /** Plays «Вгадай слово» to its end, wrong only in the Rounds about the Entries listed. */
  async function playAll(app: Composition, wrongOn: readonly string[] = []) {
    await app.game.start('guess-word');
    while (current(app).status === 'playing') {
      const { round } = current(app);
      const asked = (tipOfRound(round) ?? answerOf(round)).id;
      await play(app, !wrongOn.includes(asked), rightAmong);
    }
    return current(app).played;
  }

  /** Marks the Entries «Не знаю», so the Game asks about up to 5 of them. */
  async function unknown(app: Composition, ids: readonly string[]) {
    for (const id of ids) await app.knowledge.tap(id, 'unknown');
    return app;
  }

  it('asks a Tip its own question with its four answers, exactly one right, and shows the right answer with its Example once answered', async () => {
    const app = await unknown(await runWith(), live);

    const played = await playAll(app);

    const tipRounds = played.filter(({ entry }) => entry.kind === 'tip');
    expect(tipRounds.map(({ entry }) => askedId(entry)).toSorted()).toEqual(live.toSorted());
    for (const { entry, prompt, options, answer } of tipRounds.map(pickPlayed)) {
      if (entry.kind !== 'tip') throw new Error(`A Round asked about ${askedId(entry)}`);
      const { gameQuestion } = entry;
      expect(prompt).toBe(gameQuestion.prompt);
      expect(options.map(({ text }) => text).toSorted()).toEqual(
        [gameQuestion.rightAnswer, ...gameQuestion.wrongAnswers].toSorted(),
      );
      expect(options.filter(({ text }) => text === gameQuestion.rightAnswer)).toEqual([
        options[answer.correct],
      ]);
      expect(options.every(({ stressedVowels }) => stressedVowels.length === 0)).toBe(true);
      expect(answer.sheet).toEqual({ answer: options[answer.correct], example: entry.example });
    }
  });

  it('marks each Round with the kind of Entry it asks about, so the screen lays out a Tip Round as one', async () => {
    const app = await unknown(await runWith(), live);
    await app.game.start('guess-word');

    const kinds = new Set<string>();
    while (current(app).status === 'playing') {
      const { round } = current(app);
      kinds.add(round.entryKind);
      expect(round.entryKind).toBe(tipOfRound(round) === undefined ? 'word' : 'tip');
      await play(app, true, rightAmong);
    }
    expect([...kinds].toSorted()).toEqual(['tip', 'word']);
  });

  it('shuffles the four answers with the injected randomness', async () => {
    const places = new Set<number>();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const app = await unknown(await runWith({ seed }), live);
      for (const { entry, answer } of picksOf(await playAll(app)).map(pickPlayed)) {
        if (entry.kind === 'tip') places.add(answer.correct);
      }
    }

    expect(places.size).toBeGreaterThan(1);
  });

  it('marks the Tip of a wrong answer «Не знаю», and leaves a Tip answered right unmarked', async () => {
    const app = await runWith({ seed: 1 });

    const played = await playAll(app, ['t_time', 't_greet', 't_comma']);

    const tipRounds = played.filter(({ entry }) => entry.kind === 'tip');
    expect(tipRounds.length).toBeGreaterThan(0);
    for (const { entry, right } of tipRounds) {
      expect(app.knowledge.state.shown.get(askedId(entry))).toBe(right ? undefined : 'unknown');
    }
    expect(tipRounds.some(({ right }) => !right)).toBe(true);
  });

  it('lists a Tip Round in the Game Review led by its title, right or wrong', async () => {
    const app = await unknown(await runWith({ seed: 3 }), live);

    const played = await playAll(app, ['t_time', 't_greet']);

    const rows = buildGameReview(played).flatMap((row) => {
      const round = played[row.number - 1];
      return round?.entry.kind === 'tip' ? [{ row, round, entry: round.entry }] : [];
    });
    expect(rows).toHaveLength(live.length);
    expect(rows.filter(({ row }) => !row.right)).toHaveLength(2);
    for (const { row, round, entry } of rows) {
      expect(row).toMatchObject({
        number: round.number,
        right: !['t_time', 't_greet'].includes(entry.id),
        word: { text: entry.title, stressedVowels: [] },
      });
    }
  });

  it('asks no Tip with Tips out of the Mix or the Feature Switch off, and still plays the Words', async () => {
    const outOfMix = await unknown(await runWith(), live);
    await outOfMix.mix.setKind('tip', false);
    const switchedOff = await unknown(await runWith({ on: ['knowledge'] }), live);

    for (const app of [outOfMix, switchedOff]) {
      const played = await playAll(app);
      expect(played).toHaveLength(GAME_ROUNDS);
      expect(played.map(({ entry }) => entry.kind)).not.toContain('tip');
    }
  });
});

describe('the rules of a Game', () => {
  it('tells the shell when a wrong answer costs its Life: as the Life haptic comes', async () => {
    const app = await run();
    await app.game.start('guess-word');
    const pending: { delay: number; run: () => void }[] = [];
    const played: string[] = [];
    const haptics = createGameHaptics({
      haptics: createHaptics({
        engine: {
          selection: () => played.push('selection'),
          impactLight: () => played.push('impactLight'),
          impactMedium: () => played.push('impactMedium'),
          success: () => played.push('success'),
          warning: () => played.push('warning'),
        },
        vibration: () => true,
      }),
      schedule: (run, delay) => {
        pending.push({ delay, run });
        return () => undefined;
      },
    });

    haptics.wrongAnswer();
    haptics.lifeLost();

    expect(pending.map(({ delay }) => delay)).toEqual([current(app).round.lifeLostAfter]);
    pending[0]?.run();
    expect(played).toEqual(['warning', 'impactMedium']);
  });

  it('starts a new Game with no played Rounds', async () => {
    const app = await run();
    await playGame(app);

    await app.game.start('guess-word');

    expect(current(app).played).toEqual([]);
  });

  it('asks 15 different Words in one Game', async () => {
    for (const seed of [1, 2, 3]) {
      const app = await run({ seed });

      const answers = (await playGame(app)).map((round) => answerOf(round).id);

      expect(new Set(answers).size).toBe(GAME_ROUNDS);
    }
  });

  it('takes no answer and no «Далі» once the Game is over, and «Ще раз» starts a new one', async () => {
    const app = await run();
    await playGame(app);
    const over = app.game.state;

    void app.game.answer({ form: 'pick', option: 0 });
    await app.game.next();
    expect(app.game.state).toBe(over);

    await app.game.start('guess-word');

    expect(current(app)).toMatchObject({ roundsPassed: 0, lives: GAME_LIVES, status: 'playing' });
    expect(current(app).round.number).toBe(1);
  });

  it("shows the mode screen, saying why, when «Ще раз» finds the mode can't start any more", async () => {
    const app = await run();
    await playGame(app);
    // Nature alone, with three of its Words hidden, leaves 14.
    await app.hide({ kind: 'category', categoryId: 'speech' });
    await app.hide({ kind: 'category', categoryId: 'crafts' });
    for (const entryId of ['w_nnoun01', 'w_nnoun02', 'w_nnoun03']) {
      await app.hide({ kind: 'entry', entryId });
    }

    await app.game.start('guess-word');

    expect(app.game.state).toEqual({
      modes: [
        {
          modeId: 'guess-word',
          entryKind: 'word',
          group: 'lead',
          canStart: false,
          refusal: 'too-few-entries',
          best: { result: 15, of: 15 },
        },
      ],
      current: undefined,
      bestResults: { 'guess-word': 15 },
    });
  });

  it('goes back to the mode screen when the reader leaves a finished Game', async () => {
    const app = await run();
    await playGame(app);

    app.game.leave();

    expect(app.game.state.current).toBeUndefined();
    expect(app.game.state.modes).toEqual([
      {
        modeId: 'guess-word',
        entryKind: 'word',
        group: 'lead',
        canStart: true,
        best: { result: 15, of: 15 },
      },
    ]);
  });

  it('drops a Game left midway, in a Round or after an answer, and shows the mode screen', async () => {
    const app = await run();
    await app.game.start('guess-word');
    await play(app, false);

    app.game.leave();
    expect(app.game.state.current).toBeUndefined();
    expect(app.game.state.modes).toEqual([
      { modeId: 'guess-word', entryKind: 'word', group: 'lead', canStart: true },
    ]);

    await app.game.start('guess-word');
    void app.game.answer({ form: 'pick', option: 0 });
    expect(current(app).status).toBe('answered');

    app.game.leave();
    expect(app.game.state.current).toBeUndefined();
  });

  it('takes no answer and no «Далі» for a Game that was left', async () => {
    const app = await run();
    await app.game.start('guess-word');
    app.game.leave();
    const modeScreen = app.game.state;

    void app.game.answer({ form: 'pick', option: 0 });
    await app.game.next();

    expect(app.game.state).toBe(modeScreen);
  });

  it('writes nothing to the user state when a Game is left, and allows a new Game from the start', async () => {
    const { port, writes } = recordingPort(new Map());
    const app = await run({ port });
    await app.game.start('guess-word');
    await play(app, false);
    await play(app, false);
    writes.length = 0;

    app.game.leave();
    await app.game.start('guess-word');

    expect(writes).toEqual([]);
    expect(current(app)).toMatchObject({
      roundsPassed: 0,
      lives: GAME_LIVES,
      status: 'playing',
      round: { number: 1, answer: undefined },
    });
  });

  it('tells its subscribers when a Game is left, and not when there is none', async () => {
    const app = await run();
    let changes = 0;
    app.game.subscribe(() => {
      changes += 1;
    });

    app.game.leave();
    expect(changes).toBe(0);

    await app.game.start('guess-word');
    app.game.leave();
    expect(changes).toBe(2);
  });

  it('tells its subscribers of every change', async () => {
    const app = await run();
    let changes = 0;
    app.game.subscribe(() => {
      changes += 1;
    });

    await app.game.start('guess-word');
    void app.game.answer({ form: 'pick', option: 0 });
    await app.game.next();

    expect(changes).toBe(3);
  });
});

describe('the Words a Game asks about', () => {
  const met = numbered('w_nnoun', 14).concat('w_snoun03');

  it('asks only Words in History once 15 eligible ones are there, with Distractors from every eligible Word', async () => {
    const app = await run({ records: historyOf(met) });

    const rounds = await playGame(app);

    expect(rounds.map((round) => answerOf(round).id).toSorted()).toEqual(met.toSorted());
    const distractors = picksOf(rounds).flatMap((round) =>
      optionWordsOf(round).filter((option) => option !== answerOf(round)),
    );
    expect(distractors.some((distractor) => !met.includes(distractor.id))).toBe(true);
  });

  it('keeps asking the Words in History in a new Cycle with nothing Seen yet', async () => {
    const records = new Map([
      ...historyOf(met),
      ...(userStateRecords.cycle.change({ id: 4, seed: 99 }) as Map<string, string>),
    ]);
    const app = await run({ records });

    const rounds = await playGame(app);

    expect(rounds.every((round) => met.includes(answerOf(round).id))).toBe(true);
  });

  it('asks every eligible Word while fewer than 15 eligible ones are in History', async () => {
    const app = await run({ records: historyOf(met) });
    // One of the 15 Hidden leaves 14 eligible Words in History.
    await app.hide({ kind: 'entry', entryId: 'w_snoun03' });

    const rounds = await playGame(app);

    expect(rounds.some((round) => !met.includes(answerOf(round).id))).toBe(true);
    expect(rounds.some((round) => answerOf(round).id === 'w_snoun03')).toBe(false);
  });

  it('never asks about or offers a Hidden Entry, a Word of a Hidden Category or a Retired Word', async () => {
    const left = ['w_nnoun01', 'w_cnoun01', 'w_cnoun02', 'w_cnoun03', 'w_retired'];
    for (const seed of [1, 2, 3, 4]) {
      const app = await run({ seed });
      await app.hide({ kind: 'entry', entryId: 'w_nnoun01' });
      await app.hide({ kind: 'category', categoryId: 'crafts' });

      for (const round of await playGame(app)) {
        const shown = shownWordsOf(round).map((option) => option.id);
        expect(shown.filter((id) => left.includes(id))).toEqual([]);
      }
    }
  });

  it('never asks about or offers a Word above the Rarity Range', async () => {
    // 16 Words of rarity 1 and 2 over the pack's Words, all of rarity 3.
    const common = numbered('w_common', 16).map((id) =>
      word(id, 'crafts', { rarity: id.endsWith('1') ? 1 : 2 }),
    );
    const pack = createMemoryContentPort({ categories, words: [...words, ...common] });
    const commonReading = (text: string) => common.find((w) => renderStress(w) === text);
    for (const seed of [1, 2, 3]) {
      const app = await run({ seed, pack });
      await app.rarityRange.set({ from: 1, to: 2 });

      await app.game.start('guess-word');
      while (current(app).status === 'playing') {
        const { round } = current(app);
        if (round.form === 'typed') {
          const asked = common.find(({ primaryDefinition }) => primaryDefinition === round.prompt);
          expect(asked).toBeDefined();
          void app.game.answer({ form: 'typed', text: asked?.lemma ?? '' });
          await app.game.next();
          continue;
        }
        expect(optionsOf(round).every(({ text }) => commonReading(text) !== undefined)).toBe(true);
        const right = optionsOf(round).findIndex(
          ({ text }) => commonReading(text)?.primaryDefinition === round.prompt,
        );
        expect(right).not.toBe(-1);
        void app.game.answer({ form: 'pick', option: right });
        await app.game.next();
      }
    }
  });

  it('never asks about or offers an Entry hidden during the Game in the Rounds after', async () => {
    for (const seed of [1, 2, 3]) {
      const app = await run({ seed });
      await app.game.start('guess-word');
      await play(app, true);
      const hiddenWord = optionWordsOf(current(app).round)[0]?.id ?? '';
      await app.hide({ kind: 'category', categoryId: 'speech' });
      await app.hide({ kind: 'entry', entryId: hiddenWord });

      const later: Round[] = [];
      while (current(app).status === 'playing') {
        await play(app, true);
        if (current(app).status === 'playing') later.push(current(app).round);
      }

      expect(later).toHaveLength(GAME_ROUNDS - 2);
      for (const round of later) {
        const shown = shownWordsOf(round);
        expect(shown.filter((w) => w.categoryId === 'speech' || w.id === hiddenWord)).toEqual([]);
      }
    }
  });

  it('writes no Seen, no History and no Active Day while it is played, only its Best result', async () => {
    const records = new Map<string, string>();
    const { port, writes } = recordingPort(records);
    // The knowledge Feature Switch off, so no mistake writes a «Не знаю» mark.
    const app = await run({ port, on: ['rarityCeiling'] });
    writes.length = 0;

    await playGame(app, [3, 4]);
    await playGame(app, [3, 4, 5]);

    expect(writes).toEqual([userStateRecords.gameBest.record('guess-word').change(13)]);
    expect(app.history.list).toEqual([]);
  });
});

// Spec #461: up to 5 of the 15 Rounds ask about Entries the reader is weak on.
describe('the Rounds about Entries marked «Не знаю» or due', () => {
  const unknown = numbered('w_nnoun', 8);

  /** The Words the Rounds ask about, in order. */
  const asked = (rounds: readonly Round[]) => rounds.map((round) => answerOf(round).id);

  it('asks 5 of 8 Words marked «Не знаю», and no more of them', async () => {
    const app = await run();
    for (const id of unknown) await app.knowledge.tap(id, 'unknown');

    const ids = asked(await playGame(app));

    expect(ids.filter((id) => unknown.includes(id))).toHaveLength(5);
    expect(new Set(ids).size).toBe(GAME_ROUNDS);
  });

  // The weak Entries take places drawn at random among the first 15 Rounds.
  it('asks the Words marked «Не знаю» at places drawn anew for each Game, not first', async () => {
    const places: number[][] = [];
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const app = await run({ seed });
      for (const id of unknown) await app.knowledge.tap(id, 'unknown');

      const ids = asked(await playGame(app));

      places.push(ids.flatMap((id, place) => (unknown.includes(id) ? [place] : [])));
    }

    for (const ofGame of places) expect(ofGame).toHaveLength(5);
    expect(new Set(places.map(String)).size).toBeGreaterThan(1);
    expect(places.some((ofGame) => ofGame[0] !== 0)).toBe(true);
    expect(places.some((ofGame) => ofGame.some((place) => place >= 5))).toBe(true);
  });

  it('keeps the stages of «Вгадай слово» whatever the places of the Words marked «Не знаю»', async () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const app = await run({ seed });
      for (const id of unknown) await app.knowledge.tap(id, 'unknown');

      const rounds = await playGame(app);

      expect(rounds).toHaveLength(GAME_ROUNDS);
      expect(rounds.slice(0, 5).every(({ form }) => form === 'pick')).toBe(true);
      expect(rounds.slice(10).map(({ form }) => form)).toEqual(Array(5).fill('typed'));
    }
  });

  it('asks both of 2 Words marked «Не знаю», the rest from History as before', async () => {
    const met = numbered('w_nnoun', 14).concat('w_snoun03');
    const app = await run({ records: historyOf(met) });
    await app.knowledge.tap('w_cnoun01', 'unknown');
    await app.knowledge.tap('w_cnoun02', 'unknown');

    const ids = asked(await playGame(app));

    expect(ids.filter((id) => !met.includes(id)).toSorted()).toEqual(['w_cnoun01', 'w_cnoun02']);
  });

  it('asks a Word due for Review today, Known on its 1-day Review before', async () => {
    const records = new Map(
      userStateRecords.knowledge
        .record('w_cnoun01')
        .change({ mark: 'known', step: 3, reviewDay: '2026-10-11', learned: false }) as Map<
        string,
        string
      >,
    );
    const app = await run({
      records: new Map([...historyOf(numbered('w_nnoun', 14).concat('w_snoun03')), ...records]),
    });

    expect(asked(await playGame(app))).toContain('w_cnoun01');
  });

  /** The records of one app run, in which the reader marks what `mark` says; a later run finds its Cycle and draws alike. */
  async function marked(mark?: (app: Composition) => Promise<void>) {
    const records = new Map<string, string>();
    const app = await run({ records });
    if (mark !== undefined) await mark(app);
    return records;
  }

  it('plans the Rounds as before without a mark, with Learned Words only, and with the knowledge Feature Switch off', async () => {
    const before = asked(
      await playGame(await run({ records: await marked(), on: ['rarityCeiling'] })),
    );

    expect(asked(await playGame(await run({ records: await marked() })))).toEqual(before);

    const learned = await marked(async (app) => {
      await app.knowledge.tap('w_nnoun01', 'known');
      await app.knowledge.tap('w_nnoun02', 'known');
    });
    expect(asked(await playGame(await run({ records: learned })))).toEqual(before);

    const unknownOff = await marked(async (app) => {
      for (const id of unknown) await app.knowledge.tap(id, 'unknown');
    });
    expect(
      asked(await playGame(await run({ records: unknownOff, on: ['rarityCeiling'] }))),
    ).toEqual(before);
  });
});

// Spec #461: a wrong answer marks the Entry «Не знаю»; a right one changes nothing.
describe('the Knowledge Marks a Game leaves', () => {
  const tomorrow: Clock = { ...clock, now: () => new Date('2026-10-12T09:00:00+03:00') };

  /** A record of `w_cnoun01` on its 3-day Review, due today, so a Game asks about it, with History enough. */
  function dueOnThreeDays(): Map<string, string> {
    const record = userStateRecords.knowledge
      .record('w_cnoun01')
      .change({ mark: 'known', step: 3, reviewDay: '2026-10-11', learned: false }) as Map<
      string,
      string
    >;
    return new Map([...historyOf(numbered('w_nnoun', 14).concat('w_snoun03')), ...record]);
  }

  /** The «Вчу» list as the Entries and the local days until their Review. */
  const learningOf = (app: Composition) =>
    app.knowledge.state.learning.map(({ entryId, daysUntilReview }) => [entryId, daysUntilReview]);

  /** Plays «Вгадай слово» to its end, wrong only in the Round that asks about the Word. */
  async function playWrongOn(app: Composition, wordId: string): Promise<void> {
    await app.game.start('guess-word');
    while (current(app).status === 'playing') {
      await play(app, answerOf(current(app).round).id !== wordId);
    }
  }

  it('marks the Word of a wrong answer «Не знаю», due for Review tomorrow', async () => {
    const records = new Map<string, string>();
    const app = await run({ records });
    await app.game.start('guess-word');
    const asked = answerOf(current(app).round).id;

    await play(app, false);

    expect(app.knowledge.state.shown.get(asked)).toBe('unknown');
    expect(learningOf(app)).toEqual([[asked, 1]]);
    expect(app.knowledge.state.due).toEqual([]);
    expect((await run({ records, time: tomorrow })).knowledge.state.due).toEqual([asked]);
  });

  it('starts the Review of a Word answered wrong again at 1 day', async () => {
    const app = await run({ records: dueOnThreeDays() });

    await playWrongOn(app, 'w_cnoun01');

    expect(app.knowledge.state.shown.get('w_cnoun01')).toBe('unknown');
    expect(learningOf(app)).toEqual([['w_cnoun01', 1]]);
    expect(app.knowledge.state.known.word).toBe(0);
  });

  it('leaves every record as it was after right answers', async () => {
    const app = await run({ records: dueOnThreeDays() });

    const rounds = await playGame(app);

    expect(rounds.map((round) => answerOf(round).id)).toContain('w_cnoun01');
    expect(learningOf(app)).toEqual([['w_cnoun01', 0]]);
    expect(app.knowledge.state).toMatchObject({ known: { word: 1 }, due: ['w_cnoun01'] });
  });

  it('goes on to the next Round when the «Не знаю» mark fails to write, and reports the failure', async () => {
    const memory = createMemoryUserStatePort(new Map());
    let failing = false;
    const app = await run({
      port: {
        ...memory,
        write: (changes) =>
          failing ? Promise.reject(new Error('The disk is full')) : memory.write(changes),
      },
    });
    await app.game.start('guess-word');
    const asked = answerOf(current(app).round).id;

    failing = true;
    const { round } = current(app);
    await expect(
      app.game.answer({ form: 'pick', option: (rightOf(round) + 1) % 4 }),
    ).rejects.toThrow('The disk is full');
    await app.game.next();

    expect(current(app)).toMatchObject({
      lives: GAME_LIVES - 1,
      roundsPassed: 1,
      status: 'playing',
    });
    expect(app.knowledge.state.shown.get(asked)).toBeUndefined();
    expect(learningOf(app)).toEqual([]);
  });

  it('writes the «Не знаю» mark of a wrong answer whose XP fails to write', async () => {
    const memory = createMemoryUserStatePort(new Map());
    let failures = 0;
    const app = await run({
      on: ['rarityCeiling', 'knowledge', 'xpLog'],
      port: {
        ...memory,
        write: (changes) => {
          if (failures === 0) return memory.write(changes);
          failures -= 1;
          return Promise.reject(new Error('The disk is full'));
        },
      },
    });
    await app.game.start('guess-word');
    const asked = answerOf(current(app).round).id;

    failures = 1;
    const { round } = current(app);
    await expect(
      app.game.answer({ form: 'pick', option: (rightOf(round) + 1) % 4 }),
    ).rejects.toThrow('The disk is full');

    expect(learningOf(app)).toEqual([[asked, 1]]);
  });

  it('marks nothing with the knowledge Feature Switch off, and keeps the records there are', async () => {
    const records = dueOnThreeDays();
    const app = await run({ records, on: ['rarityCeiling'] });

    await playGame(app, [3, 4, 5]);
    await playWrongOn(app, 'w_cnoun01');

    const on = await run({ records });
    expect(learningOf(on)).toEqual([['w_cnoun01', 0]]);
    expect(on.knowledge.state).toMatchObject({ known: { word: 1 }, due: ['w_cnoun01'] });
  });
});

// Spec #772, "Best result per mode": each Game Mode keeps its own Best result.
describe('the Best result per mode', () => {
  const { gameBest } = userStateRecords;
  const guessWordBest = gameBest.record('guess-word');

  it('is absent at first, on the Game and in the progress snapshot', async () => {
    const records = new Map<string, string>();
    const app = await run({ records });

    expect(app.game.state.bestResults).toEqual({});
    expect(Object.keys(app.game.state.bestResults)).toEqual([]);
    expect(app.progress.state.gameBests).toEqual([]);
    expect([...records.keys()].filter((key) => key.startsWith(gameBest.prefix))).toEqual([]);
  });

  it('is written for the mode by its first finished Game, even the shortest loss', async () => {
    const records = new Map<string, string>();
    const app = await run({ records });

    await playGame(app, [3, 4, 5]);

    // 4 Rounds passed, 2 of them right: the result screen's «2 з 5».
    expect(current(app)).toMatchObject({ roundsPassed: 4, status: 'lost' });
    expect(app.game.state.bestResults).toEqual({ 'guess-word': 2 });
    expect(guessWordBest.decode(records.get(guessWordBest.key))).toBe(2);
  });

  it('is written by a finished Game that beats it, won or lost, and unchanged by one that does not', async () => {
    const records = new Map<string, string>();
    const { port, writes } = recordingPort(records);
    // The knowledge Feature Switch off, so no mistake writes a «Не знаю» mark.
    const app = await run({ port, on: ['rarityCeiling'] });
    writes.length = 0;

    // Lost in Round 8: 5 right answers.
    await playGame(app, [6, 7, 8]);
    expect(app.game.state.bestResults['guess-word']).toBe(5);
    // Lost in Round 5: 2 right answers, fewer than 5.
    await playGame(app, [3, 4, 5]);
    expect(app.game.state.bestResults['guess-word']).toBe(5);
    // Lost in Round 8 again: 5 right answers, which don't beat it.
    await playGame(app, [3, 4, 8]);
    expect(app.game.state.bestResults['guess-word']).toBe(5);
    // Won with one wrong answer: 14 right answers, though all 15 Rounds passed.
    await playGame(app, [2]);
    expect(app.game.state.bestResults['guess-word']).toBe(14);

    expect(writes).toEqual([guessWordBest.change(5), guessWordBest.change(14)]);
    expect(guessWordBest.decode(records.get(guessWordBest.key))).toBe(14);
  });

  it("beats only the Best result of the finished Game's mode", async () => {
    const records = new Map(guessWordBest.change(7) as Map<string, string>);
    const { port, writes } = recordingPort(records);
    const app = await run({ port, on: ['rarityCeiling'], gameModes: [lemmaMode] });
    writes.length = 0;

    await app.game.start('test-lemma');
    while (current(app).status === 'playing') await play(app, true, () => 0);

    expect(app.game.state.bestResults).toEqual({ 'guess-word': 7, 'test-lemma': 15 });
    expect(writes).toEqual([gameBest.record('test-lemma').change(15)]);
    // The stats sheet shows each mode's own, out of its own Round limit (owner, 25.12).
    expect(app.progress.state.gameBests).toEqual([
      { modeId: 'guess-word', best: { result: 7, of: 15 } },
      { modeId: 'test-lemma', best: { result: 15, of: 15 } },
    ]);

    // A shorter Game of «Вгадай слово» leaves the other mode's Best result as it is.
    await playGame(app, [3, 4, 5]);
    expect(app.game.state.bestResults).toEqual({ 'guess-word': 7, 'test-lemma': 15 });
  });

  it('counts the right answers of a finished Game in a mode with no Lives too', async () => {
    const records = new Map<string, string>();
    const app = await run({ records, gameModes: [{ ...lemmaMode, lives: 'none' }] });

    await app.game.start('test-lemma');
    while (current(app).status === 'playing') {
      await play(app, current(app).round.number % 2 === 1, () => 0);
    }

    // Right in the 8 odd Rounds of 15.
    expect(current(app)).toMatchObject({ roundsPassed: 15, status: 'won' });
    expect(app.game.state.bestResults['test-lemma']).toBe(8);
    expect(gameBest.record('test-lemma').decode(records.get('game.bestRight.test-lemma'))).toBe(8);
  });

  it('shows the Game just finished in the Best result of the same snapshot', async () => {
    const app = await run({ records: guessWordBest.change(3) as Map<string, string> });
    const finished: { right: number; bestResult: number | undefined }[] = [];
    app.game.subscribe(() => {
      const { current: game, bestResults } = app.game.state;
      if (game?.status === 'won' || game?.status === 'lost') {
        const right = game.played.filter((round) => round.right).length;
        finished.push({ right, bestResult: bestResults[game.modeId] });
      }
    });

    await playGame(app, [11, 12, 13]);
    await playGame(app, [3, 4, 5]);

    expect(finished).toEqual([
      { right: 10, bestResult: 10 },
      { right: 2, bestResult: 10 },
    ]);
  });

  it('is never written by a Game left before its end', async () => {
    const records = new Map<string, string>();
    const { port, writes } = recordingPort(records);
    // The knowledge Feature Switch off, so no mistake writes a «Не знаю» mark.
    const app = await run({ port, on: ['rarityCeiling'] });
    writes.length = 0;
    await app.game.start('guess-word');
    for (let round = 1; round <= 10; round += 1) await play(app, true);
    // The last Life lost, but «Далі» not tapped: the Game isn't over yet.
    await app.game.start('guess-word');
    for (let round = 1; round < GAME_LIVES; round += 1) await play(app, false);
    void app.game.answer({ form: 'pick', option: (rightOf(current(app).round) + 1) % 4 });

    app.game.leave();

    expect(writes).toEqual([]);
    expect(app.game.state.bestResults).toEqual({});
  });

  it('keeps the Game as it was when the record fails to write, and finishes it on the next «Далі»', async () => {
    const records = new Map<string, string>();
    const memory = createMemoryUserStatePort(records);
    let failing = false;
    const app = await run({
      port: {
        ...memory,
        write: (changes) =>
          failing ? Promise.reject(new Error('The disk is full')) : memory.write(changes),
      },
    });
    await app.game.start('guess-word');
    for (let round = 1; round < GAME_LIVES; round += 1) await play(app, false);
    await app.game.answer({ form: 'pick', option: (rightOf(current(app).round) + 1) % 4 });
    const answered = app.game.state;

    failing = true;
    await expect(app.game.next()).rejects.toThrow('The disk is full');
    expect(app.game.state).toBe(answered);

    failing = false;
    await app.game.next();
    expect(current(app)).toMatchObject({ roundsPassed: GAME_LIVES - 1, status: 'lost' });
    expect(app.game.state.bestResults['guess-word']).toBe(0);
    expect(guessWordBest.decode(records.get(guessWordBest.key))).toBe(0);
  });

  it('survives reopening, a new Cycle and a cleared History', async () => {
    const records = new Map<string, string>();
    await playGame(await run({ records }), [6, 7, 8]);
    let now = new Date('2026-10-12T09:00:00+03:00').getTime();
    const time: Clock = { now: () => new Date(now), timeZone: () => 'Europe/Kyiv' };
    const app = await run({ records, time });
    expect(app.game.state.bestResults['guess-word']).toBe(5);

    // Read every card, then the card after the end-of-Cycle card starts a new Cycle.
    while (app.feed.cards.at(-1)?.kind !== 'end-of-cycle') {
      await app.feed.show(app.feed.cards.length - 1);
      now += SEEN_DWELL_MS;
      await app.feed.show(undefined);
    }
    await app.feed.show(app.feed.cards.length - 1);
    await app.feed.show(undefined);
    await app.history.clear();

    expect(app.history.list).toEqual([]);
    expect(app.game.state.bestResults['guess-word']).toBe(5);
    expect(app.progress.state.gameBests).toEqual([
      { modeId: 'guess-word', best: { result: 5, of: 15 } },
    ]);
    const reopened = await run({ records, time });
    expect(reopened.game.state.bestResults['guess-word']).toBe(5);
    expect(reopened.progress.state.gameBests).toEqual([
      { modeId: 'guess-word', best: { result: 5, of: 15 } },
    ]);
  });

  it("rides on its mode's offer, out of the mode's Round limit, or bare in a mode with none", async () => {
    const survival: GameMode = { ...lemmaMode, lives: 3, roundLimit: 'none' };
    const app = await run({
      records: guessWordBest.change(12) as Map<string, string>,
      gameModes: [survival],
    });

    // «12 з 15» for «Вгадай слово»; none yet for the mode with no Round limit.
    expect(app.game.state.modes).toEqual([
      {
        modeId: 'guess-word',
        entryKind: 'word',
        group: 'lead',
        canStart: true,
        best: { result: 12, of: 15 },
      },
      { modeId: 'test-lemma', entryKind: 'word', group: 'letters', canStart: true },
    ]);

    await app.game.start('test-lemma');
    for (const right of [true, true, false, false, false]) {
      await play(app, right, () => 0);
    }

    // «2», a bare number of right answers, once its first Game is over.
    expect(current(app)).toMatchObject({ roundsPassed: 4, status: 'lost' });
    expect(app.game.state.modes[1]).toEqual({
      modeId: 'test-lemma',
      entryKind: 'word',
      group: 'letters',
      canStart: true,
      best: { result: 2 },
    });
    expect(app.game.state.modes[1]?.best).not.toHaveProperty('of');
    expect(app.game.state.modes[0]).toMatchObject({ best: { result: 12, of: 15 } });
  });

  it('rides on the offer while the modes are still planned', async () => {
    // The Game alone reads the Words in full, so only its planning waits.
    const pack: ContentReadPort = {
      ...content,
      listWords: () => new Promise(() => undefined),
    };
    const app = await run({
      records: guessWordBest.change(12) as Map<string, string>,
      pack,
      planned: false,
    });

    expect(app.game.state.modes).toEqual([
      {
        modeId: 'guess-word',
        entryKind: 'word',
        group: 'lead',
        canStart: false,
        planning: true,
        best: { result: 12, of: 15 },
      },
    ]);
  });

  it('shows the one of «Вгадай слово» in the progress snapshot, which tells its subscribers when it changes', async () => {
    const app = await run();
    const before = app.progress.state;
    let told = 0;
    app.progress.subscribe(() => {
      told += 1;
    });

    await playGame(app, [6, 7, 8]);

    expect(app.progress.state).toEqual({
      ...before,
      gameBests: [{ modeId: 'guess-word', best: { result: 5, of: 15 } }],
    });
    expect(told).toBe(1);
  });

  it('reads no Best result a 0.8.11 app kept, which counted Rounds passed', async () => {
    const records = new Map([
      ['schema.version', '5'],
      ['app.installed', 'true'],
      ['game.best', '9'],
    ]);
    const app = await run({ records, gameModes: [lemmaMode] });

    expect(app.game.state.bestResults).toEqual({});
    expect(app.progress.state.gameBests).toEqual([]);

    // The first finished Game sets it: 8 right answers.
    await playGame(app, [9, 10, 11]);
    expect(app.game.state.bestResults).toEqual({ 'guess-word': 8 });
  });

  it('is absent on the Game and in the progress snapshot when the Edition turns the Game off', async () => {
    const app = await run({
      records: guessWordBest.change(13) as Map<string, string>,
      game: false,
    });

    expect(app.game.state.bestResults).toEqual({});
    expect(app.progress.state.gameBests).toEqual([]);
  });

  describe('after a Progress reset', () => {
    const on = ['rarityCeiling', 'knowledge', 'xpLog', 'progressReset'] as const;
    const lemmaOffer = {
      modeId: 'test-lemma',
      entryKind: 'word',
      group: 'letters',
      canStart: true,
    };

    it('is none for every mode on offer until a Game after it, which keeps its own', async () => {
      const records = new Map<string, string>();
      const time = fakeClock('2026-10-11T09:00:00+03:00');
      const app = await run({ records, time: time.clock, on, gameModes: [lemmaMode] });
      await playGame(app, [3, 4, 5]);
      expect(app.game.state.modes[0]).toMatchObject({ best: { result: 2, of: 15 } });

      time.advance(60_000);
      await app.xpLog.reset();
      await settle();

      expect(Object.keys(app.game.state.bestResults)).toEqual([]);
      expect(app.game.state.modes).toEqual([
        { modeId: 'guess-word', entryKind: 'word', group: 'lead', canStart: true },
        lemmaOffer,
      ]);
      expect(app.game.state.modes[0]).not.toHaveProperty('best');

      time.advance(60_000);
      await playGame(app, [6, 7, 8]);

      expect(app.game.state.bestResults).toEqual({ 'guess-word': 5 });
      expect(app.game.state.modes).toEqual([
        {
          modeId: 'guess-word',
          entryKind: 'word',
          group: 'lead',
          canStart: true,
          best: { result: 5, of: 15 },
        },
        lemmaOffer,
      ]);
      const bestKeys = [...records.keys()].filter((key) =>
        key.startsWith(gameBest.record('guess-word').key),
      );
      expect(bestKeys).toEqual([guessWordBest.key, expect.stringMatching(/~./)]);
    });

    it('changes nothing on the Game for an XP change that is no reset', async () => {
      const app = await run({ on, gameModes: [lemmaMode] });
      await app.game.start('guess-word');
      let changes = 0;
      app.game.subscribe(() => {
        changes += 1;
      });

      void app.game.answer(rightAnswerTo(current(app).round));
      await settle();

      expect(current(app)).toMatchObject({ status: 'answered', answered: { kind: 'right' } });
      expect(changes).toBe(1);
    });
  });
});

// Ticket #2617: the option picked in every pick Round reaches Analytics, by its key.
describe('the pick Rounds and Analytics', () => {
  /** A port that keeps the pickAnswered events that reached it. */
  function picksPort() {
    const events: unknown[] = [];
    const port: AnalyticsPort = {
      track: (event, properties) => {
        if (event === 'pickAnswered') events.push(properties);
      },
      stop: () => undefined,
    };
    return { port, events };
  }

  const pickSwitches: readonly FeatureSwitch[] = [
    'rarityCeiling',
    'knowledge',
    'analytics',
    'analyticsPickAnswers',
  ];

  it('sends each pick Round answered with its mode, its Entry, the option keys in order, the pick and whether it was right', async () => {
    const { port, events } = picksPort();
    const app = await run({ on: pickSwitches, analytics: port });

    await app.game.start('guess-word');
    const first = current(app).round;
    const firstKeys = optionWordsOf(first).map(({ id }) => id);
    await play(app, true);
    const second = current(app).round;
    const secondKeys = optionWordsOf(second).map(({ id }) => id);
    const wrong = (rightOf(second) + 1) % 4;
    void app.game.answer({ form: 'pick', option: wrong });
    await settle();

    expect(events).toEqual([
      {
        mode: 'guess-word',
        entryId: answerOf(first).id,
        options: firstKeys,
        chosen: answerOf(first).id,
        right: true,
      },
      {
        mode: 'guess-word',
        entryId: answerOf(second).id,
        options: secondKeys,
        chosen: secondKeys[wrong],
        right: false,
      },
    ]);
  });

  it('sends the pick Round of a Game Mode registered through the Extension Point by its own keys', async () => {
    const { port, events } = picksPort();
    const app = await run({ on: pickSwitches, analytics: port, gameModes: [lemmaMode] });

    await app.game.start('test-lemma');
    const asked = current(app).round.prompt;
    void app.game.answer({ form: 'pick', option: 2 });
    await settle();

    expect(events).toEqual([
      {
        mode: 'test-lemma',
        entryId: asked,
        options: [asked, 'one', 'two', 'three'],
        chosen: 'two',
        right: false,
      },
    ]);
  });

  it('sends none with analyticsPickAnswers off, the Game events still on', async () => {
    const { port, events } = picksPort();
    const app = await run({
      on: ['rarityCeiling', 'knowledge', 'analytics', 'analyticsGames'],
      analytics: port,
    });

    await playGame(app, [2]);

    expect(events).toEqual([]);
  });

  it('sends none while the reader does not share their anonymous statistics', async () => {
    const { port, events } = picksPort();
    const records = new Map<string, string>();
    for (const [key, value] of userStateRecords.shareCounters.change(false)) {
      if (value !== undefined) records.set(key, value);
    }
    const app = await run({ records, on: pickSwitches, analytics: port });

    await playGame(app, [2]);

    expect(events).toEqual([]);
  });
});

/** A Game Mode that asks for a Word's Lemma among three made-up ones, the answer always first. */
const lemmaMode: GameMode = {
  id: 'test-lemma',
  group: 'letters',
  entryKind: 'word',
  isOn: () => true,
  buildRound: ({ answer }) => {
    if (answer.kind !== 'word') return undefined;
    const option = (text: string) => ({ text, stressedVowels: [] });
    return {
      form: 'pick',
      prompt: answer.id,
      options: [option(answer.lemma), option('one'), option('two'), option('three')],
      keys: [answer.id, 'one', 'two', 'three'],
      correct: 0,
      sheet: { answer: option(answer.lemma), example: undefined },
    };
  },
};

describe('the Game Mode Extension Point', () => {
  it('plays a full Game in a Game Mode registered through it, after the Core modes', async () => {
    const app = await run({ gameModes: [lemmaMode] });
    expect(app.game.state.modes).toEqual([
      { modeId: 'guess-word', entryKind: 'word', group: 'lead', canStart: true },
      { modeId: 'test-lemma', entryKind: 'word', group: 'letters', canStart: true },
    ]);

    await app.game.start('test-lemma');
    const prompts: string[] = [];
    while (current(app).status === 'playing') {
      prompts.push(current(app).round.prompt);
      await play(app, current(app).round.number !== 3, () => 0);
    }

    expect(current(app)).toMatchObject({
      modeId: 'test-lemma',
      roundsPassed: 15,
      lives: GAME_LIVES - 1,
      status: 'won',
    });
    expect(new Set(prompts).size).toBe(GAME_ROUNDS);
  });

  it('builds only the first Round at a start, and each next one as the Game reaches it', async () => {
    let built = 0;
    const app = await run({
      gameModes: [
        {
          ...lemmaMode,
          buildRound: (input) => {
            built += 1;
            return lemmaMode.buildRound(input);
          },
        },
      ],
    });
    const before = built;

    await app.game.start('test-lemma');
    expect(built - before).toBe(1);

    await play(app, true, () => 0);
    expect(built - before).toBe(2);
    expect(current(app).round.number).toBe(2);
  });

  it('leaves out a Game Mode the Edition turns off', async () => {
    const app = await run({ gameModes: [{ ...lemmaMode, isOn: () => false }] });

    expect(app.game.state.modes).toEqual([
      { modeId: 'guess-word', entryKind: 'word', group: 'lead', canStart: true },
    ]);
  });

  it("says a Game Mode that can't make its Rounds can't start, before a start and after it", async () => {
    const app = await run({ gameModes: [{ ...lemmaMode, buildRound: () => undefined }] });
    const offers = [
      { modeId: 'guess-word', entryKind: 'word', group: 'lead', canStart: true },
      {
        modeId: 'test-lemma',
        entryKind: 'word',
        group: 'letters',
        canStart: false,
        refusal: 'too-few-entries',
      },
    ];
    expect(app.game.state.modes).toEqual(offers);

    await app.game.start('test-lemma');

    expect(app.game.state.current).toBeUndefined();
    expect(app.game.state.modes).toEqual(offers);
  });

  it('carries the Entry kind of a registered mode in its offer, with the refusal of that kind', async () => {
    const app = await run({
      gameModes: [{ ...lemmaMode, id: 'test-correction', entryKind: 'correction' }],
    });

    expect(app.game.state.modes).toEqual([
      { modeId: 'guess-word', entryKind: 'word', group: 'lead', canStart: true },
      {
        modeId: 'test-correction',
        entryKind: 'correction',
        group: 'letters',
        canStart: false,
        refusal: 'corrections-out-of-mix',
      },
    ]);
  });

  it("names the reader's Mix as the reason a mode can't start, and the mode to suggest instead", async () => {
    const app = await run({
      gameModes: [{ ...lemmaMode, id: 'test-correction', entryKind: 'correction' }],
    });
    const [guessWord, correction] = app.game.state.modes;
    if (guessWord === undefined || correction === undefined) throw new Error('two modes on offer');

    expect(insteadOf(correction, app.game.state.modes)).toEqual({
      mixRefusal: 'corrections-out-of-mix',
      suggested: { modeId: 'guess-word', first: false },
    });

    await app.hide({ kind: 'category', categoryId: 'nature' });
    const [stuck] = app.game.state.modes;
    if (stuck === undefined) throw new Error('a mode on offer');

    // Too few Entries is no choice of the reader's; with no mode to start, another on offer is named.
    expect(insteadOf(stuck, app.game.state.modes)).toEqual({
      mixRefusal: undefined,
      suggested: { modeId: 'test-correction', first: false },
    });
  });

  it('suggests «Наголос» first, then «Пари», then the first mode that can start', () => {
    const offer = (modeId: string, canStart = true): GameModeOffer =>
      canStart
        ? { modeId, entryKind: 'word', group: 'letters', canStart }
        : { modeId, entryKind: 'word', group: 'letters', canStart, refusal: 'too-few-entries' };
    const suggested = (offers: readonly GameModeOffer[], at: number) => {
      const stuck = offers[at];
      if (stuck === undefined) throw new Error('no such offer');
      return insteadOf(stuck, offers).suggested;
    };

    expect(suggested([offer('guess-word'), offer('stress'), offer('pairs', false)], 2)).toEqual({
      modeId: 'stress',
      first: true,
    });
    expect(suggested([offer('anagram'), offer('stress', false), offer('pairs')], 1)).toEqual({
      modeId: 'pairs',
      first: false,
    });
    expect(
      suggested(
        [offer('stress', false), offer('pairs', false), offer('anagram'), offer('timed')],
        1,
      ),
    ).toEqual({ modeId: 'anagram', first: false });
    // No mode can start: «Пари» while on offer.
    expect(suggested([offer('anagram', false), offer('pairs', false)], 0)).toEqual({
      modeId: 'pairs',
      first: false,
    });
  });

  it('suggests a mode on offer in an Edition with other modes', () => {
    const offer = (modeId: string, canStart: boolean): GameModeOffer =>
      canStart
        ? { modeId, entryKind: 'word', group: 'letters', canStart }
        : { modeId, entryKind: 'word', group: 'letters', canStart, refusal: 'too-few-entries' };
    const [riddle, rhyme, tale] = [
      offer('riddle', false),
      offer('rhyme', false),
      offer('tale', true),
    ];

    expect(insteadOf(riddle, [riddle, rhyme, tale]).suggested).toEqual({
      modeId: 'tale',
      first: false,
    });
    expect(insteadOf(riddle, [riddle, rhyme]).suggested).toEqual({ modeId: 'rhyme', first: false });
    expect(insteadOf(riddle, [riddle]).suggested).toEqual({ modeId: 'riddle', first: false });
  });

  it("says a registered mode can't start with fewer than 15 eligible Entries of its kind", async () => {
    const app = await run({ gameModes: [lemmaMode] });
    await app.hide({ kind: 'category', categoryId: 'nature' });

    expect(app.game.state.modes).toEqual([
      {
        modeId: 'guess-word',
        entryKind: 'word',
        group: 'lead',
        canStart: false,
        refusal: 'too-few-entries',
      },
      {
        modeId: 'test-lemma',
        entryKind: 'word',
        group: 'letters',
        canStart: false,
        refusal: 'too-few-entries',
      },
    ]);
  });

  it('refuses two Game Modes with one id', async () => {
    await expect(run({ gameModes: [{ ...lemmaMode, id: 'guess-word' }] })).rejects.toThrow(
      'guess-word',
    );
  });
});

describe('the Lives and the Round limit a Game Mode sets', () => {
  const right = (app: Composition) => play(app, true, () => 0);

  it('ends a Game with no Round limit only when its Lives run out or its mode has no Round left', async () => {
    const app = await run({ gameModes: [{ ...lemmaMode, lives: 3, roundLimit: 'none' }] });
    await app.game.start('test-lemma');
    for (let round = 0; round < 2 * GAME_ROUNDS; round += 1) await right(app);
    expect(current(app)).toMatchObject({ roundsPassed: 2 * GAME_ROUNDS, status: 'playing' });

    // Every Word hidden: the mode plans no Round after those planned already.
    await app.hide({ kind: 'category', categoryId: 'nature' });
    await app.hide({ kind: 'category', categoryId: 'speech' });
    await app.hide({ kind: 'category', categoryId: 'crafts' });
    while (current(app).status === 'playing') await right(app);
    expect(current(app)).toMatchObject({ lives: 3, status: 'won' });
  });

  it('wins a Game after the Rounds of the limit the mode sets, and needs that many eligible Entries', async () => {
    const app = await run({ gameModes: [{ ...lemmaMode, roundLimit: 10 }] });
    await app.hide({ kind: 'category', categoryId: 'nature' });
    await app.hide({ kind: 'entry', entryId: 'w_cnoun01' });
    // 12 eligible Words: too few for «Вгадай слово», enough for a mode of 10 Rounds.
    expect(app.game.state.modes).toEqual([
      {
        modeId: 'guess-word',
        entryKind: 'word',
        group: 'lead',
        canStart: false,
        refusal: 'too-few-entries',
      },
      { modeId: 'test-lemma', entryKind: 'word', group: 'letters', canStart: true },
    ]);

    await app.game.start('test-lemma');
    const prompts: string[] = [];
    while (current(app).status === 'playing') {
      prompts.push(current(app).round.prompt);
      await right(app);
    }

    expect(current(app)).toMatchObject({
      roundsPassed: 10,
      lives: GAME_LIVES,
      status: 'won',
    });
    expect(new Set(prompts).size).toBe(10);
  });

  it('plays «Вгадай слово» as before: 15 Rounds with 3 Lives', async () => {
    const app = await run();
    const rounds = await playGame(app, [6, 8, 10]);

    expect(rounds).toHaveLength(10);
    expect(current(app)).toMatchObject({ roundsPassed: 9, lives: 0, status: 'lost' });
  });
});

describe('whether a Game Mode can start', () => {
  /**
   * A Game Mode that can make a fair Round only of a noun, so it may have 15
   * eligible Words and still too few Rounds.
   */
  const nounMode: GameMode = {
    ...lemmaMode,
    id: 'test-noun',
    buildRound: (input) =>
      input.answer.kind === 'word' && input.answer.partOfSpeech === 'noun'
        ? lemmaMode.buildRound(input)
        : undefined,
  };

  /** The mode's offer, and whether a start in it begins a Game; the Game is left after. */
  async function offerAndStart(app: Composition) {
    const offer = app.game.state.modes.find(({ modeId }) => modeId === 'test-noun');
    await app.game.start('test-noun');
    const started = app.game.state.current !== undefined;
    app.game.leave();
    return { offer, started };
  }

  it('says the offers are still planned just after the Game opens, and a start waits for them', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    // The Game alone reads the Words in full, so only its planning waits.
    const pack: ContentReadPort = {
      ...content,
      async listWords() {
        await gate;
        return content.listWords();
      },
    };
    const app = await run({
      pack,
      planned: false,
      gameModes: [{ ...lemmaMode, buildRound: () => undefined }],
    });

    expect(app.game.state.modes).toEqual([
      { modeId: 'guess-word', entryKind: 'word', group: 'lead', canStart: false, planning: true },
      {
        modeId: 'test-lemma',
        entryKind: 'word',
        group: 'letters',
        canStart: false,
        planning: true,
      },
    ]);
    const start = app.game.start('guess-word');
    release();
    await start;

    expect(app.game.state.modes).toEqual([
      { modeId: 'guess-word', entryKind: 'word', group: 'lead', canStart: true },
      {
        modeId: 'test-lemma',
        entryKind: 'word',
        group: 'letters',
        canStart: false,
        refusal: 'too-few-entries',
      },
    ]);
    expect(current(app)).toMatchObject({ modeId: 'guess-word', status: 'playing' });
  });

  it("refuses a mode on its offer, before any start, when it can't make 15 fair Rounds", async () => {
    const app = await run({ gameModes: [nounMode] });
    // Nature alone: 17 eligible Words, of them 14 nouns.
    await app.hide({ kind: 'category', categoryId: 'speech' });
    await app.hide({ kind: 'category', categoryId: 'crafts' });

    expect(await offerAndStart(app)).toEqual({
      offer: {
        modeId: 'test-noun',
        entryKind: 'word',
        group: 'letters',
        canStart: false,
        refusal: 'too-few-entries',
      },
      started: false,
    });
  });

  it('offers what a start then does, after a hide, a restore and a Mix change', async () => {
    const app = await run({ gameModes: [nounMode] });
    const canStart = { modeId: 'test-noun', entryKind: 'word', group: 'letters', canStart: true };
    const refused = { ...canStart, canStart: false, refusal: 'too-few-entries' };
    // Without Speech, the Mix holds 17 nouns among 20 Words.
    await app.mix.takeOut('speech');
    expect(await offerAndStart(app)).toEqual({ offer: canStart, started: true });

    // 14 nouns among 17 Words.
    for (const entryId of ['w_nnoun01', 'w_nnoun02', 'w_nnoun03']) {
      await app.hide({ kind: 'entry', entryId });
    }
    expect(await offerAndStart(app)).toEqual({ offer: refused, started: false });
    // A refused start changes nothing a later change reads differently.
    await app.hide({ kind: 'entry', entryId: 'w_nadj01' });
    expect(await offerAndStart(app)).toEqual({ offer: refused, started: false });

    // 15 nouns among 16 Words.
    await app.unhide({ kind: 'entry', entryId: 'w_nnoun01' });
    expect(await offerAndStart(app)).toEqual({ offer: canStart, started: true });

    await app.mix.takeOut('crafts');
    expect(await offerAndStart(app)).toEqual({ offer: refused, started: false });

    await app.mix.putBack('speech');
    expect(await offerAndStart(app)).toEqual({ offer: canStart, started: true });
  });

  /** The pack, keeping the name of each read in `reads`. */
  function countingPack(reads: string[]): ContentReadPort {
    return Object.fromEntries(
      Object.entries(content).map(([name, read]) => [
        name,
        (...args: never[]) => {
          reads.push(name);
          return (read as (...args: never[]) => unknown)(...args);
        },
      ]),
    ) as unknown as ContentReadPort;
  }

  it('reads nothing of the pack again for a start, whether it starts or not', async () => {
    const reads: string[] = [];
    const app = await run({
      pack: countingPack(reads),
      gameModes: [{ ...lemmaMode, buildRound: () => undefined }],
    });

    reads.length = 0;
    await app.game.start('guess-word');
    const started = [...reads];
    reads.length = 0;
    await app.game.start('test-lemma');

    // The live ids, a query per Category in the Mix, and the Words were read once already, by the offers.
    expect(started).toEqual([]);
    expect(reads).toEqual([]);
  });

  it('reads the Words of the pack once a session, however often the offers are planned', async () => {
    const reads: string[] = [];
    const app = await run({ pack: countingPack(reads), gameModes: [lemmaMode] });

    await app.hide({ kind: 'entry', entryId: 'w_nnoun01' });
    await app.unhide({ kind: 'entry', entryId: 'w_nnoun01' });
    await app.mix.takeOut('speech');
    await app.game.start('guess-word');

    expect(reads.filter((name) => name === 'listWords')).toEqual(['listWords']);
  });
});

describe('a failed planning of the offers', () => {
  /**
   * A schedule the test turns by hand: it keeps what is scheduled, each with
   * its delay, and runs it only when the test says so.
   */
  function handSchedule() {
    const delays: number[] = [];
    const waiting: (() => void)[] = [];
    let scheduled: (run: () => void) => void = (run) => waiting.push(run);
    const schedule: Schedule = (run, delay) => {
      delays.push(delay);
      scheduled(run);
      return () => undefined;
    };
    return {
      schedule,
      delays,
      /** Waits until something is scheduled, then runs it. */
      async runNext(): Promise<void> {
        const run =
          waiting.shift() ??
          (await new Promise<() => void>((resolve) => {
            scheduled = (next) => {
              scheduled = (later) => waiting.push(later);
              resolve(next);
            };
          }));
        run();
      },
    };
  }

  /** The pack, whose Words fail to read as long as `failing` says so. */
  function failingPack(failing: () => boolean): ContentReadPort {
    return {
      ...content,
      listWords: () =>
        failing() ? Promise.reject(new Error('The pack failed to read')) : content.listWords(),
    };
  }

  const planning = [
    { modeId: 'guess-word', entryKind: 'word', group: 'lead', canStart: false, planning: true },
  ];
  const ready = [{ modeId: 'guess-word', entryKind: 'word', group: 'lead', canStart: true }];

  it('plans the offers again a second after a failed read, without a hide, a restore or a Mix change', async () => {
    let reads = 0;
    const later = handSchedule();
    const app = await run({
      pack: failingPack(() => (reads += 1) === 1),
      planned: false,
      schedule: later.schedule,
    });

    await later.runNext();
    await offersPlanned(app);

    expect(later.delays).toEqual([1_000]);
    expect(app.game.state.modes).toEqual(ready);
  });

  it('tries three times more, 1, 2 and 4 seconds apart, then says the offers are still planned', async () => {
    const later = handSchedule();
    const app = await run({
      pack: failingPack(() => true),
      planned: false,
      schedule: later.schedule,
    });

    await later.runNext();
    await later.runNext();
    await later.runNext();
    // «Далі» does nothing without a Game, but waits its turn behind the last try.
    await app.game.next();

    expect(later.delays).toEqual([1_000, 2_000, 4_000]);
    expect(app.game.state.modes).toEqual(planning);
  });

  it('plans the offers again when the app returns to the foreground after every try failed', async () => {
    let failing = true;
    const later = handSchedule();
    const app = await run({
      pack: failingPack(() => failing),
      planned: false,
      schedule: later.schedule,
    });
    await later.runNext();
    await later.runNext();
    await later.runNext();
    await app.game.next();

    failing = false;
    await app.resume();
    await offersPlanned(app);

    expect(app.game.state.modes).toEqual(ready);
    expect(later.delays).toEqual([1_000, 2_000, 4_000]);
  });

  it('plans the offers again on a return to the foreground even without a schedule to try again by', async () => {
    let failing = true;
    const app = await run({ pack: failingPack(() => failing), planned: false });
    await app.game.next();
    expect(app.game.state.modes).toEqual(planning);

    failing = false;
    await app.resume();
    await offersPlanned(app);

    expect(app.game.state.modes).toEqual(ready);
  });

  it('lets a start during a try wait its turn behind it', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let failed = false;
    let starting = false;
    /** For each read of the clock by the start, whether the offers were planned by then. */
    const plannedAtRead: boolean[] = [];
    const later = handSchedule();
    const app = await run({
      time: {
        ...clock,
        now() {
          if (starting)
            plannedAtRead.push(
              app.game.state.modes.every((offer) => 'canStart' in offer && !('planning' in offer)),
            );
          return clock.now();
        },
      },
      pack: {
        ...content,
        async listWords() {
          if (!failed) {
            failed = true;
            throw new Error('The pack failed to read');
          }
          await gate;
          return content.listWords();
        },
      },
      planned: false,
      schedule: later.schedule,
    });

    await later.runNext();
    starting = true;
    const start = app.game.start('guess-word');
    expect(app.game.state.modes).toEqual(planning);
    release();
    await start;

    // The start read the clock only once the offers were planned.
    expect(new Set(plannedAtRead)).toEqual(new Set([true]));
    expect(app.game.state.modes).toEqual(ready);
    expect(current(app)).toMatchObject({ modeId: 'guess-word', status: 'playing' });
  });

  it('starts no second planning on a return to the foreground while a try waits to run again', async () => {
    const later = handSchedule();
    const app = await run({
      pack: failingPack(() => true),
      planned: false,
      schedule: later.schedule,
    });
    await app.game.next();
    expect(later.delays).toEqual([1_000]);

    await app.resume();
    await app.game.next();

    expect(later.delays).toEqual([1_000]);
  });

  it('tries nothing again when the first planning succeeds, nor on a return to the foreground', async () => {
    const reads: string[] = [];
    const later = handSchedule();
    const app = await run({
      pack: { ...content, listWords: () => (reads.push('listWords'), content.listWords()) },
      schedule: later.schedule,
    });
    const offers = app.game.state.modes;

    await app.resume();
    await app.game.next();

    expect(later.delays).toEqual([]);
    expect(reads).toEqual(['listWords']);
    expect(app.game.state.modes).toBe(offers);
  });
});

// Spec #772: weak Rounds in every Game Mode; a mode with no Round limit repeats its Entries reshuffled.
describe('weak Rounds and reshuffled repeats in every Game Mode', () => {
  const unknown = numbered('w_nnoun', 8);
  const endlessMode: GameMode = { ...lemmaMode, id: 'test-endless', lives: 3, roundLimit: 'none' };

  /**
   * «Пари» in short: the Word and the Entries the Game would ask next, up to
   * 4 pairs and no more than the Rounds left, the Definitions shown reversed.
   */
  const pairsMode: GameMode = {
    id: 'test-pairs',
    group: 'letters',
    entryKind: 'word',
    isOn: () => true,
    buildRound: ({ answer, next, upTo }) => {
      const pairs = [answer, ...next].slice(0, Math.min(4, upTo)).map((entry) => {
        const text = entry.kind === 'word' ? entry.lemma : entry.id;
        return {
          entry,
          word: { text, stressedVowels: [] },
          definition: `The meaning of ${text}.`,
          sheet: { answer: { text, stressedVowels: [] }, example: undefined },
        };
      });
      const places = pairs.map((_, place) => place);
      return {
        form: 'pairs',
        prompt: '',
        pairs,
        wordOrder: places,
        definitionOrder: places.toReversed(),
      };
    },
  };

  /** Starts a Game in the mode with the 8 Words marked «Не знаю». */
  async function startWeak(mode: GameMode, records = new Map<string, string>()) {
    const app = await run({ records, gameModes: [mode] });
    for (const id of unknown) await app.knowledge.tap(id, 'unknown');
    await app.game.start(mode.id);
    return app;
  }

  /** Plays right answers in a mode whose right option comes first, up to `rounds` of them or the Game's end. */
  async function playRight(app: Composition, rounds = Infinity): Promise<string[]> {
    const ids: string[] = [];
    while (current(app).status === 'playing' && ids.length < rounds) {
      ids.push(current(app).round.prompt);
      await play(app, true, () => 0);
    }
    return ids;
  }

  it('asks 5 of 8 Words marked «Не знаю» in a 15-Round mode', async () => {
    const ids = await playRight(await startWeak(lemmaMode));

    expect(ids).toHaveLength(GAME_ROUNDS);
    expect(new Set(ids).size).toBe(GAME_ROUNDS);
    expect(ids.filter((id) => unknown.includes(id))).toHaveLength(5);
  });

  it('moves a weak Round the mode cannot build at its place to the next place, dropping none', async () => {
    /** A mode with a stage: it asks about a Word marked «Не знаю» from Round 11 only. */
    const stagedMode: GameMode = {
      ...lemmaMode,
      id: 'test-staged',
      buildRound: (input) =>
        unknown.includes(input.answer.id) && input.round < 11
          ? undefined
          : lemmaMode.buildRound(input),
    };
    for (const seed of [1, 2, 3, 4]) {
      const app = await run({ seed, gameModes: [stagedMode] });
      for (const id of unknown) await app.knowledge.tap(id, 'unknown');
      await app.game.start(stagedMode.id);

      const ids = await playRight(app);

      expect(ids).toHaveLength(GAME_ROUNDS);
      expect(ids.slice(0, 10).some((id) => unknown.includes(id))).toBe(false);
      expect(ids.slice(10).every((id) => unknown.includes(id))).toBe(true);
    }
  });

  it('asks 5 of 8 Words marked «Не знаю» in the first 15 Rounds of a mode with no Round limit', async () => {
    const ids = await playRight(await startWeak(endlessMode), 30);

    expect(ids.slice(0, GAME_ROUNDS).filter((id) => unknown.includes(id))).toHaveLength(5);
    expect(ids.slice(0, 5).every((id) => unknown.includes(id))).toBe(false);
  });

  it('counts pairs in a pairs mode: 15 pairs in grids of 4, 4, 4 and 3, 5 of them about Words marked «Не знаю»', async () => {
    const app = await startWeak({ ...pairsMode, roundLimit: GAME_ROUNDS });
    const grids: number[] = [];
    while (current(app).status === 'playing') {
      const { round } = current(app);
      if (round.form !== 'pairs') throw new Error('Not a pairs grid');
      if (round.words.every(({ state }) => state === 'open')) grids.push(round.words.length);
      const word = round.words.findIndex(({ state }) => state === 'open');
      await app.game.answer({ form: 'pairs', word, definition: round.words.length - 1 - word });
      await app.game.next();
    }
    const ids = current(app).played.map(({ entry }) => askedId(entry));

    expect(current(app)).toMatchObject({ roundsPassed: GAME_ROUNDS, status: 'won' });
    expect(grids).toEqual([4, 4, 4, 3]);
    expect(new Set(ids).size).toBe(GAME_ROUNDS);
    expect(ids.filter((id) => unknown.includes(id))).toHaveLength(5);
  });

  it('keeps a Game with no Round limit going over 15 eligible Entries, asking them again reshuffled', async () => {
    const app = await run({ gameModes: [endlessMode] });
    await app.hide({ kind: 'category', categoryId: 'speech' });
    await app.hide({ kind: 'category', categoryId: 'crafts' });
    await app.hide({ kind: 'entry', entryId: 'w_nadj01' });
    await app.hide({ kind: 'entry', entryId: 'w_nadj02' });
    await app.game.start(endlessMode.id);

    const ids = await playRight(app, 3 * GAME_ROUNDS);

    expect(current(app)).toMatchObject({ roundsPassed: 3 * GAME_ROUNDS, status: 'playing' });
    const cycles = [0, 1, 2].map((cycle) =>
      ids.slice(cycle * GAME_ROUNDS, (cycle + 1) * GAME_ROUNDS),
    );
    for (const cycle of cycles) expect(cycle.toSorted()).toEqual(cycles[0]?.toSorted());
    expect(new Set(cycles[0]).size).toBe(GAME_ROUNDS);
    expect(cycles[1]).not.toEqual(cycles[0]);
  });

  it('still refuses to start a mode with no Round limit over fewer than 15 eligible Entries', async () => {
    const app = await run({ gameModes: [endlessMode] });
    // 13 eligible Words: too few for 15 different Rounds, though a Game would repeat them later.
    await app.hide({ kind: 'category', categoryId: 'nature' });

    expect(app.game.state.modes.find(({ modeId }) => modeId === endlessMode.id)).toEqual({
      modeId: endlessMode.id,
      entryKind: 'word',
      group: 'letters',
      canStart: false,
      refusal: 'too-few-entries',
    });
  });
});

describe('«Вгадай слово» harder as it goes (L10)', () => {
  const trees = ['alder', 'birch', 'cedar', 'daisy', 'elder', 'fennel', 'gorse', 'hazel'];
  const herbs = ['iris', 'juniper', 'kale', 'larch', 'maple', 'nettle', 'olive', 'poplar'];
  const capitalised = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
  /** A noun whose only Example is the sentence, «{Lemma}» standing for its Lemma with its Stress and a capital letter. */
  const nounIn = (lemma: string, ...sentences: string[]) =>
    word(`w_${lemma}`, 'nature', {
      lemma,
      stress: [1],
      examples: sentences.map((sentence) => ({
        text: sentence.replace('{Lemma}', renderStress({ lemma: capitalised(lemma), stress: [1] })),
      })),
    });
  /** A noun whose Example has its Lemma; each Example tells its Word apart by the number of trees. */
  const inUse = (lemma: string, trees: number) =>
    nounIn(lemma, `{Lemma} grew by ${String(trees)} trees.`);

  const definitionOf = (entry: PlayedRound['entry']) =>
    'primaryDefinition' in entry ? entry.primaryDefinition : undefined;

  /** Plays «Вгадай слово» to its end over the pack, right in every Round. */
  async function playRight(entries: readonly (Word | Idiom)[]) {
    const app = await run({
      pack: createMemoryContentPort({
        categories,
        words: entries.filter((entry): entry is Word => entry.kind === 'word'),
        idioms: entries.filter((entry): entry is Idiom => entry.kind === 'idiom'),
      }),
      on: ['knowledge', 'idioms'],
    });
    /** The Entry the Round asks about: by its Definition, or by the Example its gap stands in. */
    const askedIn = ({ prompt, highlight }: Round) =>
      entries.find((entry) => {
        if (highlight === undefined) return entry.primaryDefinition === prompt;
        const [before, after] = [prompt.slice(0, highlight.start), prompt.slice(highlight.end)];
        return (
          entry.kind === 'word' &&
          entry.examples.some(
            ({ text }) =>
              text.startsWith(before) &&
              text.endsWith(after) &&
              withoutStress(text.slice(before.length, text.length - after.length)).toLowerCase() ===
                entry.lemma,
          )
        );
      });
    await app.game.start('guess-word');
    while (current(app).status === 'playing') {
      const { round } = current(app);
      const asked = askedIn(round);
      if (round.form === 'typed') {
        if (asked?.kind !== 'word') throw new Error(`No Word answers «${round.prompt}»`);
        void app.game.answer({ form: 'typed', text: asked.lemma });
        await app.game.next();
        continue;
      }
      await play(app, true, (round) => {
        const asked = askedIn(round);
        // An idiom's option opens with a capital.
        const text =
          asked?.kind === 'word'
            ? renderStress(asked)
            : asked && asked.expression.charAt(0).toUpperCase() + asked.expression.slice(1);
        const right = optionsOf(round).findIndex((option) => option.text === text);
        if (right < 0) throw new Error(`No option answers «${round.prompt}»`);
        return right;
      });
    }
    expect(current(app).status).toBe('won');
    return current(app).played;
  }

  /** Starts «Вгадай слово» over the Words, none in an Example with a gap, and answers Rounds 1–10 right. */
  async function atRound11() {
    const entries = [...trees, ...herbs].map((lemma) =>
      nounIn(lemma, 'Nothing like it grew here.'),
    );
    const app = await run({ pack: createMemoryContentPort({ categories, words: entries }) });
    /** The Word whose Definition the Round asks. */
    const askedIn = ({ prompt }: Round) => {
      const asked = entries.find((entry) => entry.primaryDefinition === prompt);
      if (asked === undefined) throw new Error(`No Word answers «${prompt}»`);
      return asked;
    };
    await app.game.start('guess-word');
    while (current(app).round.number < 11) {
      const { round } = current(app);
      const text = renderStress(askedIn(round));
      void app.game.answer({
        form: 'pick',
        option: optionsOf(round).findIndex((option) => option.text === text),
      });
      await app.game.next();
    }
    return { app, askedIn };
  }

  it('asks Rounds 1–5 a Definition and Rounds 6–10 an Example with the Lemma, in any case and with its Stress, left as a gap', async () => {
    const played = await playRight([...trees, ...herbs].map(inUse));

    for (const round of played.slice(0, 5)) {
      expect(round.prompt).toBe(definitionOf(round.entry));
      expect(round.highlight).toBeUndefined();
      expect(round.gap).toBeUndefined();
    }
    for (const round of played.slice(5, 10)) {
      const { entry, prompt, highlight, gap } = round;
      if (entry.kind !== 'word' || highlight === undefined) throw new Error('No gap Round');
      expect(gap).toEqual(highlight);
      expect(prompt.slice(highlight.start, highlight.end)).toBe('…');
      const filled = `${prompt.slice(0, highlight.start)}${renderStress({ ...entry, lemma: capitalised(entry.lemma) })}${prompt.slice(highlight.end)}`;
      expect(filled).toBe(entry.examples[0]?.text);
      expect(prompt.toLowerCase()).not.toContain(entry.lemma);
      expect(pickPlayed(round).options).toHaveLength(4);
    }
  });

  it('asks a Definition in Rounds 6–10 when no Example has the Lemma as written', async () => {
    const played = await playRight([
      ...trees.map((lemma) => nounIn(lemma, 'Many {Lemma}s grew by the river.')),
      ...herbs.map((lemma) => nounIn(lemma, 'Nothing like it grew by the river.')),
      word('w_quince', 'nature', { lemma: 'quince', examples: [] }),
    ]);

    for (const round of played.slice(0, 10)) {
      expect(round.prompt).toBe(definitionOf(round.entry));
      expect(round.highlight).toBeUndefined();
    }
  });

  it('leaves a gap in the Example that has the Lemma, whichever of them it is', async () => {
    const played = await playRight(
      [...trees, ...herbs].map((lemma, times) =>
        nounIn(lemma, 'Nothing like it grew here.', `There {Lemma} grew ${String(times)} times.`),
      ),
    );

    for (const { prompt, highlight } of played.slice(5, 10)) {
      expect(highlight).toBeDefined();
      expect(prompt.startsWith('There ')).toBe(true);
      expect(prompt).toMatch(/ grew \d+ times\.$/);
    }
  });

  it('skips an Example that has the Lemma twice, where one gap would leave the answer shown', async () => {
    const played = await playRight(
      [...trees, ...herbs].map((lemma, times) =>
        nounIn(
          lemma,
          `{Lemma} grew here, and the ${lemma} grew there.`,
          `There {Lemma} grew ${String(times)} times.`,
        ),
      ),
    );

    for (const { prompt, highlight } of played.slice(5, 10)) {
      expect(highlight).toBeDefined();
      expect(prompt.startsWith('There ')).toBe(true);
    }
  });

  it('asks a Definition in Rounds 6–10 when every Example with the Lemma has it twice', async () => {
    const played = await playRight(
      [...trees, ...herbs].map((lemma) =>
        nounIn(lemma, `{Lemma} grew here, and the ${lemma} grew there.`),
      ),
    );

    for (const round of played.slice(5, 10)) {
      expect(round.prompt).toBe(definitionOf(round.entry));
      expect(round.highlight).toBeUndefined();
    }
  });

  it('asks Rounds 11–15 a Definition and takes the Word typed, its case and Stress set aside', async () => {
    const { app, askedIn } = await atRound11();

    for (let number = 11; number <= 15; number += 1) {
      const { round } = current(app);
      const asked = askedIn(round);
      expect(round).toMatchObject({ number, form: 'typed', blanks: undefined });
      expect(round.highlight).toBeUndefined();
      await app.game.answer({ form: 'typed', text: renderStress(asked).toUpperCase() });
      expect(current(app)).toMatchObject({ status: 'answered', lives: GAME_LIVES });
      expect(current(app).round.answer).toMatchObject({
        form: 'typed',
        right: true,
        expected: asked.lemma,
        sheet: { answer: { text: renderStress(asked) } },
      });
      await app.game.next();
    }
    expect(current(app)).toMatchObject({ status: 'won', roundsPassed: 15 });
  });

  it('takes a Life for a wrong typed Word and shows the Word on the sheet', async () => {
    const { app, askedIn } = await atRound11();
    const asked = askedIn(current(app).round);

    await app.game.answer({ form: 'typed', text: asked.lemma.slice(1) });

    expect(current(app)).toMatchObject({ status: 'answered', lives: GAME_LIVES - 1 });
    expect(current(app).round.answer).toMatchObject({
      form: 'typed',
      typed: asked.lemma.slice(1),
      right: false,
      sheet: { answer: { text: renderStress(asked) } },
    });
  });

  it('asks a pick in Rounds 11–15 for a Word whose Definition another eligible Word shares', async () => {
    // Every Definition is two Words', so no typed Round would have one right answer.
    const entries = [...trees, ...herbs].map((lemma, place) =>
      word(`w_${lemma}`, 'nature', {
        lemma,
        primaryDefinition: `The sense of pair ${String(place % 8)}.`,
        examples: [],
      }),
    );
    const app = await run({ pack: createMemoryContentPort({ categories, words: entries }) });
    await app.game.start('guess-word');
    while (current(app).status === 'playing') {
      const { round } = current(app);
      const right = optionsOf(round).findIndex(({ text }) =>
        entries.some(
          (entry) => renderStress(entry) === text && entry.primaryDefinition === round.prompt,
        ),
      );
      void app.game.answer({ form: 'pick', option: right });
      await app.game.next();
    }

    expect(current(app)).toMatchObject({ status: 'won', roundsPassed: 15 });
    expect(current(app).played.map(({ form }) => form)).toEqual(Array(15).fill('pick'));
  });

  it("asks an idiom's Definition in every Round, even with an Example that has its expression", async () => {
    const idioms = numbered('i_idiom', 16).map((id) =>
      idiom(id, {
        primaryDefinition: `The sense of ${id}.`,
        examples: [{ text: `They went to ${id.slice(2)} at once.` }],
      }),
    );
    const played = await playRight([...trees.map(inUse), ...idioms]);

    const idiomRounds = played.filter(({ entry }) => entry.kind === 'idiom');
    expect(idiomRounds.some(({ number }) => number >= 6 && number <= 10)).toBe(true);
    expect(idiomRounds.some(({ number }) => number >= 11)).toBe(true);
    for (const round of idiomRounds) {
      expect(round.prompt).toBe(definitionOf(round.entry));
      expect(round.highlight).toBeUndefined();
      expect(pickPlayed(round).options).toHaveLength(4);
    }
  });
});

// Spec #1641, ticket #1644: a played Game leaves in the XP log what
// a flawless Game and a run of right answers read.
describe('the Game and the Badges', () => {
  const flawless: Badge = {
    id: 'flawless',
    name: 'Flawless',
    symbol: '1',
    family: 'f',
    conditionText: 'A condition',
    condition: { kind: 'flawlessGame', modes: ['guess-word'] },
  };
  const run14: Badge = {
    id: 'run-14',
    name: 'Fourteen in a row',
    symbol: '1',
    family: 'f',
    conditionText: 'A condition',
    condition: { kind: 'rightRun', modes: ['guess-word'], count: 14 },
  };
  /** A clock a second on at each reading, so the answers come in order. */
  const ticking = (): Clock => {
    let time = clock.now().getTime();
    return { now: () => new Date((time += 1000)), timeZone: () => clock.timeZone() };
  };
  const played = (badges: readonly Badge[]) =>
    run({ on: ['rarityCeiling', 'knowledge', 'xpLog', 'badges'], badges, time: ticking() });
  const earnedOf = (app: Composition) =>
    app.badges.state.filter((badge) => badge.earned).map(({ id }) => id);

  it('earns flawlessGame with every Round right, not with one mistake', async () => {
    const clean = await played([flawless]);
    await playGame(clean);
    expect(earnedOf(clean)).toEqual(['flawless']);

    const mistake = await played([flawless]);
    await playGame(mistake, [GAME_ROUNDS]);
    expect(earnedOf(mistake)).toEqual([]);
  });

  it('breaks a run of right answers at a wrong Round', async () => {
    const app = await played([run14]);
    await playGame(app, [2]);
    expect(earnedOf(app)).toEqual([]);
    expect(app.badges.state[0]).toMatchObject({ progress: { current: 13, target: 14 } });

    const clean = await played([run14]);
    await playGame(clean);
    expect(earnedOf(clean)).toEqual(['run-14']);
  });
});

// Spec #1674, «End of a Game»: how a Game ended, for the «Фініш» and Lives-over posters.
describe('the end of a Game', () => {
  it('is none while the Game is in play', async () => {
    const app = await run();
    await app.game.start('guess-word');

    expect(current(app).end).toBeUndefined();
  });

  it('is `finished` at the Round limit, with the Rounds played, right answers, the XP the Game earned and whether it beat a Best result', async () => {
    const app = await run({ on: ['rarityCeiling', 'knowledge', 'xpLog'] });
    const before = app.xpLog.state.total;

    await playGame(app, [3, 7]);

    expect(current(app).end).toEqual({
      kind: 'finished',
      played: 15,
      right: 13,
      xp: app.xpLog.state.total - before,
      newBest: false,
      onTarget: true,
    });
    expect(current(app).end?.xp).toBeGreaterThan(0);
  });

  it('is `lives-over` once the last Life is lost', async () => {
    const app = await run();

    await playGame(app, [4, 6, 8]);

    expect(current(app).end).toMatchObject({ kind: 'lives-over', played: 8, right: 5 });
  });

  // Owner 08.12: a mode's first Game sets its first Best result but beats none, so no «НОВИЙ РЕКОРД!».
  it('says a new Best result only when the Game beats the one before, never on the first Game of a mode', async () => {
    const app = await run();

    await playGame(app, [3, 4, 5]);
    expect(current(app).end?.newBest).toBe(false);

    await playGame(app, [3, 4, 5]);
    expect(current(app).end?.newBest).toBe(false);

    await playGame(app, [4, 5, 6]);
    expect(current(app).end?.newBest).toBe(true);
  });

  it('says a new Best result for a Game that beats a Best result of 0', async () => {
    const app = await run();

    await playGame(app, [1, 2, 3]);
    expect(current(app).end).toMatchObject({ right: 0, newBest: false });

    await playGame(app, [2, 3, 4]);
    expect(current(app).end).toMatchObject({ right: 1, newBest: true });
  });

  it('says no new Best result for a first Game with no Round passed', async () => {
    const app = await run({ gameModes: [{ ...lemmaMode, lives: 1 }] });
    await app.game.start('test-lemma');

    await app.game.answer({ form: 'pick', option: 1 });
    await app.game.next();

    expect(current(app).end).toMatchObject({
      kind: 'lives-over',
      played: 1,
      right: 0,
      newBest: false,
    });
  });
});

// Spec #1880, D11: the plain Game Review, «Огляд раундів».
describe('the Game Review', () => {
  it('has one row per Round played, in order: whether it was right and its word', async () => {
    const app = await run();

    const rounds = await playGame(app, [3, 7]);

    const rows = buildGameReview(current(app).played);
    expect(rows.map(({ number, right }) => [number, right])).toEqual(
      rounds.map(({ number }) => [number, number !== 3 && number !== 7]),
    );
    expect(rows.map(({ word }) => withoutStress(word.text))).toEqual(
      current(app).played.map(({ entry }) => (entry.kind === 'word' ? entry.lemma : '')),
    );
  });
});
