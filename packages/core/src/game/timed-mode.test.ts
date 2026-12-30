import { describe, expect, it, vi } from 'vitest';

import type { Word } from '@slovo/contracts';

import {
  buildGameReview,
  openComposition,
  type AnalyticsPort,
  type Composition,
  type CurrentGame,
  type Round,
  type Schedule,
} from '../index';
import { createMemoryContentPort } from '../testing';
import { answerOutcome, gameEndOutcome } from './game';
import {
  analyticsInto,
  fakeClock,
  optionsOf,
  seededRandom,
  testEdition,
  word,
} from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

/** A Word with an Example that holds its Lemma, which «Вгадай слово» would ask with a gap in Rounds 6–10. */
const wordOf = (index: number, categoryId = 'test'): Word => {
  const lemma = `word${String(index).padStart(2, '0')}`;
  return word(`w_${lemma}`, { categoryId, examples: [{ text: `They said ${lemma} here.` }] });
};

const allWords = Array.from({ length: 24 }, (_, index) => wordOf(index + 1));

/**
 * The clock of the test and a schedule that runs what is due as the test
 * moves the clock on, each run in the order it is due.
 */
function handTime() {
  const time = fakeClock();
  let waiting: { at: number; run: () => void }[] = [];
  const schedule: Schedule = (run, delay) => {
    const timer = { at: time.clock.now().getTime() + delay, run };
    waiting.push(timer);
    return () => {
      waiting = waiting.filter((other) => other !== timer);
    };
  };
  return {
    clock: time.clock,
    schedule,
    /** Moves the clock on and runs what is due by then. */
    advance(ms: number): void {
      time.advance(ms);
      const now = time.clock.now().getTime();
      const due = waiting.filter(({ at }) => at <= now).sort((one, other) => one.at - other.at);
      waiting = waiting.filter((timer) => !due.includes(timer));
      for (const { run } of due) run();
    },
    /** Moves the clock on and runs nothing, as when the schedule is late. */
    moveClock: (ms: number) => {
      time.advance(ms);
    },
  };
}

/** The Core composition of one app run, every Feature Switch on but the answer banner and those turned off. */
/** The hand clock each composition of the test runs on. */
const clocks = new WeakMap<Composition, ReturnType<typeof handTime>>();

/** The countdown before a Game of «На час», in milliseconds. */
const COUNTDOWN = 3_000;

/**
 * Starts a Game of «На час» and lets its countdown pass, so its first Round
 * shows and its clock runs.
 */
async function begin(app: Composition): Promise<void> {
  await app.game.start('timed');
  clocks.get(app)?.advance(COUNTDOWN);
  await app.game.next();
}

async function run({
  seed = 7,
  off = [],
  words = allWords,
  categoryIds = ['test'],
  time = handTime(),
  analytics,
}: {
  seed?: number;
  off?: readonly string[];
  words?: readonly Word[];
  categoryIds?: readonly string[];
  time?: ReturnType<typeof handTime>;
  analytics?: AnalyticsPort;
} = {}): Promise<Composition> {
  const app = await openComposition({
    content: createMemoryContentPort({ words: [...words] }),
    edition: testEdition({
      isFeatureEnabled: (feature) => !off.includes(feature),
      userSettingDefaults: { mix: { categoryIds: [...categoryIds] } },
    }),
    userState: await openUserState({ port: createMemoryUserStatePort(new Map()) }),
    clock: time.clock,
    schedule: time.schedule,
    random: seededRandom(seed),
    ...(analytics === undefined ? {} : { analytics: analyticsInto(analytics) }),
  });
  clocks.set(app, time);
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

const timedOffer = (app: Composition) =>
  app.game.state.modes.find(({ modeId }) => modeId === 'timed');

/** The Word the Round asks about, by its Definition. */
function askedOf({ prompt }: Round): Word {
  const asked = allWords.find((each) => each.primaryDefinition === prompt);
  if (asked === undefined) throw new Error(`No Word asks «${prompt}»`);
  return asked;
}

// A Word's option carries its Stress mark.
const rightOf = (round: Round) =>
  optionsOf(round).findIndex(({ text }) => text.replace('́', '') === askedOf(round).lemma);

const wrongOf = (round: Round) => (rightOf(round) + 1) % optionsOf(round).length;

/**
 * Lets the play time pass, then waits for the Game to settle: «Далі» does
 * nothing in a Game that moves on, but waits its turn behind its end.
 */
async function pass(app: Composition, time: ReturnType<typeof handTime>, ms: number) {
  time.advance(ms);
  await app.game.next();
}

/**
 * Answers the Round in play, right or wrong, and moves on past the answer
 * banner at once: its delays are tested in `game-play.test.ts`, and no play
 * time passes.
 */
async function pick(app: Composition, right: boolean): Promise<void> {
  const { round } = current(app);
  await app.game.answer({ form: 'pick', option: right ? rightOf(round) : wrongOf(round) });
  await app.game.next();
}

describe('«На час» on offer', () => {
  it('is offered when the Edition turns the mode on, a bare number its Best result', async () => {
    const app = await run();

    expect(timedOffer(app)).toEqual({
      modeId: 'timed',
      entryKind: 'word',
      group: 'speed',
      canStart: true,
    });
  });

  it('is off with its Feature Switch off', async () => {
    const app = await run({ off: ['gameTimed'] });

    expect(timedOffer(app)).toBeUndefined();
  });

  it("says it can't start with fewer than 15 eligible Words", async () => {
    const app = await run({ words: allWords.slice(0, 14) });

    expect(timedOffer(app)).toEqual({
      modeId: 'timed',
      entryKind: 'word',
      group: 'speed',
      canStart: false,
      refusal: 'too-few-entries',
    });

    await begin(app);

    expect(app.game.state.current).toBeUndefined();
  });

  it("can't start while the Words in the Mix are too few, and can once their Category is back", async () => {
    const words = [
      ...allWords.slice(0, 10),
      ...allWords.slice(10).map((_, at) => wordOf(at + 11, 'other')),
    ];
    const app = await run({ words, categoryIds: ['test'] });

    expect(timedOffer(app)).toMatchObject({ canStart: false, refusal: 'too-few-entries' });

    await app.mix.putBack('other');

    expect(timedOffer(app)).toMatchObject({ canStart: true });
  });
});

describe('a Game of «На час»', () => {
  it('lasts 60 seconds of play and ends `time-up` after them', async () => {
    const time = handTime();
    const app = await run({ time });
    await begin(app);

    expect(current(app)).toMatchObject({
      status: 'playing',
      timeLimit: 60_000,
      time: { left: 60_000, endsAt: new Date(time.clock.now().getTime() + 60_000) },
    });

    await pick(app, true);
    await pass(app, time, 59_999);

    expect(current(app).status).toBe('playing');

    await pass(app, time, 1);

    expect(current(app)).toMatchObject({ status: 'time-up', time: { left: 0, endsAt: undefined } });
    expect(app.game.state.current?.end).toMatchObject({ kind: 'time-up', right: 1, played: 1 });
  });

  it('has no Lives and asks Definition picks of Words', async () => {
    const time = handTime();
    const app = await run({ time });
    await begin(app);

    expect(current(app)).toMatchObject({
      lives: undefined,
      status: 'playing',
      timeLimit: 60_000,
      time: { left: 60_000, endsAt: new Date(time.clock.now().getTime() + 60_000) },
    });
    for (let answered = 0; answered < 5; answered += 1) {
      const { round } = current(app);
      expect(round.form).toBe('pick');
      expect(round.highlight).toBeUndefined();
      expect(askedOf(round).kind).toBe('word');
      await pick(app, true);
    }

    await pass(app, time, 59_999);

    expect(current(app).status).toBe('playing');

    await pass(app, time, 1);

    expect(current(app)).toMatchObject({ status: 'time-up', time: { left: 0, endsAt: undefined } });
  });

  it('moves on at once after an answer, right or wrong, with no answer sheet to wait on', async () => {
    const app = await run();
    await begin(app);

    await pick(app, false);

    expect(current(app)).toMatchObject({
      status: 'playing',
      round: { number: 2, answer: undefined },
    });

    await pick(app, true);

    expect(current(app)).toMatchObject({
      status: 'playing',
      round: { number: 3, answer: undefined },
    });
    expect(current(app).played.map(({ right }) => right)).toEqual([false, true]);
  });

  it('asks every eligible Word again once it has asked them all', async () => {
    const app = await run();
    await begin(app);

    for (let answered = 0; answered < allWords.length + 5; answered += 1) await pick(app, true);

    expect(current(app)).toMatchObject({ status: 'playing', lives: undefined });
    const ids = current(app).played.map((round) => askedOf(round).id);
    expect(new Set(ids.slice(0, allWords.length)).size).toBe(allWords.length);
  });

  it('stops its clock while paused in the background and runs it again on resume', async () => {
    const time = handTime();
    const app = await run({ time });
    await begin(app);
    await pass(app, time, 5_000);

    await app.game.pause();

    expect(current(app).time).toEqual({ left: 55_000, endsAt: undefined });

    await pass(app, time, 5 * 60_000);

    expect(current(app)).toMatchObject({ status: 'playing', time: { left: 55_000 } });

    await app.game.resume();

    expect(current(app).time).toEqual({
      left: 55_000,
      endsAt: new Date(time.clock.now().getTime() + 55_000),
    });

    await pass(app, time, 54_999);

    expect(current(app).status).toBe('playing');

    await pass(app, time, 1);

    expect(current(app).status).toBe('time-up');
  });

  it('stops its clock while the answer banner shows, 3 seconds taken, and runs it again as the Game moves on', async () => {
    const time = handTime();
    const app = await run({ time });
    await begin(app);
    await pass(app, time, 5_000);
    const { round } = current(app);

    await app.game.answer({ form: 'pick', option: wrongOf(round) });

    expect(current(app)).toMatchObject({
      status: 'answered',
      time: { left: 52_000, endsAt: undefined },
    });

    await pass(app, time, 3_000);

    expect(current(app)).not.toHaveProperty('answered');
    expect(current(app).round.number).toBe(2);
    expect(current(app).time?.left).toBe(52_000);

    await pass(app, time, 51_999);

    expect(current(app).status).toBe('playing');

    await pass(app, time, 1);

    expect(current(app).status).toBe('time-up');
  });

  it('keeps its clock stopped when the app leaves and comes back under the answer banner', async () => {
    const time = handTime();
    const app = await run({ time });
    await begin(app);
    await pass(app, time, 5_000);
    await app.game.answer({ form: 'pick', option: wrongOf(current(app).round) });

    await app.game.pause();
    await app.game.resume();

    expect(current(app)).toMatchObject({
      status: 'answered',
      time: { left: 52_000, endsAt: undefined },
    });

    await app.game.pause();
    await pass(app, time, 60_000);

    expect(current(app)).toMatchObject({
      status: 'playing',
      round: { number: 2 },
      time: { left: 52_000, endsAt: undefined },
    });

    await app.game.resume();

    expect(current(app).time).toEqual({
      left: 52_000,
      endsAt: new Date(time.clock.now().getTime() + 52_000),
    });
  });

  it('takes no answer once its time is up, even before the schedule ends it', async () => {
    const time = handTime();
    const app = await run({ time });
    await begin(app);
    await pick(app, true);
    time.moveClock(60_000);

    await pick(app, true);

    expect(current(app)).toMatchObject({ status: 'time-up' });
    expect(current(app).played).toHaveLength(1);
    expect(app.game.state.bestResults['timed']).toBe(1);
  });

  it('takes no answer at the very instant its time runs out', async () => {
    const time = handTime();
    const app = await run({ time });
    await begin(app);
    time.moveClock(60_000);

    await pick(app, true);

    expect(current(app)).toMatchObject({ status: 'time-up', played: [] });
  });

  it('keeps the right answers as its Best result, a bare number on its offer', async () => {
    const time = handTime();
    const app = await run({ time });
    await begin(app);
    for (const right of [true, false, true, true, false, true]) await pick(app, right);
    await pass(app, time, 60_000);

    expect(app.game.state.bestResults['timed']).toBe(4);
    expect(timedOffer(app)).toEqual({
      modeId: 'timed',
      entryKind: 'word',
      group: 'speed',
      best: { result: 4 },
      canStart: true,
    });

    await begin(app);
    await pick(app, true);
    await pass(app, time, 60_000);

    expect(app.game.state.bestResults['timed']).toBe(4);
  });

  it('never counts a Game left before its end', async () => {
    const time = handTime();
    const app = await run({ time });
    await begin(app);
    for (let answered = 0; answered < 3; answered += 1) await pick(app, true);

    app.game.leave();
    await pass(app, time, 60_000);

    expect(app.game.state.current).toBeUndefined();
    expect(app.game.state.bestResults['timed']).toBeUndefined();
    expect(timedOffer(app)).toEqual({
      modeId: 'timed',
      entryKind: 'word',
      group: 'speed',
      canStart: true,
    });
  });

  // The weak Entries take places drawn at random among the first 15 Rounds.
  it('asks about the Words the reader marked «Не знаю» at places drawn among the first 15 Rounds', async () => {
    const weak = ['w_word07', 'w_word19', 'w_word23'];
    const places: number[] = [];
    for (const seed of [1, 2, 3, 4]) {
      const app = await run({ seed });
      for (const id of weak) await app.knowledge.tap(id, 'unknown');

      await begin(app);
      for (let round = 0; round < 15; round += 1) await pick(app, true);
      const asked = current(app).played.map((round) => askedOf(round).id);

      places.push(...weak.map((one) => asked.indexOf(one)));
    }

    expect(places.every((place) => place >= 0 && place < 15)).toBe(true);
    expect(places.some((place) => place >= weak.length)).toBe(true);
  });

  it('marks the Word of a wrong pick «Не знаю», moves no Review and lists it in the Game Review', async () => {
    const app = await run();
    await begin(app);
    const asked = askedOf(current(app).round);

    await pick(app, false);

    expect(app.knowledge.state.shown.get(asked.id)).toBe('unknown');
    expect(app.knowledge.state.due).toEqual([]);
    expect(buildGameReview(current(app).played)).toMatchObject([{ number: 1, right: false }]);
  });
});

// Spec #1674, «End of a Game»: «Час!» heads a time-up; spec #1880: «ВЛУЧНО!» at 60% right or more.
describe('the end of «На час»', () => {
  it('is `time-up` once its time runs out, on target with 60% of the answers right', async () => {
    const time = handTime();
    const app = await run({ time });
    await begin(app);
    for (const right of [true, false, true, false, true]) await pick(app, right);
    await pass(app, time, 60_000);

    expect(current(app).end).toMatchObject({
      kind: 'time-up',
      played: 5,
      right: 3,
      newBest: false,
      onTarget: true,
    });
  });

  it('is off target with fewer than 60% of the answers right, half of them included', async () => {
    const time = handTime();
    const app = await run({ time });
    await begin(app);
    for (const right of [true, false, true, false, true, false]) await pick(app, right);
    await pass(app, time, 60_000);

    expect(current(app).end).toMatchObject({
      kind: 'time-up',
      played: 6,
      right: 3,
      onTarget: false,
    });
  });

  it('states a win for a time-up on target, none off target, and each answer with no Life to lose', async () => {
    const time = handTime();
    const app = await run({ time });
    await begin(app);
    await pick(app, false);
    expect(answerOutcome(current(app))).toMatchObject({
      kind: 'wrong',
      sound: true,
      lifeLost: false,
    });
    await pass(app, time, 60_000);
    const missed = current(app).end;
    if (missed === undefined) throw new Error('The Game is in play');
    expect(gameEndOutcome(missed)).toBeUndefined();

    await begin(app);
    await pick(app, true);
    await pass(app, time, 60_000);
    const won = current(app).end;
    if (won === undefined) throw new Error('The Game is in play');

    expect(gameEndOutcome(won)).toEqual({ kind: 'won', of: won });
  });

  it('is off target with no answer at all', async () => {
    const time = handTime();
    const app = await run({ time });
    await begin(app);
    await pass(app, time, 60_000);

    expect(current(app).end).toMatchObject({ kind: 'time-up', played: 0, onTarget: false });
  });
});

// Owner, 25.12: a mistake takes 3 seconds of play, so blind tapping makes no record.
describe('a mistake in «На час»', () => {
  it('takes 3 seconds of play, which its answer banner says, and a right answer takes none', async () => {
    const time = handTime();
    const app = await run({ time });
    await begin(app);
    await pass(app, time, 5_000);

    await app.game.answer({ form: 'pick', option: rightOf(current(app).round) });

    expect(current(app)).toMatchObject({
      answered: { kind: 'right' },
      time: { left: 55_000, endsAt: undefined },
    });
    expect(current(app)).not.toHaveProperty('answered.timeLost');

    await app.game.next();
    await app.game.answer({ form: 'pick', option: wrongOf(current(app).round) });

    expect(current(app)).toMatchObject({
      status: 'answered',
      answered: { kind: 'wrong', timeLost: 3_000 },
      time: { left: 52_000, endsAt: undefined },
    });
  });

  it('ends a Game of blind wrong taps after 20 of them, with no time passed', async () => {
    const app = await run();
    await begin(app);

    for (let answered = 0; answered < 19; answered += 1) await pick(app, false);

    expect(current(app)).toMatchObject({ status: 'playing', time: { left: 3_000 } });

    await pick(app, false);

    expect(current(app)).toMatchObject({ status: 'time-up', time: { left: 0, endsAt: undefined } });
    expect(current(app).end).toMatchObject({ kind: 'time-up', played: 20, right: 0 });
    expect(app.game.state.bestResults['timed']).toBe(0);
  });

  it('with 3 seconds or less left, ends the Game once its answer banner is done', async () => {
    const time = handTime();
    const app = await run({ time });
    await begin(app);
    await pick(app, true);
    await pass(app, time, 58_000);

    await app.game.answer({ form: 'pick', option: wrongOf(current(app).round) });

    expect(current(app)).toMatchObject({
      status: 'answered',
      answered: { kind: 'wrong', timeLost: 3_000 },
      time: { left: 0, endsAt: undefined },
    });

    time.advance(2_999);

    expect(current(app).status).toBe('answered');

    // The banner moves on by itself: no «Далі».
    time.advance(1);
    await vi.waitFor(() => {
      expect(current(app).status).toBe('time-up');
    });

    expect(current(app)).toMatchObject({ time: { left: 0, endsAt: undefined } });
    expect(current(app).end).toMatchObject({ kind: 'time-up', played: 2, right: 1 });
    expect(app.game.state.bestResults['timed']).toBe(1);
  });

  it('takes no time in a mode with no cost of a mistake', async () => {
    const app = await run();
    await app.game.start('guess-word');

    await app.game.answer({ form: 'pick', option: wrongOf(current(app).round) });

    expect(current(app).status).toBe('answered');
    expect(current(app)).not.toHaveProperty('time');
    expect(current(app)).not.toHaveProperty('answered.timeLost');
  });
});

// Owner, 25.12: a countdown 3-2-1 before every Game of «На час», «Ще раз!» too.
describe('the countdown of «На час»', () => {
  it('counts 3 seconds before the first Round, its clock stopped and no answer taken', async () => {
    const time = handTime();
    const app = await run({ time });

    await app.game.start('timed');

    const at = time.clock.now().getTime();
    expect(current(app)).toMatchObject({
      status: 'playing',
      countdown: { left: 3_000, endsAt: new Date(at + 3_000) },
      time: { left: 60_000, endsAt: undefined },
    });

    await pick(app, true);
    await pass(app, time, 2_999);

    expect(current(app)).toMatchObject({ played: [], time: { left: 60_000, endsAt: undefined } });
    expect(current(app)).toHaveProperty('countdown');

    await pass(app, time, 1);

    expect(current(app)).not.toHaveProperty('countdown');
    expect(current(app).time).toEqual({
      left: 60_000,
      endsAt: new Date(time.clock.now().getTime() + 60_000),
    });
  });

  it('counts down again before «Ще раз!»', async () => {
    const time = handTime();
    const app = await run({ time });
    await begin(app);
    await pass(app, time, 60_000);

    await app.game.start('timed');

    expect(current(app)).toMatchObject({
      status: 'playing',
      countdown: { left: 3_000 },
      time: { left: 60_000, endsAt: undefined },
    });
  });

  it('stops in the background and runs again from what it had left on resume', async () => {
    const time = handTime();
    const app = await run({ time });
    await app.game.start('timed');
    await pass(app, time, 1_000);

    await app.game.pause();
    await pass(app, time, 10_000);

    expect(current(app)).toMatchObject({
      countdown: { left: 2_000, endsAt: undefined },
      time: { left: 60_000, endsAt: undefined },
    });

    await app.game.resume();
    await pass(app, time, 1_999);

    expect(current(app)).toMatchObject({ countdown: { left: 2_000 } });

    await pass(app, time, 1);

    expect(current(app)).not.toHaveProperty('countdown');
    expect(current(app).time?.endsAt).toEqual(new Date(time.clock.now().getTime() + 60_000));
  });

  it('stops while the Game is held and runs again once it is released', async () => {
    const time = handTime();
    const app = await run({ time });
    await app.game.start('timed');
    await pass(app, time, 1_000);

    const release = app.game.hold();
    await app.game.next();
    await pass(app, time, 10_000);

    expect(current(app)).toMatchObject({ countdown: { left: 2_000, endsAt: undefined } });

    release();
    await app.game.next();
    await pass(app, time, 2_000);

    expect(current(app)).not.toHaveProperty('countdown');
    expect(current(app).time?.left).toBe(60_000);
  });

  it('can be left, and no time up comes after', async () => {
    const time = handTime();
    const app = await run({ time });
    await app.game.start('timed');
    await pass(app, time, 1_000);

    app.game.leave();
    await pass(app, time, 70_000);

    expect(app.game.state.current).toBeUndefined();
    expect(app.game.state.bestResults['timed']).toBeUndefined();
  });

  // Review 25.12: with the countdown in it, a Game read 3 seconds longer than before it.
  it('counts into no duration the analytics get, of a Game finished, left or left under it', async () => {
    const ended: unknown[] = [];
    const time = handTime();
    const app = await run({
      time,
      analytics: {
        track: (event, properties) => {
          if (event === 'gameFinished' || event === 'gameAbandoned')
            ended.push([event, properties]);
        },
        stop: () => undefined,
      },
    });

    await begin(app);
    await pass(app, time, 60_000);
    await begin(app);
    await pass(app, time, 10_000);
    app.game.leave();
    await app.game.start('timed');
    await pass(app, time, 2_000);
    app.game.leave();
    await app.game.next();

    expect(ended).toMatchObject([
      ['gameFinished', { durationSeconds: 60 }],
      ['gameAbandoned', { durationSeconds: 10 }],
      ['gameAbandoned', { durationSeconds: 0 }],
    ]);
  });

  it('comes before no other Game Mode', async () => {
    const app = await run();

    await app.game.start('guess-word');

    expect(current(app)).not.toHaveProperty('countdown');
  });
});
