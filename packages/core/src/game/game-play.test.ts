import { describe, expect, it } from 'vitest';

import type { Word } from '@slovo/contracts';

import type { AskableEntry, AskableKind, EligibleOfKind, ShownKind } from '../entries/entries';
import type { Random } from '../ports';
import { buildEntryRow } from '../entries/entry-row';
import { createSubject } from '../subject';
import {
  correction,
  fakeClock,
  testComparison,
  testEdition,
  testSchedule,
  word,
} from '../test-support';
import { askedId } from './answer-form';
import { buildGameReview } from './game-review';
import { LIFE_LOST_DELAY } from './game-haptics';
import {
  answerBanner,
  answerOutcome,
  askedOutcome,
  gameEndOutcome,
  GAME_LIVES,
  openGame,
  type CurrentGame,
  type Game,
  type GivenAnswer,
} from './game';
import type { GameEdition, GameMode, RoundContent, RoundInput, RoundOption } from './game-mode';
import { pairsMode } from './pairs-mode';
import { GAME_ROUNDS } from './round-plan';

// The play of a Game through `openGame`: the Rounds a Game Mode
// builds, the moves through them and what each leaves to show, over stub
// Game Modes and fakes. `game.test.ts` keeps the Game in the Core
// composition: the offers, the Knowledge Marks, the Best result and the play time.

const option = (text: string): RoundOption => ({ text, stressedVowels: [] });
const sheetOf = (text: string) => ({ answer: option(text), example: undefined });

/** Forty Words, `w_word01` to `w_word40`, more than two Games ask about. */
const words = Array.from({ length: 40 }, (_, index) =>
  word(`w_word${String(index + 1).padStart(2, '0')}`),
);

/** The Word at the place among them; fails the test past the last. */
function wordAt(index: number): Word {
  const found = words[index];
  if (found === undefined) throw new Error(`No Word at ${String(index)}`);
  return found;
}

const definitionsOf = (some: readonly Word[]) =>
  some.map(({ primaryDefinition }) => primaryDefinition);

/**
 * A random source whose every shuffle keeps the order, so the Rounds ask
 * about the eligible Words in the order they come.
 */
const inOrder: Random = { next: () => 0.99 };

/** Where the right option of every pick Round built here stands. */
const RIGHT = 1;
const WRONG = 2;

/** How a stub Game Mode builds a Round about a Word. */
type Build = (answer: Word, input: RoundInput) => RoundContent | undefined;

/** A pick Round about the Word: its Definition, its Lemma among three other eligible Words at `RIGHT`. */
const pick: Build = (answer, { eligible }) => {
  const others = eligible.filter(({ id }) => id !== answer.id).slice(0, 3);
  const options = others.map(({ id }) => option(id.slice(2)));
  options.splice(RIGHT, 0, option(answer.lemma));
  const keys = others.map(({ id }) => id);
  keys.splice(RIGHT, 0, answer.id);
  return {
    form: 'pick',
    prompt: answer.primaryDefinition,
    options,
    keys,
    correct: RIGHT,
    sheet: sheetOf(answer.lemma),
  };
};

/** A stub Game Mode of Words that builds its Rounds of each Word so. */
const mode = (build: Build, rest: Partial<GameMode> = {}): GameMode => ({
  id: 'test',
  entryKind: 'word',
  group: 'letters',
  isOn: () => true,
  buildRound: (input) => (input.answer.kind === 'word' ? build(input.answer, input) : undefined),
  ...rest,
});

const never = { subscribe: () => () => undefined };

/**
 * The Game opened over the mode and the eligible Words, with `eligibleNow`
 * to change them as a hide, a restore or a Mix change does.
 */
async function open(
  gameMode: GameMode,
  eligibleAtStart: readonly AskableEntry[] = words,
  {
    roundXp = 0,
    edition = testEdition(),
    write = () => Promise.resolve(),
    scheduled = true,
    others = [],
    met = [],
    weak = [],
    random = inOrder,
    level,
  }: OpenOptions = {},
) {
  let eligible: EligibleOfKind<AskableEntry> = { entries: eligibleAtStart };
  const eligibility = createSubject<undefined>();
  const time = fakeClock();
  const later = testSchedule(time);
  const awarded: string[] = [];
  function eligibleOfKind<Also extends AskableKind = never>(
    kind: ShownKind,
    alsoOf: readonly Also[] = [],
  ): Promise<EligibleOfKind<Extract<AskableEntry, { kind: ShownKind | Also }>>> {
    if ('refusal' in eligible) return Promise.resolve(eligible);
    return Promise.resolve({
      entries: eligible.entries.filter(
        (entry): entry is Extract<AskableEntry, { kind: ShownKind | Also }> =>
          entry.kind === kind || alsoOf.some((also) => also === entry.kind),
      ),
    });
  }
  const game = await openGame({
    edition,
    ownWords: {
      shownIn: () => [],
      mark: () => Promise.resolve(),
      subscribe: () => () => undefined,
    },
    comparison: testComparison,
    // No list is kept here, so nothing is told of one at once.
    entries: { eligibleOfKind, eligibleOfKindNow: () => undefined, eligibleAmong: () => [] },
    history: {
      list: met.map((entry, index) => ({
        entryId: entry.id,
        seenAt: new Date(Date.UTC(2026, 9, 1, 9, index)),
        wordOfTheDay: false,
        row: buildEntryRow(entry),
      })),
    },
    knowledge: {
      weak: () => weak.map(({ id }) => id),
      answer: () => Promise.resolve(),
      confirm: () => Promise.resolve(),
    },
    xp: {
      award: ({ source }) => {
        awarded.push(source);
        return {
          changes: new Map(),
          amount: source === 'game-round' ? roundXp : 0,
          commit: () => undefined,
        };
      },
      answeredWrong: () => ({ changes: new Map(), commit: () => undefined }),
      resetMarker: undefined,
      subscribe: () => () => undefined,
    },
    level: () => level,
    userState: { read: () => Promise.resolve(undefined), write },
    clock: time.clock,
    random,
    ...(scheduled ? { schedule: later.schedule } : {}),
    modes: [...others, gameMode],
    eligibility,
    dayTurned: never,
    returned: never,
  });
  return {
    game,
    /** The source of every XP award the Game asked the XP log for, in order. */
    awarded,
    /** Moves the clock on by `ms`, running what the Game scheduled. */
    advance: later.advance,
    eligibleNow: async (now: EligibleOfKind<AskableEntry>) => {
      eligible = now;
      await eligibility.publish(undefined);
    },
  };
}

/** How a test opens the Game: the XP a right Round earns, and its Edition. */
interface OpenOptions {
  /** The XP the XP log records for a right Round; 0 by default. */
  roundXp?: number;
  /** The Edition the Game opens in; the test Edition by default. */
  edition?: GameEdition;
  /** How the user state writes; every write keeps by default. */
  write?: () => Promise<void>;
  /** Whether the Game has a schedule to move on by; it has by default. */
  scheduled?: boolean;
  /** The Game Modes registered before the one under test; none by default. */
  others?: readonly GameMode[];
  /** The Words in History, in the order met; none by default. */
  met?: readonly Word[];
  /** The Words the reader is weak on, marked Unknown or due; none by default. */
  weak?: readonly Word[];
  /** The random source; one whose every shuffle keeps the order by default. */
  random?: Random;
  /** The reader's Level; none, as in an Edition without Levels, by default. */
  level?: number;
}

/** The Game in play or just over; fails the test on the mode screen. */
function now(game: Game): CurrentGame {
  const { current } = game.state;
  if (current === undefined) throw new Error('No Game in play');
  return current;
}

/** The Game started in the mode; fails the test when none starts. */
async function start(
  build: Build,
  rest: Partial<GameMode> = {},
  eligible?: readonly Word[],
  options?: OpenOptions,
) {
  const opened = await open(mode(build, rest), eligible, options);
  await opened.game.start('test');
  now(opened.game);
  return opened;
}

/** Checks that the move changes nothing: the Game stays the very same. */
async function noMove(game: Game, move: () => unknown): Promise<void> {
  const before = now(game);
  await move();
  expect(game.state.current).toBe(before);
}

/** The Game after the answer. */
async function answer(game: Game, given: GivenAnswer): Promise<CurrentGame> {
  await game.answer(given);
  return now(game);
}

/** The Game after «Далі». */
async function next(game: Game): Promise<CurrentGame> {
  await game.next();
  return now(game);
}

/** The answer to a pick Round built here, right or wrong. */
const pickAnswer = (right: boolean): GivenAnswer => ({
  form: 'pick',
  option: right ? RIGHT : WRONG,
});

/** The Game after an answer and «Далі». */
async function play(game: Game, right: boolean): Promise<CurrentGame> {
  await game.answer(pickAnswer(right));
  return next(game);
}

/** The Game played to its end, wrong only in the Rounds listed (from 1), and every Round shown. */
async function playOut(game: Game, wrongIn: readonly number[] = []) {
  let current = now(game);
  const rounds: CurrentGame['round'][] = [];
  while (current.status === 'playing') {
    rounds.push(current.round);
    current = await play(game, !wrongIn.includes(current.round.number));
  }
  return { over: current, rounds };
}

describe('the Rounds of a Game in play', () => {
  it('starts at the first Round with every Life, nothing played and no answer yet', async () => {
    const { game } = await start(pick);

    expect(now(game)).toMatchObject({
      modeId: 'test',
      roundsPassed: 0,
      roundLimit: GAME_ROUNDS,
      lives: GAME_LIVES,
      livesAtStart: GAME_LIVES,
      played: [],
      status: 'playing',
    });
    expect(now(game).round).toMatchObject({
      number: 1,
      entryKind: 'word',
      prompt: wordAt(0).primaryDefinition,
      form: 'pick',
      answer: undefined,
      lifeLostAfter: LIFE_LOST_DELAY,
    });
  });

  it('starts with 3 Lives and ends on the third wrong answer', async () => {
    const { game } = await start(pick);

    expect(now(game)).toMatchObject({ lives: 3, livesAtStart: 3 });

    const { over } = await playOut(game, [2, 4, 7]);

    expect(over).toMatchObject({ roundsPassed: 6, lives: 0, status: 'lost' });
  });

  it('starts no Game when the mode makes fewer Rounds than a Game has, and its offer says why', async () => {
    const { game } = await open(mode(pick), words.slice(0, GAME_ROUNDS - 1));

    await game.start('test');

    expect(game.state.current).toBeUndefined();
    expect(game.state.modes).toMatchObject([
      { modeId: 'test', canStart: false, refusal: 'too-few-entries' },
    ]);
  });

  it('answers a Round once: a second answer is no move', async () => {
    const { game } = await start(pick);
    const answered = await answer(game, pickAnswer(true));

    await noMove(game, () => game.answer(pickAnswer(false)));
    expect(answered).toMatchObject({ lives: GAME_LIVES, status: 'answered' });
  });

  it('takes a Life for a wrong answer at once, before «Далі»', async () => {
    const { game } = await start(pick);

    const answered = await answer(game, pickAnswer(false));

    expect(answered).toMatchObject({ lives: GAME_LIVES - 1, roundsPassed: 0, status: 'answered' });
    expect(answered.round.answer).toMatchObject({ chosen: WRONG, correct: RIGHT, right: false });
  });

  it('counts a Round passed on «Далі», right or wrong, and moves to the next Round', async () => {
    const { game } = await start(pick);

    const second = await play(game, true);
    expect(second).toMatchObject({ roundsPassed: 1, lives: GAME_LIVES, status: 'playing' });
    expect(second.round).toMatchObject({ number: 2, answer: undefined });

    const third = await play(game, false);
    expect(third).toMatchObject({ roundsPassed: 2, lives: GAME_LIVES - 1, status: 'playing' });
    expect(third.round.number).toBe(3);
  });

  it('is no move on «Далі» before the Round is answered', async () => {
    const { game } = await start(pick);

    await noMove(game, () => game.next());
  });

  it('is won after the 15th Round, with 15 Rounds passed and every Life', async () => {
    const { game } = await start(pick);
    const { over, rounds } = await playOut(game);

    expect(rounds).toHaveLength(GAME_ROUNDS);
    expect(over).toMatchObject({ roundsPassed: 15, lives: GAME_LIVES, status: 'won' });
  });

  it('is won after the 15th Round with mistakes, as long as a Life is left', async () => {
    const { game } = await start(pick);
    const { over } = await playOut(game, [7, 15]);

    expect(over).toMatchObject({ roundsPassed: 15, lives: 1, status: 'won' });
  });

  it.each([3, 9, 15])(
    'is lost when the third Life goes in Round %i, which is not counted as passed',
    async (lastRound) => {
      const wrong = [2, 1, 0].map((before) => lastRound - before);
      const { game } = await start(pick);

      const { over, rounds } = await playOut(game, wrong);

      expect(rounds).toHaveLength(lastRound);
      expect(over).toMatchObject({ roundsPassed: lastRound - 1, lives: 0, status: 'lost' });
    },
  );

  it('ends a Game that lost its third Life only on «Далі»: the answered Round stays until then', async () => {
    const { game } = await start(pick);
    for (let round = 1; round <= 2; round += 1) await play(game, false);

    const answered = await answer(game, pickAnswer(false));

    expect(answered).toMatchObject({ lives: 0, roundsPassed: 2, status: 'answered' });
    expect(await next(game)).toMatchObject({ lives: 0, roundsPassed: 2, status: 'lost' });
  });

  it('takes no answer and no «Далі» once the Game is over', async () => {
    const { game } = await start(pick);
    const { over } = await playOut(game, [1, 2, 3, 4, 5]);

    expect(over.status).toBe('lost');
    await noMove(game, () => game.answer(pickAnswer(true)));
    await noMove(game, () => game.next());
  });

  it("lists every played Round in order with its Entry, the reader's pick and whether it was right", async () => {
    const { game } = await start(pick);
    const { over, rounds } = await playOut(game, [2, 5]);

    expect(over.played).toHaveLength(GAME_ROUNDS);
    expect(over.played.map(({ number }) => number)).toEqual(rounds.map(({ number }) => number));
    over.played.forEach((played, index) => {
      const wrong = [2, 5].includes(played.number);
      expect(played.entry).toBe(wordAt(index));
      expect(played.right).toBe(!wrong);
      expect(played.answer).toMatchObject({ correct: RIGHT, chosen: wrong ? WRONG : RIGHT });
      expect(played.prompt).toBe(rounds[index]?.prompt);
    });
  });

  it('lists the Round that cost the last Life as the last played Round of a lost Game', async () => {
    const { game } = await start(pick);
    const { over } = await playOut(game, [1, 2, 3]);

    expect(over.status).toBe('lost');
    expect(over.played.map(({ number, right }) => [number, right])).toEqual([
      [1, false],
      [2, false],
      [3, false],
    ]);
  });

  it('lists the Rounds answered so far while the Game is in play, and none before the first answer', async () => {
    const { game } = await start(pick);
    expect(now(game).played).toEqual([]);

    await play(game, true);
    const answered = await answer(game, pickAnswer(false));

    expect(answered.played.map(({ number, right }) => [number, right])).toEqual([
      [1, true],
      [2, false],
    ]);
  });

  it('takes no answer that names an option the Round has not', async () => {
    const { game } = await start(pick);

    await noMove(game, () => game.answer({ form: 'pick', option: 4 }));
    await noMove(game, () => game.answer({ form: 'pick', option: -1 }));
  });
});

describe('the Lives and the Round limit a Game Mode sets', () => {
  it('starts with the Lives the mode sets, and is lost on the mistake that takes the last one', async () => {
    const { game } = await start(pick, { lives: 3 });
    expect(now(game)).toMatchObject({ lives: 3, livesAtStart: 3, status: 'playing' });

    await play(game, false);
    await play(game, true);
    const third = await play(game, false);
    expect(third).toMatchObject({ roundsPassed: 3, lives: 1, status: 'playing' });

    const over = await play(game, false);
    expect(over).toMatchObject({ roundsPassed: 3, lives: 0, status: 'lost' });
    expect(over.played).toHaveLength(4);
  });

  it('never ends on mistakes in a mode with no Lives, and shows none', async () => {
    const { game } = await start(pick, { lives: 'none' });
    expect(now(game).lives).toBeUndefined();
    expect(now(game).livesAtStart).toBeUndefined();

    const { over } = await playOut(
      game,
      Array.from({ length: GAME_ROUNDS }, (_, index) => index + 1),
    );

    expect(over).toMatchObject({ roundsPassed: 15, lives: undefined, status: 'won' });
    expect(over.played.every(({ right }) => !right)).toBe(true);
  });

  it('is won after the Rounds of the limit the mode sets', async () => {
    const { game } = await start(pick, { roundLimit: 10 });
    expect(now(game).roundLimit).toBe(10);

    const { over, rounds } = await playOut(game);

    expect(rounds).toHaveLength(10);
    expect(over).toMatchObject({ roundsPassed: 10, lives: GAME_LIVES, status: 'won' });
  });

  it('plans 15 more Rounds about Entries not asked yet each time a mode with no Round limit runs out, then asks about them again', async () => {
    const { game } = await start(pick, { roundLimit: 'none' });
    expect(now(game).roundLimit).toBeUndefined();

    const prompts: string[] = [];
    for (let round = 1; round <= 45; round += 1) {
      prompts.push(now(game).round.prompt);
      await play(game, true);
    }

    expect(prompts).toEqual(definitionsOf([...words, ...words.slice(0, 5)]));
    expect(now(game)).toMatchObject({ roundsPassed: 45, lives: GAME_LIVES, status: 'playing' });
  });

  it('is won once a mode with no Round limit runs out of Rounds and can plan no more from the few eligible Entries left', async () => {
    const { game, eligibleNow } = await start(pick, { roundLimit: 'none' });

    await eligibleNow({ entries: words.slice(0, 5) });
    const { over, rounds } = await playOut(game);

    expect(rounds).toHaveLength(GAME_ROUNDS);
    expect(over).toMatchObject({ roundsPassed: 15, status: 'won' });
  });

  it('tries only the eligible Entries a mode asks about, however many others are eligible', async () => {
    const many = Array.from({ length: 3000 }, (_, index) => word(`w_many${String(index)}`));
    const asksAbout = (entry: AskableEntry) => entry.id.endsWith('00');
    const tried: AskableEntry[] = [];
    const counting: Build = (answer, input) => {
      tried.push(answer);
      return pick(answer, input);
    };

    const { game } = await start(counting, { asks: asksAbout }, many);
    const { rounds } = await playOut(game);

    expect(rounds).toHaveLength(GAME_ROUNDS);
    expect(tried.every(asksAbout)).toBe(true);
    // Each Round tried once, the offer's plan and the start's at most.
    expect(tried.length).toBeLessThanOrEqual(2 * GAME_ROUNDS);
  });

  it('moves on at once in a mode that moves on: the answer counts and the next Round comes with no «Далі»', async () => {
    const { game } = await start(pick, { lives: 'none', movesOn: true }, undefined, {
      scheduled: false,
    });

    const second = await answer(game, pickAnswer(false));

    expect(second).toMatchObject({ roundsPassed: 1, status: 'playing' });
    expect(second.round).toMatchObject({ number: 2, answer: undefined });
    expect(second.played.map(({ number, right }) => [number, right])).toEqual([[1, false]]);
    await noMove(game, () => game.next());
  });
});

describe('a Game ending under two moves at once', () => {
  const finishes = (awarded: readonly string[]) =>
    awarded.filter((source) => source === 'game-finished').length;

  it('ends once on two «Далі» at once', async () => {
    const { game, awarded } = await start(pick, { roundLimit: 1 }, undefined, { scheduled: false });
    await game.answer(pickAnswer(true));

    await Promise.all([game.next(), game.next()]);

    expect(now(game).status).toBe('won');
    expect(finishes(awarded)).toBe(1);
  });

  it('ends once on two answers at once in a mode that moves on', async () => {
    const { game, awarded } = await start(pick, { roundLimit: 1, movesOn: true }, undefined, {
      scheduled: false,
    });

    await Promise.all([game.answer(pickAnswer(true)), game.answer(pickAnswer(true))]);

    expect(now(game).status).toBe('won');
    expect(finishes(awarded)).toBe(1);
  });

  it('ends at a later «Далі» when the write of its awards failed', async () => {
    let failing = true;
    const { game } = await start(pick, { roundLimit: 1 }, undefined, {
      scheduled: false,
      write: () => (failing ? Promise.reject(new Error('The disk is full')) : Promise.resolve()),
    });
    await game.answer(pickAnswer(true)).catch(() => undefined);
    await expect(game.next()).rejects.toThrow('The disk is full');
    failing = false;

    expect((await next(game)).status).toBe('won');
  });
});

describe('the answer banner', () => {
  it('holds a right answer in the answered state with the XP the XP log records for it', async () => {
    const { game } = await start(pick, {}, undefined, { roundXp: 10 });

    expect(await answer(game, pickAnswer(true))).toMatchObject({
      status: 'answered',
      answered: { kind: 'right', xp: 10 },
    });
  });

  it('holds a right answer with no XP when the XP log records none for it', async () => {
    const { game } = await start(pick);

    const answered = await answer(game, pickAnswer(true));

    expect(answered).toMatchObject({ status: 'answered', answered: { kind: 'right' } });
    expect(answered.status === 'answered' && answered.answered).toEqual({
      kind: 'right',
      xp: undefined,
    });
  });

  it("holds a wrong answer with the right answer's text, a Life left", async () => {
    const { game } = await start(pick);

    expect(await answer(game, pickAnswer(false))).toMatchObject({
      status: 'answered',
      lives: GAME_LIVES - 1,
      answered: { kind: 'wrong', answer: wordAt(0).lemma, lastLife: false },
    });
  });

  it('says a wrong answer took the last Life, and the Game is lost when it moves on', async () => {
    const { game, advance } = await start(pick, { lives: 1 });

    expect(await answer(game, pickAnswer(false))).toMatchObject({
      status: 'answered',
      lives: 0,
      answered: { kind: 'wrong', lastLife: true },
    });
    await advance(60_000);
    expect(now(game).status).toBe('answered');
    await game.next();

    expect(now(game)).toMatchObject({ status: 'lost', roundsPassed: 0 });
  });

  it('never says the last Life in a mode without Lives', async () => {
    const { game } = await start(pick, { lives: 'none' });

    expect(await answer(game, pickAnswer(false))).toMatchObject({
      answered: { kind: 'wrong', lastLife: false },
    });
  });

  it('moves on by itself 950 ms after a right answer, and not before', async () => {
    const { game, advance } = await start(pick);
    await game.answer(pickAnswer(true));

    await advance(949);
    expect(now(game)).toMatchObject({ status: 'answered', roundsPassed: 0 });
    await advance(1);

    expect(now(game)).toMatchObject({ status: 'playing', roundsPassed: 1, round: { number: 2 } });
    expect(now(game)).not.toHaveProperty('answered');
  });

  it('keeps a wrong answer with its right answer until «Далі», however long it waits', async () => {
    const { game, advance } = await start(pick);
    await game.answer(pickAnswer(false));

    await advance(60_000);
    expect(now(game)).toMatchObject({ status: 'answered', roundsPassed: 0 });
    expect(answerBanner(now(game))).toEqual({ at: 'shown', movesOn: 'on-next' });
    await game.next();

    expect(now(game)).toMatchObject({ status: 'playing', roundsPassed: 1, round: { number: 2 } });
  });

  it('is won when it moves on after the last Round', async () => {
    const { game, advance } = await start(pick, { roundLimit: 1 });
    await game.answer(pickAnswer(true));

    await advance(950);

    expect(now(game)).toMatchObject({ status: 'won', roundsPassed: 1 });
  });

  it('moves on once after «Далі» came first', async () => {
    const { game, advance } = await start(pick);
    await game.answer(pickAnswer(true));
    await game.next();

    await advance(950);

    expect(now(game)).toMatchObject({ status: 'playing', roundsPassed: 1 });
  });

  it('moves on in a mode with a time limit after 550 ms right and 3 s wrong, its clock stopped under the banner', async () => {
    const { game, advance } = await start(pick, {
      lives: 'none',
      roundLimit: 'none',
      timeLimit: 20_000,
      movesOn: true,
    });
    await advance(1000);

    expect(await answer(game, pickAnswer(true))).toMatchObject({
      status: 'answered',
      answered: { kind: 'right' },
      time: { left: 19_000, endsAt: undefined },
    });
    await advance(549);
    expect(now(game).status).toBe('answered');
    await advance(1);
    expect(now(game)).toMatchObject({ status: 'playing', roundsPassed: 1, time: { left: 19_000 } });
    expect(now(game).time?.endsAt).toBeInstanceOf(Date);

    await game.answer(pickAnswer(false));
    expect(answerBanner(now(game))).toEqual({ at: 'shown', movesOn: 'by-itself', after: 3000 });
    expect(now(game).time).toEqual({ left: 19_000, endsAt: undefined });
    await advance(2999);
    expect(now(game).status).toBe('answered');
    await advance(1);
    expect(now(game)).toMatchObject({ status: 'playing', roundsPassed: 2, time: { left: 19_000 } });
  });

  it('loses no play time of a timed Game under the banner, however long it shows', async () => {
    const { game, advance } = await start(pick, {
      lives: 'none',
      roundLimit: 'none',
      timeLimit: 20_000,
      movesOn: true,
    });
    await advance(19_800);
    await game.answer(pickAnswer(false));

    await advance(3000);

    expect(now(game)).toMatchObject({ status: 'playing', roundsPassed: 1, time: { left: 200 } });
    await advance(199);
    expect(now(game).status).toBe('playing');
    await advance(1);
    expect(now(game)).toMatchObject({ status: 'time-up', roundsPassed: 1 });
  });

  it('moves on at once on «Далі» under the banner, and only once, the time limit or none', async () => {
    const untimed = await start(pick);
    await untimed.game.answer(pickAnswer(false));
    await untimed.game.next();
    expect(now(untimed.game)).toMatchObject({ status: 'playing', roundsPassed: 1 });

    const timed = await start(pick, {
      lives: 'none',
      roundLimit: 'none',
      timeLimit: 20_000,
      movesOn: true,
    });
    await timed.game.answer(pickAnswer(false));
    await timed.game.next();
    expect(now(timed.game)).toMatchObject({
      status: 'playing',
      roundsPassed: 1,
      time: { left: 20_000 },
    });
    await timed.advance(1000);
    await timed.game.answer(pickAnswer(false));

    // The move on of the Round before, due now, moves this one on no sooner.
    await timed.advance(2000);
    expect(now(timed.game)).toMatchObject({ status: 'answered', roundsPassed: 1 });
    await timed.advance(1000);
    expect(now(timed.game)).toMatchObject({ status: 'playing', roundsPassed: 2 });
  });

  it('waits for what the screen waits for, such as VoiceOver reading the banner, when it takes longer than the delay', async () => {
    const { game, advance } = await start(pick);
    await game.answer(pickAnswer(true));
    let read: (() => void) | undefined;
    game.waitFor(
      new Promise<void>((resolve) => {
        read = resolve;
      }),
    );

    await advance(5000);
    expect(now(game).status).toBe('answered');
    read?.();
    await advance(0);

    expect(now(game)).toMatchObject({ status: 'playing', roundsPassed: 1 });
  });

  it('waits for the delay when what the screen waits for comes sooner', async () => {
    const { game, advance } = await start(pick);
    await game.answer(pickAnswer(true));
    game.waitFor(Promise.resolve());

    await advance(949);
    expect(now(game).status).toBe('answered');
    await advance(1);

    expect(now(game).status).toBe('playing');
  });

  it('shows no banner without a schedule to move on by, so «Далі» moves on', async () => {
    const { game } = await start(pick, {}, undefined, { scheduled: false });

    expect(await answer(game, pickAnswer(true))).toMatchObject({
      status: 'answered',
      banner: false,
    });
  });

  it('takes the banner down after a move on that failed to write, so «Далі» tries again', async () => {
    let fails = true;
    const write = () => (fails ? Promise.reject(new Error('disk full')) : Promise.resolve());
    const { game, advance } = await start(pick, { roundLimit: 1 }, undefined, { write });
    await game.answer(pickAnswer(true));

    await advance(950);
    expect(now(game)).toMatchObject({ status: 'answered', banner: false, roundsPassed: 0 });

    fails = false;
    expect(await next(game)).toMatchObject({ status: 'won', roundsPassed: 1 });
  });

  it('stays left when the Game is left while the write of its end fails', async () => {
    let fail: (error: Error) => void = () => undefined;
    let writing: () => void = () => undefined;
    const written = new Promise<void>((resolve) => {
      writing = resolve;
    });
    const write = () =>
      new Promise<void>((_resolve, reject) => {
        fail = reject;
        writing();
      });
    const { game, advance } = await start(pick, { roundLimit: 1 }, undefined, { write });
    await game.answer(pickAnswer(true));

    const movingOn = advance(950);
    await written;
    game.leave();
    fail(new Error('disk full'));
    await movingOn;

    expect(game.state.current).toBeUndefined();
  });

  it('does not move on after the Game is left', async () => {
    const { game, advance } = await start(pick);
    await game.answer(pickAnswer(true));
    game.leave();

    await advance(950);

    expect(game.state.current).toBeUndefined();
  });
});

describe('the outcome of a judged answer', () => {
  /** The end of the Game played out; fails the test while it is in play. */
  function endOf(over: CurrentGame) {
    if (over.end === undefined) throw new Error('The Game is in play');
    return over.end;
  }

  it('has none before the first answer', async () => {
    const { game } = await start(pick);

    expect(answerOutcome(now(game))).toBeUndefined();
  });

  it('states a right answer, with its sound and no Life lost', async () => {
    const { game } = await start(pick);

    const answered = await answer(game, pickAnswer(true));

    expect(answerOutcome(answered)).toEqual({
      kind: 'right',
      of: answered.round.answer,
      sound: true,
    });
  });

  it('states a wrong answer and the Life it cost in a Game with Lives', async () => {
    const { game } = await start(pick);

    const answered = await answer(game, pickAnswer(false));

    expect(answerOutcome(answered)).toEqual({
      kind: 'wrong',
      of: answered.round.answer,
      sound: true,
      lifeLost: true,
    });
  });

  it('states a wrong answer that cost no Life in a mode without Lives', async () => {
    const { game } = await start(pick, { lives: 'none' });

    expect(answerOutcome(await answer(game, pickAnswer(false)))).toMatchObject({
      kind: 'wrong',
      lifeLost: false,
    });
  });

  it('keeps the one outcome of an answer through «Далі», until the next answer is judged', async () => {
    const { game } = await start(pick);
    const answered = await answer(game, pickAnswer(false));
    const first = answerOutcome(answered);

    const onward = await next(game);

    expect(onward.status).toBe('playing');
    expect(answerOutcome(onward)).toEqual(first);
    const second = answerOutcome(await answer(game, pickAnswer(true)));
    expect(second).toMatchObject({ kind: 'right' });
    expect(second?.of).not.toBe(first?.of);
  });

  it('states the answer of a mode that moves on at once, the next Round already there', async () => {
    const { game } = await start(pick, { lives: 'none', movesOn: true }, undefined, {
      scheduled: false,
    });

    const second = await answer(game, pickAnswer(false));

    expect(second.round.answer).toBeUndefined();
    expect(answerOutcome(second)).toEqual({
      kind: 'wrong',
      of: second.played.at(-1)?.answer,
      sound: true,
      lifeLost: false,
    });
  });

  it('states the answer that cost the last Life once the Game is lost, and no win', async () => {
    const { game } = await start(pick, { lives: 1 });
    await answer(game, pickAnswer(false));

    const lost = await next(game);

    expect(lost.status).toBe('lost');
    expect(answerOutcome(lost)).toMatchObject({ kind: 'wrong', lifeLost: true });
    expect(gameEndOutcome(endOf(lost))).toBeUndefined();
  });

  it('states a win for a Game finished on target, and none for one finished short of it', async () => {
    const onTarget = await start(pick, { lives: 'none' });
    const short = await start(pick, { lives: 'none' });

    const won = endOf((await playOut(onTarget.game, [1, 2])).over);
    const missed = endOf((await playOut(short.game, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).over);

    expect(gameEndOutcome(won)).toEqual({ kind: 'won', of: won });
    expect(missed).toMatchObject({ kind: 'finished', onTarget: false });
    expect(gameEndOutcome(missed)).toBeUndefined();
  });

  it('states an answer judged outside a Game with no sound and no Life lost', () => {
    const right = { right: true };
    const wrong = { right: false };

    expect(askedOutcome(right)).toEqual({ kind: 'right', of: right, sound: false });
    expect(askedOutcome(wrong)).toEqual({
      kind: 'wrong',
      of: wrong,
      sound: false,
      lifeLost: false,
    });
  });

  it('says the banner is ahead of a Round to answer, shown once it is answered, and ahead again as the Game moves on', async () => {
    const { game } = await start(pick);

    expect(answerBanner(now(game))).toEqual({ at: 'ahead' });
    expect(answerBanner(await answer(game, pickAnswer(true)))).toEqual({
      at: 'shown',
      movesOn: 'by-itself',
      after: 950,
    });
    expect(answerBanner(await next(game))).toEqual({ at: 'ahead' });
  });

  it('says no banner over an answered Round that waits for «Далі», with no schedule to move on by', async () => {
    const { game } = await start(pick, {}, undefined, { scheduled: false });

    expect(answerBanner(await answer(game, pickAnswer(true)))).toEqual({ at: 'none' });
  });
});

describe('the answer forms of a Round', () => {
  const answerWord = wordAt(0);
  const second = wordAt(1);

  /** «Наголос» in short: the vowels at the places 0 and 2, the one at 2 stressed. */
  const vowel: Build = (of) => ({
    form: 'vowel',
    prompt: of.lemma,
    vowels: [0, 2],
    stressed: [2],
    sheet: sheetOf(of.lemma),
  });

  /** «Анаграми» in short: three letter chips shown as c, a, b, right in the order a, b, c. */
  const chips: Build = (of) => ({
    form: 'chips',
    chipKind: 'letter',
    prompt: of.lemma,
    chips: ['c', 'a', 'b'],
    expected: ['a', 'b', 'c'],
    sheet: sheetOf(of.lemma),
  });

  /** «Впиши слово» in short: type the Lemma. */
  const typed: Build = (of) => ({
    form: 'typed',
    prompt: of.lemma,
    expected: of.lemma,
    sheet: sheetOf(of.lemma),
  });

  /**
   * «Пари» in short: a grid of the Word and the three after it, their
   * Definitions shown in the reverse order; a Word shows by its id, which
   * tells homonyms apart.
   */
  const grid: Build = (of, { next: after }) => {
    const pairs = [of, ...after.slice(0, 3)].map((entry) => ({
      entry,
      word: option(entry.id.slice(2)),
      definition: `The meaning of ${entry.id.slice(2)}.`,
      sheet: sheetOf(entry.id),
    }));
    const places = pairs.map((_, place) => place);
    return {
      form: 'pairs',
      prompt: '',
      pairs,
      wordOrder: places,
      definitionOrder: [...places].reverse(),
    };
  };

  it('judges a vowel tap: a stressed vowel is right, another vowel costs a Life, a tap elsewhere is no answer', async () => {
    const { game } = await start(vowel, { roundLimit: 2 });
    expect(now(game).round).toMatchObject({ form: 'vowel', vowels: [0, 2], answer: undefined });

    await noMove(game, () => game.answer({ form: 'vowel', position: 1 }));

    const right = await answer(game, { form: 'vowel', position: 2 });
    expect(right).toMatchObject({ status: 'answered', lives: GAME_LIVES });
    expect(right.round.answer).toMatchObject({
      form: 'vowel',
      chosen: 2,
      stressed: [2],
      right: true,
    });

    await game.next();
    const wrong = await answer(game, { form: 'vowel', position: 0 });
    expect(wrong).toMatchObject({ status: 'answered', lives: GAME_LIVES - 1 });
    expect(wrong.round.answer).toMatchObject({ form: 'vowel', chosen: 0, right: false });
    expect(wrong.played.map(({ right: was }) => was)).toEqual([true, false]);
  });

  it('judges chips tapped in order: the right order is right, another or a part of it costs a Life', async () => {
    const { game } = await start(chips, { roundLimit: 3 });
    expect(now(game).round).toMatchObject({
      form: 'chips',
      chipKind: 'letter',
      chips: ['c', 'a', 'b'],
      fixed: [],
    });

    const right = await answer(game, { form: 'chips', chips: [1, 2, 0] });
    expect(right).toMatchObject({ status: 'answered', lives: GAME_LIVES });
    expect(right.round.answer).toMatchObject({
      form: 'chips',
      chosen: [1, 2, 0],
      expected: ['a', 'b', 'c'],
      right: true,
    });

    await game.next();
    const wrong = await answer(game, { form: 'chips', chips: [1, 0, 2] });
    expect(wrong).toMatchObject({ status: 'answered', lives: GAME_LIVES - 1 });

    await game.next();
    const part = await answer(game, { form: 'chips', chips: [1, 2] });
    expect(part).toMatchObject({ status: 'answered', lives: GAME_LIVES - 2 });
    expect(part.round.answer).toMatchObject({ form: 'chips', chosen: [1, 2], right: false });
  });

  it('takes no chips the Round has not', async () => {
    const { game } = await start(chips, { roundLimit: 1 });

    await noMove(game, () => game.answer({ form: 'chips', chips: [1, 2, 3] }));
  });

  it('judges typed text the way spec #772 compares it: case set aside, other text costs a Life', async () => {
    const { game } = await start(typed, { roundLimit: 2 });
    expect(now(game).round).toMatchObject({
      form: 'typed',
      answer: undefined,
      blanks: undefined,
      canOpenLetter: false,
    });

    const right = await answer(game, { form: 'typed', text: ` ${answerWord.lemma.toUpperCase()}` });
    expect(right).toMatchObject({ status: 'answered', lives: GAME_LIVES });
    expect(right.round.answer).toMatchObject({
      form: 'typed',
      expected: answerWord.lemma,
      right: true,
    });

    await game.next();
    const wrong = await answer(game, { form: 'typed', text: 'something else' });
    expect(wrong).toMatchObject({ status: 'answered', lives: GAME_LIVES - 1 });
    expect(wrong.round.answer).toMatchObject({
      form: 'typed',
      typed: 'something else',
      right: false,
    });
  });

  it('says no banner for a pairs grid, before a pair and after it, and states the pair’s outcome', async () => {
    const { game } = await start(grid, { roundLimit: 8 });

    expect(answerBanner(now(game))).toEqual({ at: 'none' });
    const wrong = await answer(game, { form: 'pairs', word: 0, definition: 2 });
    expect(answerBanner(wrong)).toEqual({ at: 'none' });
    expect(answerOutcome(wrong)).toMatchObject({ kind: 'wrong', lifeLost: true });
  });

  it('plays the four pairs of a pairs grid as four Rounds, a wrong pair costing a Life, then the next grid', async () => {
    const { game } = await start(grid, { roundLimit: 8 });
    const first = now(game).round;
    if (first.form !== 'pairs') throw new Error('Not a pairs grid');
    expect(first.words.map(({ shown }) => shown.text)).toEqual([
      'word01',
      'word02',
      'word03',
      'word04',
    ]);
    expect(first.definitions.map(({ shown }) => shown)).toEqual(
      [...first.words].reverse().map(({ shown }) => `The meaning of ${shown.text}.`),
    );

    // The first Word matched to its Definition, the last one shown.
    const one = await answer(game, { form: 'pairs', word: 0, definition: 3 });
    expect(one).toMatchObject({ status: 'answered', lives: GAME_LIVES });
    expect(one.round.answer).toMatchObject({ form: 'pairs', right: true, correct: 3 });
    expect(one.played[0]?.entry).toBe(wordAt(0));
    const two = await next(game);
    expect(two).toMatchObject({ roundsPassed: 1, status: 'playing' });
    expect(two.round.number).toBe(2);
    if (two.round.form !== 'pairs') throw new Error('Not a pairs grid');
    expect(two.round.words.map(({ state }) => state)).toEqual(['found', 'open', 'open', 'open']);
    expect(two.round.definitions.map(({ state }) => state)).toEqual([
      'open',
      'open',
      'open',
      'found',
    ]);

    // A pair already answered takes no answer; the second Word matched to the wrong Definition.
    await noMove(game, () => game.answer({ form: 'pairs', word: 0, definition: 2 }));
    await noMove(game, () => game.answer({ form: 'pairs', word: 1, definition: 3 }));
    const wrong = await answer(game, { form: 'pairs', word: 1, definition: 1 });
    expect(wrong).toMatchObject({ status: 'answered', lives: GAME_LIVES - 1 });
    expect(wrong.round.answer).toMatchObject({
      form: 'pairs',
      word: 1,
      definition: 1,
      correct: 2,
      right: false,
    });
    expect(wrong.played[1]?.entry).toBe(wordAt(1));
    const three = await next(game);
    if (three.round.form !== 'pairs') throw new Error('Not a pairs grid');
    expect(three.round.words.map(({ state }) => state)).toEqual([
      'found',
      'missed',
      'open',
      'open',
    ]);
    expect(three.round.definitions.map(({ state }) => state)).toEqual([
      'open',
      'open',
      'missed',
      'found',
    ]);

    await game.answer({ form: 'pairs', word: 2, definition: 1 });
    await game.next();
    await game.answer({ form: 'pairs', word: 3, definition: 0 });
    const nextGrid = await next(game);
    expect(nextGrid).toMatchObject({ roundsPassed: 4, lives: GAME_LIVES - 1, status: 'playing' });
    if (nextGrid.round.form !== 'pairs') throw new Error('Not a pairs grid');
    expect(nextGrid.round.number).toBe(5);
    expect(nextGrid.round.words.every(({ state }) => state === 'open')).toBe(true);
    expect(nextGrid.round.words.map(({ shown }) => shown.text)).toEqual([
      'word05',
      'word06',
      'word07',
      'word08',
    ]);

    for (let pair = 0; pair < 4; pair += 1) {
      await game.answer({ form: 'pairs', word: pair, definition: 3 - pair });
      await game.next();
    }
    expect(now(game)).toMatchObject({ roundsPassed: 8, status: 'won' });
    expect(now(game).played).toHaveLength(8);
  });

  it('keeps a pair of a pairs grid answered until «Далі», the answer banner on', async () => {
    const { game, advance } = await start(grid, { roundLimit: 8 });
    await game.answer({ form: 'pairs', word: 0, definition: 3 });

    await advance(5000);

    expect(now(game)).toMatchObject({ status: 'answered', banner: false, roundsPassed: 0 });
  });

  it('ends a pairs Game after the pair that takes the last Life', async () => {
    const { game } = await start(grid, { roundLimit: 8, lives: 1 });

    await game.answer({ form: 'pairs', word: 0, definition: 0 });
    await game.next();

    expect(now(game)).toMatchObject({ status: 'lost', lives: 0, end: { kind: 'lives-over' } });
  });

  it('takes no answer of another form than the Round has', async () => {
    const { game } = await start(typed, { roundLimit: 1 });

    await noMove(game, () => game.answer({ form: 'pick', option: 0 }));
    await noMove(game, () => game.answer({ form: 'chips', chips: [0] }));
    await noMove(game, () => game.answer({ form: 'vowel', position: 0 }));
    await noMove(game, () => game.answer({ form: 'pairs', word: 0, definition: 0 }));
  });

  it('lists a vowel Round in the Game Review with the stressed form, right or wrong', async () => {
    const { game } = await start(vowel, { roundLimit: 2 });
    await game.answer({ form: 'vowel', position: 2 });
    await game.next();
    const wrong = await answer(game, { form: 'vowel', position: 0 });

    const rows = buildGameReview(wrong.played);

    expect(rows.map(({ word }) => word.text)).toEqual([answerWord.lemma, second.lemma]);
    expect(rows.map(({ right: was }) => was)).toEqual([true, false]);
  });

  it('lists a typed Round in the Game Review, right or wrong', async () => {
    const { game } = await start(typed, { roundLimit: 2 });
    await game.answer({ form: 'typed', text: answerWord.lemma });
    await game.next();
    const wrong = await answer(game, { form: 'typed', text: ' something else ' });

    expect(buildGameReview(wrong.played).map(({ right: was }) => was)).toEqual([true, false]);
  });

  it('lists each pair of a pairs grid as one Game Review row', async () => {
    const { game } = await start(grid, { roundLimit: 4 });
    await game.answer({ form: 'pairs', word: 0, definition: 3 });
    await game.next();
    await game.answer({ form: 'pairs', word: 1, definition: 2 });
    await game.next();
    const wrong = await answer(game, { form: 'pairs', word: 2, definition: 0 });

    expect(buildGameReview(wrong.played).map(({ number, right }) => ({ number, right }))).toEqual([
      { number: 1, right: true },
      { number: 2, right: true },
      { number: 3, right: false },
    ]);
  });
});

describe('«Відкрити літеру» in a typed Round', () => {
  const answerWord = word('w_word', { lemma: "ab'c" });
  /** The Lemma as blanks, its apostrophe in place from the start. */
  const blanks: Build = (of) => ({
    form: 'typed',
    prompt: of.primaryDefinition,
    expected: of.lemma,
    blanks: { inPlace: [2] },
    sheet: sheetOf(of.lemma),
  });

  /** The blanks of a typed Round and whether a letter may be opened; fails the test in another form. */
  function blanksOf({ round }: CurrentGame) {
    if (round.form !== 'typed') throw new Error('Not a typed Round');
    return { blanks: round.blanks, canOpenLetter: round.canOpenLetter };
  }

  it('shows the text as blanks, the marks in place, and opens the first blank at a time until one is left', async () => {
    const { game } = await start(blanks, { roundLimit: 1 }, [answerWord]);
    expect(blanksOf(now(game))).toEqual({
      blanks: [{}, {}, { mark: "'" }, {}],
      canOpenLetter: true,
    });

    game.openLetter();
    expect(blanksOf(now(game))).toEqual({
      blanks: [{ letter: 'a' }, {}, { mark: "'" }, {}],
      canOpenLetter: true,
    });
    expect(now(game)).toMatchObject({ lives: GAME_LIVES, status: 'playing' });

    game.openLetter();
    expect(blanksOf(now(game))).toEqual({
      blanks: [{ letter: 'a' }, { letter: 'b' }, { mark: "'" }, {}],
      canOpenLetter: false,
    });
    await noMove(game, () => {
      game.openLetter();
    });

    const right = await answer(game, { form: 'typed', text: "AB'C" });
    expect(right.round.answer).toMatchObject({ form: 'typed', right: true });
  });

  it('opens no letter in a Round without blanks, in another form or once the Round is answered', async () => {
    const noBlanks = await start(
      (of) => ({ form: 'typed', prompt: '', expected: of.lemma, sheet: sheetOf(of.lemma) }),
      { roundLimit: 1 },
      [answerWord],
    );
    await noMove(noBlanks.game, () => {
      noBlanks.game.openLetter();
    });

    const picked = await start(pick, { roundLimit: 1 });
    await noMove(picked.game, () => {
      picked.game.openLetter();
    });

    const { game } = await start(blanks, { roundLimit: 1 }, [answerWord]);
    await game.answer({ form: 'typed', text: 'wrong' });
    await noMove(game, () => {
      game.openLetter();
    });
  });
});

describe('the Rounds built anew while the Game is in play', () => {
  /** The eligible Words once the first twenty are gone, say hidden. */
  const left = words.slice(20);

  it('builds the Rounds after the one shown anew from the eligible Entries, keeping the Rounds shown', async () => {
    const { game, eligibleNow } = await start(pick);
    const prompts = [now(game).round.prompt];
    prompts.push((await play(game, true)).round.prompt);
    await play(game, true);

    await eligibleNow({ entries: left });

    let current = now(game);
    while (current.status === 'playing') {
      prompts.push(current.round.prompt);
      current = await play(game, true);
    }
    expect(prompts).toEqual(definitionsOf([...words.slice(0, 3), ...left.slice(0, 12)]));
    expect(current).toMatchObject({ roundsPassed: 15, status: 'won' });
  });

  it('keeps the Rounds as they were when the mode can make no more', async () => {
    const { game, eligibleNow } = await start(pick);
    await play(game, true);

    await eligibleNow({ entries: left.slice(0, 5) });

    const third = await play(game, true);
    expect(third.round.prompt).toBe(wordAt(2).primaryDefinition);
  });

  it('builds the Rounds anew after an answer too, from the one after the Round answered', async () => {
    const { game, eligibleNow } = await start(pick);
    await game.answer(pickAnswer(true));

    await eligibleNow({ entries: left });

    expect((await next(game)).round.prompt).toBe(wordAt(20).primaryDefinition);
  });
});

// Spec #461 and #772: where the plan draws the Rounds from, the History, the
// weak Entries and the rest, in order under a random source that keeps it.
describe('the plan of the Rounds a Game asks', () => {
  /** The Rounds of the Game played to its end, right in each, as the Words they ask. */
  async function promptsOf(game: Game): Promise<string[]> {
    const { rounds } = await playOut(game);
    return rounds.map(({ prompt }) => prompt);
  }

  /** The Words `w_word{from+1}` to `w_word{to}`. */
  const range = (from: number, to: number) => words.slice(from, to);

  /** A pick Round about every Word but the one, which it never builds a Round of. */
  const pickBut =
    (refused: Word): Build =>
    (answer, input) =>
      answer.id === refused.id ? undefined : pick(answer, input);

  it('asks about the Words in History first when at least 15 of them make a Round', async () => {
    const { game } = await start(pick, {}, words, { met: range(20, 35) });

    expect(await promptsOf(game)).toEqual(definitionsOf(range(20, 35)));
  });

  it('asks about every eligible Word alike when fewer than 15 Words in History make a Round', async () => {
    const { game } = await start(pickBut(wordAt(20)), {}, words, { met: range(20, 35) });

    expect(await promptsOf(game)).toEqual(definitionsOf(range(0, 15)));
  });

  it('fills in from the other eligible Words when a Word in History makes no Round at its place', async () => {
    const last = wordAt(34);
    const { game } = await start(
      (answer, input) =>
        answer.id === last.id && input.round > 1 ? undefined : pick(answer, input),
      {},
      words,
      { met: range(20, 35) },
    );

    expect(await promptsOf(game)).toEqual(definitionsOf([...range(20, 34), wordAt(0)]));
  });

  it('tells the mode no Word that made no Round of the ones to come next', async () => {
    const nexts = new Map<string, string[]>();
    const { game } = await start((answer, input) => {
      nexts.set(
        answer.id,
        input.next.map(({ id }) => id),
      );
      return pickBut(wordAt(1))(answer, input);
    });

    expect(await promptsOf(game)).toEqual(definitionsOf([wordAt(0), ...range(2, 16)]));
    expect(nexts.get(wordAt(2).id)?.slice(0, 2)).toEqual([wordAt(3).id, wordAt(4).id]);
  });

  it('asks 5 Words the reader is weak on at their places and tells the mode which come next', async () => {
    const seen: { next: string[]; weakNext: string[] }[] = [];
    const { game } = await start(
      (answer, input) => {
        if (input.round === 1) {
          seen.push({
            next: input.next.map(({ id }) => id),
            weakNext: [...input.weakNext],
          });
        }
        return pick(answer, input);
      },
      {},
      words,
      { weak: range(30, 38) },
    );

    expect(await promptsOf(game)).toEqual(definitionsOf([...range(30, 35), ...range(0, 10)]));
    const ids = (some: readonly Word[]) => some.map(({ id }) => id);
    expect(seen.at(-1)).toEqual({
      next: ids([...range(31, 35), ...range(0, 30), ...range(38, 40)]),
      weakNext: ids(range(31, 35)),
    });
  });

  it('counts the weak Words already asked when the Rounds are built anew', async () => {
    const { game, eligibleNow } = await start(pick, {}, words, { weak: range(30, 38) });
    const prompts = [now(game).round.prompt];
    prompts.push((await play(game, true)).round.prompt);
    prompts.push((await play(game, true)).round.prompt);

    await eligibleNow({ entries: words });

    let current = await play(game, true);
    while (current.status === 'playing') {
      prompts.push(current.round.prompt);
      current = await play(game, true);
    }
    expect(prompts).toEqual(definitionsOf([...range(30, 35), ...range(0, 10)]));
  });

  it('asks the weak Words left over last, each once, when the other eligible Words run out', async () => {
    const nexts = new Map<string, string[]>();
    const { game } = await start(
      (answer, input) => {
        nexts.set(
          answer.id,
          input.next.map(({ id }) => id),
        );
        return pick(answer, input);
      },
      {},
      range(0, 15),
      { weak: range(0, 8) },
    );

    expect(await promptsOf(game)).toEqual(
      definitionsOf([...range(0, 5), ...range(8, 15), ...range(5, 8)]),
    );
    expect(nexts.get(wordAt(5).id)).toEqual([wordAt(6).id, wordAt(7).id]);
  });

  it('asks about a weak Word in the last pairs grid instead when its place falls inside a grid that leaves it out', async () => {
    const [weakWord, ...rest] = range(0, 16);
    if (weakWord === undefined) throw new Error('No Word');
    /** A pairs grid of the answer and the Words to come next, up to 4 and the Rounds left, never a weak Word it does not lead. */
    const grid: Build = (answer, { next, weakNext, upTo }) => {
      const pairs = [answer, ...next.filter(({ id }) => !weakNext.has(id))]
        .slice(0, Math.min(4, upTo))
        .map((entry) => ({
          entry,
          word: option(entry.id),
          definition: `The meaning of ${entry.id}.`,
          sheet: sheetOf(entry.id),
        }));
      const places = pairs.map((_, place) => place);
      return { form: 'pairs', prompt: '', pairs, wordOrder: places, definitionOrder: places };
    };
    // Every shuffle keeps the order but one: the weak Round's place, drawn
    // after the 14 draws of the other Words, is place 13, inside the last grid.
    let draws = 0;
    const random: Random = { next: () => (draws++ === 15 ? 0 : 0.99) };
    const { game } = await start(grid, {}, [weakWord, ...rest], { weak: [weakWord], random });

    const grids: number[] = [];
    let current = now(game);
    while (current.status === 'playing') {
      const { round } = current;
      if (round.form !== 'pairs') throw new Error('Not a pairs grid');
      if (round.words.every(({ state }) => state === 'open')) grids.push(round.words.length);
      const word = round.words.findIndex(({ state }) => state === 'open');
      await game.answer({ form: 'pairs', word, definition: word });
      current = await next(game);
    }

    expect(grids).toEqual([4, 4, 4, 3]);
    expect(current.played.map(({ entry }) => askedId(entry)).slice(12)).toEqual(
      [weakWord, ...rest.slice(12, 14)].map(({ id }) => id),
    );
  });

  it('asks about no Word again when the Rounds are built anew in a mode with a Round limit and too few are left', async () => {
    const { game, eligibleNow } = await start(pick);
    await play(game, true);
    await play(game, true);

    await eligibleNow({ entries: range(0, 14) });

    expect(await promptsOf(game)).toEqual(definitionsOf(range(2, 15)));
  });

  it('starts no Game when a mode its offer says can start builds no first Round, and its offer says why', async () => {
    let builds = true;
    const { game, eligibleNow } = await open(
      mode((answer, input) => (builds ? pick(answer, input) : undefined)),
    );
    await eligibleNow({ entries: words });
    expect(game.state.modes).toContainEqual(
      expect.objectContaining({ modeId: 'test', canStart: true }),
    );
    builds = false;

    await game.start('test');

    expect(game.state.current).toBeUndefined();
    expect(game.state.modes).toContainEqual(
      expect.objectContaining({ modeId: 'test', canStart: false, refusal: 'too-few-entries' }),
    );
  });
});

describe('how a Game Mode presents its Rounds', () => {
  it('carries the presentation the mode declares through the whole Game', async () => {
    const presentation = { head: 'ink', questionFace: 'display', card: 'instead' } as const;
    const { game } = await start(pick, { presentation });
    expect(now(game).presentation).toEqual(presentation);

    expect((await play(game, true)).presentation).toEqual(presentation);
  });

  it('carries an empty presentation, every look the default, when the mode declares none', async () => {
    const { game } = await start(pick);
    expect(now(game).presentation).toEqual({});
  });
});

describe('the Rounds a Game Mode builds', () => {
  const gridOf = (of: readonly Word[], definitionOrder: readonly number[]): RoundContent => ({
    form: 'pairs',
    prompt: '',
    pairs: of.map((entry) => ({
      entry,
      word: option(entry.lemma),
      definition: entry.primaryDefinition,
      sheet: sheetOf(entry.lemma),
    })),
    wordOrder: of.map((_, place) => place),
    definitionOrder,
  });
  const sheet = sheetOf('');

  it.each<{ form: string; flaw: string; round: RoundContent }>([
    {
      form: 'pick',
      flaw: 'of three options',
      round: {
        form: 'pick',
        prompt: '',
        options: [option('a'), option('b'), option('c')],
        keys: ['a', 'b', 'c'],
        correct: 0,
        sheet,
      },
    },
    {
      form: 'pick',
      flaw: 'with no key for each option',
      round: {
        form: 'pick',
        prompt: '',
        options: [option('a'), option('b'), option('c'), option('d')],
        keys: ['a', 'b', 'c'],
        correct: 0,
        sheet,
      },
    },
    {
      form: 'pick',
      flaw: 'whose right option it has not',
      round: {
        form: 'pick',
        prompt: '',
        options: [option('a'), option('b'), option('c'), option('d')],
        keys: ['a', 'b', 'c', 'd'],
        correct: 4,
        sheet,
      },
    },
    {
      form: 'vowel',
      flaw: 'with no vowel stressed',
      round: { form: 'vowel', prompt: '', vowels: [0, 2], stressed: [], sheet },
    },
    {
      form: 'vowel',
      flaw: 'stressed on no vowel it shows',
      round: { form: 'vowel', prompt: '', vowels: [0, 2], stressed: [1], sheet },
    },
    {
      form: 'pairs',
      flaw: 'with a Definition shown twice',
      round: gridOf(words.slice(0, 4), [0, 0, 1, 2]),
    },
    {
      form: 'pairs',
      flaw: 'of five pairs',
      round: gridOf(words.slice(0, 5), [4, 3, 2, 1, 0]),
    },
    {
      form: 'chips',
      flaw: 'with no chips',
      round: { form: 'chips', chipKind: 'letter', prompt: '', chips: [], expected: [], sheet },
    },
    {
      form: 'chips',
      flaw: 'whose chips make another text',
      round: {
        form: 'chips',
        chipKind: 'letter',
        prompt: '',
        chips: ['a', 'b'],
        expected: ['a', 'c'],
        sheet,
      },
    },
    {
      form: 'typed',
      flaw: 'with no text to type',
      round: { form: 'typed', prompt: '', expected: '', sheet },
    },
  ])('starts no Game when the mode builds a «$form» Round $flaw', async ({ form, round }) => {
    const { game } = await open(mode(() => round));

    await expect(game.start('test')).rejects.toThrow(
      `The Game Mode «test» built a «${form}» Round without one right answer`,
    );
    expect(game.state.current).toBeUndefined();
  });

  it('starts no Game when the mode builds a pairs grid of more Rounds than are left', async () => {
    const { game } = await open(
      mode(() => gridOf(words.slice(0, 4), [3, 2, 1, 0]), { roundLimit: 2 }),
    );

    await expect(game.start('test')).rejects.toThrow(
      'The Game Mode «test» built more than the 2 Rounds left',
    );
    expect(game.state.current).toBeUndefined();
  });
});

describe('a hold of the Game, while a sheet or a question shows over it', () => {
  const timed: Partial<GameMode> = {
    lives: 'none',
    roundLimit: 'none',
    timeLimit: 20_000,
    movesOn: true,
  };

  it('keeps an answered Round from moving on until it is released, however long past its delay', async () => {
    const { game, advance } = await start(pick);
    await game.answer(pickAnswer(true));
    const release = game.hold();

    await advance(60_000);
    expect(now(game)).toMatchObject({ status: 'answered', roundsPassed: 0 });
    release();
    await advance(0);

    expect(now(game)).toMatchObject({ status: 'playing', roundsPassed: 1 });
  });

  it('moves on by the delay alone when released before it has passed', async () => {
    const { game, advance } = await start(pick);
    await game.answer(pickAnswer(true));
    game.hold()();

    await advance(949);
    expect(now(game).status).toBe('answered');
    await advance(1);

    expect(now(game).status).toBe('playing');
  });

  it('holds the move on of a Round answered while held', async () => {
    const { game, advance } = await start(pick);
    const release = game.hold();
    await game.answer(pickAnswer(true));

    await advance(5000);
    expect(now(game).status).toBe('answered');
    release();
    await advance(0);

    expect(now(game)).toMatchObject({ status: 'playing', roundsPassed: 1 });
  });

  it('stops the clock of a timed Game in play while held and runs it again on release', async () => {
    const { game, advance } = await start(pick, timed);
    await advance(1000);
    const release = game.hold();
    await advance(0);

    expect(now(game).time).toEqual({ left: 19_000, endsAt: undefined });
    await advance(60_000);
    expect(now(game)).toMatchObject({ status: 'playing', time: { left: 19_000 } });
    release();
    await advance(0);

    expect(now(game).time?.endsAt).toBeInstanceOf(Date);
    await advance(18_999);
    expect(now(game).status).toBe('playing');
    await advance(1);
    expect(now(game).status).toBe('time-up');
  });

  it('keeps the clock of a timed Game stopped and its answered Round shown until released, then moves on and runs it', async () => {
    const { game, advance } = await start(pick, timed);
    await advance(1000);
    await game.answer(pickAnswer(false));
    const release = game.hold();

    await advance(10_000);
    expect(now(game)).toMatchObject({
      status: 'answered',
      time: { left: 19_000, endsAt: undefined },
    });
    release();
    await advance(0);

    expect(now(game)).toMatchObject({ status: 'playing', roundsPassed: 1, time: { left: 19_000 } });
    expect(now(game).time?.endsAt).toBeInstanceOf(Date);
  });

  it('holds until every hold is released, a second release of one changing nothing', async () => {
    const { game, advance } = await start(pick, timed);
    const first = game.hold();
    const second = game.hold();

    first();
    first();
    await advance(5000);
    expect(now(game).time).toEqual({ left: 20_000, endsAt: undefined });
    second();
    await advance(0);

    expect(now(game).time?.endsAt).toBeInstanceOf(Date);
  });

  it('keeps the clock stopped on release while the app is in the background, until it comes back', async () => {
    const { game, advance } = await start(pick, timed);
    const release = game.hold();
    await game.pause();

    release();
    await advance(5000);
    expect(now(game).time).toEqual({ left: 20_000, endsAt: undefined });
    await game.resume();

    expect(now(game).time?.endsAt).toBeInstanceOf(Date);
  });

  it('runs no clock on resume from the background while held', async () => {
    const { game, advance } = await start(pick, timed);
    const release = game.hold();
    await game.pause();

    await game.resume();
    await advance(5000);
    expect(now(game).time).toEqual({ left: 20_000, endsAt: undefined });
    release();
    await advance(0);

    expect(now(game).time?.endsAt).toBeInstanceOf(Date);
  });
});

describe('the clock of a Game with a time limit', () => {
  const timed: Partial<GameMode> = {
    lives: 'none',
    roundLimit: 'none',
    timeLimit: 20_000,
    movesOn: true,
  };

  it('pauses once: a second pause and a resume of a running clock change nothing', async () => {
    const { game } = await start(pick, timed);
    await noMove(game, () => game.resume());

    await game.pause();

    expect(now(game).time).toEqual({ left: 20_000, endsAt: undefined });
    await noMove(game, () => game.pause());
  });

  it('takes an answer while paused', async () => {
    const { game } = await start(pick, timed);
    await game.pause();

    expect(await answer(game, pickAnswer(true))).toMatchObject({ status: 'answered' });
    expect(now(game).played).toHaveLength(1);
  });

  it('pauses and resumes nothing in a Game with no time limit', async () => {
    const { game } = await start(pick);

    await noMove(game, () => game.pause());
    await noMove(game, () => game.resume());
  });

  it('resumes no Game that ended while paused', async () => {
    const { game, advance } = await start(pick, { ...timed, lives: 1 });
    await game.pause();
    await game.answer(pickAnswer(false));
    await advance(3000);
    expect(now(game)).toMatchObject({ status: 'lost', time: { endsAt: undefined } });

    await noMove(game, () => game.resume());
  });

  it('pauses no Game that ended before its time ran out', async () => {
    const { game, advance } = await start(pick, { ...timed, lives: 1 });
    await game.answer(pickAnswer(false));
    await advance(3000);
    expect(now(game).status).toBe('lost');

    await noMove(game, () => game.pause());
  });

  it('moves on from nothing before a Game starts', async () => {
    const { game } = await open(mode(pick));

    await game.next();
    await game.pause();
    await game.resume();

    expect(game.state.current).toBeUndefined();
  });
});

describe('the edges of a Game in play', () => {
  const timed: Partial<GameMode> = {
    lives: 'none',
    roundLimit: 'none',
    timeLimit: 20_000,
    movesOn: true,
  };

  it('refuses to start a mode that is not on offer', async () => {
    const { game } = await open(mode(pick));

    await expect(game.start('no-such-mode')).rejects.toThrow(
      'No Game Mode «no-such-mode» is on offer',
    );
    expect(game.state.current).toBeUndefined();
  });

  it('reads a time limit the mode works out from the Edition at the start', async () => {
    const { game } = await start(pick, { ...timed, timeLimit: () => 12_000 });

    expect(now(game)).toMatchObject({ timeLimit: 12_000, time: { left: 12_000 } });
  });

  it('ends a timed Game with no schedule on its first answer once its time is up', async () => {
    const { game, advance } = await start(pick, timed, undefined, { scheduled: false });

    await advance(20_000);

    expect(await answer(game, pickAnswer(true))).toMatchObject({ status: 'time-up' });
  });

  it('stays won when the time of a timed Game won before it ran out runs out', async () => {
    const { game, advance, awarded } = await start(pick, { ...timed, roundLimit: 1 });
    await game.answer(pickAnswer(true));
    await advance(550);
    expect(now(game).status).toBe('won');

    await advance(30_000);

    expect(now(game).status).toBe('won');
    expect(awarded.filter((source) => source === 'game-finished')).toHaveLength(1);
  });

  it('counts the XP of each Game on its own, the Round that ends it included', async () => {
    const { game } = await start(pick, { roundLimit: 2, movesOn: true }, undefined, {
      roundXp: 10,
      scheduled: false,
    });
    await game.answer(pickAnswer(true));
    await game.answer(pickAnswer(true));
    expect(now(game)).toMatchObject({ status: 'won', end: { xp: 20 } });

    await game.start('test');
    await game.answer(pickAnswer(true));
    await game.answer(pickAnswer(true));

    expect(now(game)).toMatchObject({ status: 'won', end: { xp: 20 } });
  });

  it('ends on a later answer in a mode that moves on when the write of its end failed', async () => {
    let failing = true;
    const { game } = await start(pick, { roundLimit: 1, movesOn: true }, undefined, {
      scheduled: false,
      write: () => (failing ? Promise.reject(new Error('The disk is full')) : Promise.resolve()),
    });
    await expect(game.answer(pickAnswer(true))).rejects.toThrow('The disk is full');
    expect(now(game).status).toBe('playing');
    failing = false;

    expect(await answer(game, pickAnswer(true))).toMatchObject({ status: 'won' });
  });

  it('stays left when the Game is left while the write of its end is under way', async () => {
    let written: () => void = () => undefined;
    const { game } = await start(pick, { roundLimit: 1 }, undefined, {
      scheduled: false,
      write: () =>
        new Promise<void>((resolve) => {
          written = resolve;
        }),
    });
    await game.answer(pickAnswer(true));
    const ending = game.next();
    await Promise.resolve();

    game.leave();
    written();
    await ending;

    expect(game.state.current).toBeUndefined();
  });

  it('keeps a wrong answer until «Далі» though the Round before it was due to move on', async () => {
    const { game, advance } = await start(pick);
    await game.answer(pickAnswer(true));
    await game.next();
    await game.answer(pickAnswer(false));

    await advance(5000);

    expect(now(game)).toMatchObject({ status: 'answered', roundsPassed: 1, round: { number: 2 } });
  });

  it('moves on from an answer by its own delay, not waiting for what an earlier answer waited for', async () => {
    const { game, advance } = await start(pick, timed);
    await game.answer(pickAnswer(false));
    game.waitFor(new Promise(() => undefined));
    await game.next();
    await game.answer(pickAnswer(true));

    await advance(550);

    expect(now(game)).toMatchObject({ status: 'playing', roundsPassed: 2 });
  });

  it('shows the Game over and ends the Game once when a letter is opened while the time-up is written', async () => {
    const typed: Build = (of) => ({
      form: 'typed',
      prompt: of.primaryDefinition,
      expected: of.lemma,
      blanks: { inPlace: [] },
      sheet: sheetOf(of.lemma),
    });
    let holding = false;
    let release: (() => void) | undefined;
    let writing: (() => void) | undefined;
    const written = new Promise<void>((resolve) => (writing = resolve));
    const write = () => {
      if (!holding) return Promise.resolve();
      holding = false;
      writing?.();
      return new Promise<void>((resolve) => (release = resolve));
    };
    const { game, advance, awarded } = await start(typed, timed, undefined, { write });

    holding = true;
    const ran = advance(20_000);
    await written;
    game.openLetter();
    release?.();
    await ran;
    expect(now(game)).toMatchObject({ status: 'time-up' });
    await game.answer({ form: 'typed', text: 'nothing' });

    expect(now(game)).toMatchObject({ status: 'time-up' });
    expect(awarded.filter((source) => source === 'game-finished')).toHaveLength(1);
  });

  it('opens no letter before a Game starts', async () => {
    const { game } = await open(mode(pick));

    game.openLetter();

    expect(game.state.current).toBeUndefined();
  });

  it('builds the Rounds anew from the eligible Entries of its own mode among others', async () => {
    const idioms = mode(pick, { id: 'idioms', entryKind: 'idiom' });
    const { game, eligibleNow } = await start(pick, {}, undefined, { others: [idioms] });
    await game.answer(pickAnswer(true));

    await eligibleNow({ entries: words.slice(20) });

    expect((await next(game)).round.prompt).toBe(wordAt(20).primaryDefinition);
  });

  it('changes nothing in a Game over when the eligible Entries change', async () => {
    const { game, eligibleNow } = await start(pick, { roundLimit: 1 }, undefined, {
      scheduled: false,
    });
    await play(game, true);
    expect(now(game).status).toBe('won');

    await noMove(game, () => eligibleNow({ entries: words.slice(20) }));
  });
});

describe('the rarity of a Game', () => {
  /** Twenty Words of each rarity, the rarest first in the Language Pack. */
  const rarities = [5, 4, 3, 2, 1] as const;
  const byRarity = rarities.flatMap((rarity) =>
    Array.from({ length: 20 }, (_, index) =>
      word(`w_rare${String(rarity)}n${String(index + 1).padStart(2, '0')}`, { rarity }),
    ),
  );
  const ofRarity = (rarity: number) => byRarity.filter((entry) => entry.rarity === rarity);

  /** The rarity of the Word each Round of the Game asks, in order. */
  async function raritiesAsked(options: OpenOptions, eligible = byRarity) {
    const { game } = await start(pick, {}, eligible, options);
    const { rounds } = await playOut(game);
    return rounds.map(
      ({ prompt }) =>
        eligible.find(({ primaryDefinition }) => primaryDefinition === prompt)?.rarity ?? 0,
    );
  }

  it('asks Words of rarity 1 and 2 first, then up to 3, then rarer ones too', async () => {
    const asked = await raritiesAsked({ level: 5 });

    expect(asked).toHaveLength(GAME_ROUNDS);
    expect(Math.max(...asked.slice(0, 5))).toBeLessThanOrEqual(2);
    expect(Math.max(...asked.slice(5, 10))).toBe(3);
    expect(Math.max(...asked.slice(10))).toBe(5);
  });

  it('asks at most two Words of rarity 4 or 5 in the last third, and no other rarer than 3', async () => {
    const rare = (asked: readonly number[]) => asked.filter((rarity) => rarity > 3);

    const asked = await raritiesAsked({ level: 5 });
    expect(rare(asked.slice(0, 10))).toEqual([]);
    expect(rare(asked.slice(10))).toHaveLength(2);

    const weak = ofRarity(5).slice(0, 5);
    const weakAsked = await raritiesAsked({ level: 9, weak });
    expect(rare(weakAsked.slice(0, 10))).toEqual([]);
    expect(rare(weakAsked.slice(10))).toHaveLength(2);
  });

  it('asks a Word of rarity 5 only at its last Round, and rarity 4 at the rare Round before it', async () => {
    const asked = await raritiesAsked({ level: 9 });

    expect(asked[11]).toBe(4);
    expect(asked.slice(0, 14)).not.toContain(5);
    expect(asked[14]).toBe(5);

    const weakAsked = await raritiesAsked({ level: 9, weak: ofRarity(5).slice(0, 5) });
    expect(weakAsked.filter((rarity) => rarity === 5)).toHaveLength(1);
  });

  it('asks no more rare Words for each five Rounds of a Game that goes on past its plan', async () => {
    const { game } = await start(pick, { roundLimit: 'none' }, byRarity, { level: 9 });
    const asked: number[] = [];
    for (let current = now(game); asked.length < 25; current = await play(game, true)) {
      const { prompt } = current.round;
      asked.push(
        byRarity.find(({ primaryDefinition }) => primaryDefinition === prompt)?.rarity ?? 0,
      );
    }

    for (const from of [10, 15, 20]) {
      expect(asked.slice(from, from + 5).filter((rarity) => rarity > 3)).toHaveLength(2);
    }
    expect(asked.filter((rarity) => rarity === 5)).toHaveLength(1);
  });

  it('asks a reader below Level 5 no Word of rarity 4 or 5', async () => {
    const asked = await raritiesAsked({ level: 4 });

    expect(asked).toHaveLength(GAME_ROUNDS);
    expect(Math.max(...asked)).toBe(3);
  });

  it('keeps the ramp over a History of rare Words and over the Words the reader is weak on', async () => {
    const met = [...ofRarity(5), ...ofRarity(4)];
    const weak = [...ofRarity(5).slice(0, 5), ...ofRarity(2).slice(0, 1)];

    const newcomer = await raritiesAsked({ level: 0, met, weak });
    expect(Math.max(...newcomer.slice(0, 5))).toBeLessThanOrEqual(2);
    expect(Math.max(...newcomer)).toBe(3);

    const reader = await raritiesAsked({ level: 9, met, weak });
    expect(Math.max(...reader.slice(0, 5))).toBeLessThanOrEqual(2);
    expect(reader.slice(10)).toContain(5);
  });

  it('asks the weak Words within the wanted rarity, up to 5, before the last third', async () => {
    const weak = ofRarity(2).slice(0, 5);
    const { game } = await start(pick, {}, byRarity, { level: 0, weak });
    const { rounds } = await playOut(game);

    const asked = rounds.map(({ prompt }) => prompt);
    expect(asked).toEqual(expect.arrayContaining(definitionsOf(weak)));
  });

  it('keeps the first pairs grid to rarity 1 and 2, though rarer Words share the part of speech', async () => {
    const [first, ...easy] = [...ofRarity(1), ...ofRarity(2)];
    if (first === undefined) throw new Error('No Word');
    const eligible = [
      { ...first, partOfSpeech: 'verb' as const },
      ...easy,
      ...ofRarity(3).map((entry) => ({ ...entry, partOfSpeech: 'verb' as const })),
    ];
    const { game } = await open(pairsMode, eligible, {
      level: 9,
      edition: testEdition({ isFeatureEnabled: () => true }),
    });
    await game.start('pairs');

    const { round } = now(game);
    if (round.form !== 'pairs') throw new Error('Not a pairs grid');
    const lemmas = round.words.map(({ shown: { text } }) =>
      text.normalize('NFD').replace(/\u0301/gu, ''),
    );
    expect(lemmas).toHaveLength(4);
    expect(lemmas.every((lemma) => /^rare[12]/u.test(lemma))).toBe(true);
  });

  it('fills the first pairs grids with the easy weak Words of a list before its rare ones', async () => {
    const weak = ofRarity(1).slice(0, 10);
    const { game } = await open(pairsMode, [...ofRarity(5).slice(0, 5), ...weak], {
      level: 0,
      weak,
      edition: testEdition({ isFeatureEnabled: () => true }),
    });
    await game.start('pairs');

    const { round } = now(game);
    if (round.form !== 'pairs') throw new Error('Not a pairs grid');
    expect(round.words).toHaveLength(4);
    expect(round.words.every(({ shown: { text } }) => /1n\d\d$/u.test(text))).toBe(true);
  });

  it('keeps the kinds taking turns while one has too few Entries of the wanted rarity', async () => {
    const corrections = Array.from({ length: 20 }, (_, index) =>
      correction(`c_${String(index)}`, { rarity: index < 2 ? 2 : 3 }),
    );
    const kinds: string[] = [];
    const { game } = await open(
      {
        ...mode(pick),
        alsoAsks: ['correction'],
        takesTurns: true,
        buildRound(input) {
          const [stand] = ofRarity(1);
          if (stand === undefined) return undefined;
          return pick(input.answer.kind === 'word' ? input.answer : stand, input);
        },
      },
      [...byRarity, ...corrections],
      { level: 9 },
    );
    await game.start('test');
    let current = now(game);
    while (current.status === 'playing') {
      kinds.push(current.round.entryKind);
      current = await play(game, true);
    }

    // Two Corrections of rarity 2 for the first third; from the second the kinds take turns again, none catching up in a block.
    expect(kinds.slice(0, 4)).toEqual(['word', 'correction', 'word', 'correction']);
    expect(kinds.slice(5, 15).join(' ')).not.toMatch(/(\w+) \1/u);
  });

  it('asks every easy Word of a list before a rare one, weak ones past their five Rounds too', async () => {
    const weak = ofRarity(1).slice(0, 10);
    const list = [...ofRarity(5).slice(0, 5), ...weak];

    expect(await raritiesAsked({ level: 0, weak }, list)).toEqual([
      ...Array.from({ length: 10 }, () => 1),
      ...Array.from({ length: 5 }, () => 5),
    ]);
  });

  it('still fills a Game for a newcomer whose Words are all rare', async () => {
    const rare = [...ofRarity(5), ...ofRarity(4)];

    const asked = await raritiesAsked({ level: 0 }, rare);

    expect(asked).toHaveLength(GAME_ROUNDS);
    expect(Math.max(...asked.slice(0, 5))).toBe(4);
  });
});
