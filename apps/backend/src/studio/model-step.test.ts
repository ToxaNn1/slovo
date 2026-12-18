import {
  FreestyleRequestSchema,
  FreestyleSchema,
  GenerationRequestSchema,
  GenerationSchema,
} from '@slovo/contracts/studio';
import { describe, expect, it, vi } from 'vitest';

import {
  studioFreestyles,
  studioGenerations,
  studioModelCalls,
  studioOwnerAlerts,
  studioSettings,
} from '../database/schema';
import { testApp } from '../test-support';
import { studio as studioDoor } from './auth/studio-test-support';
import { costUsd } from './generation/pricing';
import { createStudioLimits } from './limits/studio-limits';
import { createModelSteps, type PaidStep, type Read } from './model-step';
import {
  StoppedAnswer,
  type ScenarioAnswer,
  type ScenarioAsk,
  type TokenUsage,
} from './studio-ports';

const USAGE: TokenUsage = { input: 2000, output: 6000, cacheRead: 1000, cacheWrite: 0 };
const NOON = new Date('2026-11-29T10:00:00Z');
const FAILED = 'Claude не відповів. Спробуй ще раз за хвилину.';

const askOf = (prompt: string): ScenarioAsk => ({ system: 'system', prompt, images: [] });
const answer = (text: string): ScenarioAnswer => ({ text, usage: USAGE });

/** A reply is taken when it is a number; otherwise the step asks to fix it. */
const number = (text: string): Read<number> => {
  const value = Number(text);
  return Number.isInteger(value)
    ? { ok: true, value }
    : { ok: false, problem: `not a number: ${text}`, repair: askOf(`fix ${text}`) };
};

/** The studio's steps over the test file's database, with a clean spend. */
async function stepsOf() {
  vi.setSystemTime(NOON);
  const backend = testApp({ studio: {} });
  const { db } = backend.database;
  await db.delete(studioModelCalls);
  await db.delete(studioFreestyles);
  await db.delete(studioGenerations);
  await db.delete(studioOwnerAlerts);
  await db.delete(studioSettings);
  const { writer, messenger } = backend.studioPorts;
  const made = createModelSteps({
    database: backend.database,
    clock: { now: () => new Date() },
    writer,
    limits: createStudioLimits({
      database: backend.database,
      clock: { now: () => new Date() },
      messenger,
    }),
  });
  const logged = () => db.select().from(studioModelCalls);
  return { backend, db, writer, messenger, studio: made, logged };
}

/** A «Пост» pick: no row of its own, one ask that may be repaired once. */
const pick = (overrides: Partial<PaidStep<string, unknown, unknown>> = {}) =>
  ({
    kind: 'post-pick',
    begin: () => Promise.resolve('picked'),
    calls: () => undefined,
    work: (_owner, model) => model.ask(askOf('pick'), number, 2),
    end: (_owner, worked, spent) => Promise.resolve({ worked, spent }),
    ...overrides,
  }) satisfies PaidStep<string, unknown, unknown>;

describe('a paid model step', () => {
  it('asks, logs the call with its cost and hands the answer and its cost to the end', async () => {
    const { writer, studio: steps, logged } = await stepsOf();
    writer.answer(answer('7'));

    const done = await steps.inRequest(pick());

    expect(done).toEqual({
      kind: 'ended',
      owner: 'picked',
      ended: {
        worked: { kind: 'answered', value: 7, repaired: false, usage: USAGE },
        spent: { usage: USAGE, costUsd: costUsd(USAGE) },
      },
    });
    const [call] = await logged();
    expect(call).toMatchObject({
      at: NOON,
      kind: 'post-pick',
      inputTokens: 2000,
      outputTokens: 6000,
      cacheReadTokens: 1000,
      costUsd: costUsd(USAGE),
    });
  });

  it('asks once more with the repair, then gives up with the last problem, every token counted', async () => {
    const { writer, studio: steps, logged } = await stepsOf();
    writer.answer(answer('seven'));
    writer.answer(answer('7'));
    const repaired = await steps.inRequest(pick());
    expect(writer.asks.map((ask) => ask.prompt)).toEqual(['pick', 'fix seven']);
    expect(repaired).toMatchObject({ ended: { worked: { value: 7, repaired: true } } });

    writer.answer(answer('one'));
    writer.answer(answer('two'));
    const malformed = await steps.inRequest(pick());
    const twice = { input: 4000, output: 12_000, cacheRead: 2000, cacheWrite: 0 };
    expect(malformed).toMatchObject({
      ended: {
        worked: { kind: 'malformed', problem: 'not a number: two', usage: twice },
        spent: { usage: twice, costUsd: 2 * costUsd(USAGE) },
      },
    });
    expect((await logged()).map((call) => call.costUsd)).toEqual([
      2 * costUsd(USAGE),
      2 * costUsd(USAGE),
    ]);
  });

  it('logs a failed call, and the tokens of an answer the model cut off, which are paid for', async () => {
    const { writer, studio: steps, logged } = await stepsOf();
    writer.answer(new Error('overloaded'));
    expect(await steps.inRequest(pick())).toMatchObject({
      ended: { worked: { kind: 'failed' }, spent: { costUsd: 0 } },
    });
    writer.answer(new StoppedAnswer('max_tokens', USAGE));
    expect(await steps.inRequest(pick())).toMatchObject({
      ended: { worked: { kind: 'failed', usage: USAGE }, spent: { costUsd: costUsd(USAGE) } },
    });
    // Both count against the day, the unpaid one too.
    expect((await logged()).map((call) => call.costUsd)).toEqual([0, costUsd(USAGE)]);
  });

  it('logs an extra call, such as a self-review, only when it was paid for', async () => {
    const { writer, studio: steps, logged } = await stepsOf();
    writer.answer(new Error('overloaded'));
    writer.answer(answer('looked'));
    const extras = await steps.inRequest(
      pick({
        work: async (_owner, model) => [
          await model.extra(askOf('review')),
          await model.extra(askOf('review')),
        ],
      }),
    );
    expect(extras).toMatchObject({
      ended: {
        worked: [
          { ok: false, reason: 'overloaded' },
          { ok: true, text: 'looked' },
        ],
        spent: { usage: USAGE },
      },
    });
    expect(await logged()).toHaveLength(1);
  });

  it('is refused past the day cap before it stores anything or calls the model, and the owner is told once', async () => {
    const { db, writer, messenger, studio: steps } = await stepsOf();
    await db.insert(studioSettings).values({ id: 1, dailyGenerations: 1 });
    writer.answer(answer('1'));
    await steps.inRequest(pick());
    const begin = vi.fn(() => Promise.resolve('picked'));

    const refused = await steps.inRequest(pick({ begin }));
    expect(await steps.inBackground(pick({ begin }), () => Promise.resolve())).toEqual(refused);

    expect(refused).toEqual({
      kind: 'refused',
      refusal: {
        code: 'DAILY_LIMIT',
        message:
          'На сьогодні генерації скінчились: ліміт дня вичерпано. Завтра лічильник почнеться знову.',
      },
    });
    expect(begin).not.toHaveBeenCalled();
    expect(writer.asks).toHaveLength(1);
    expect(messenger.ownerMessages).toHaveLength(1);
  });

  it('is refused past the month budget with the month’s wording', async () => {
    const { db, studio: steps } = await stepsOf();
    await db.insert(studioSettings).values({ id: 1, monthlyUsd: 0 });
    expect(await steps.inRequest(pick())).toEqual({
      kind: 'refused',
      refusal: {
        code: 'MONTHLY_BUDGET',
        message: 'Бюджет місяця вичерпано: нові генерації стануть доступні наступного місяця.',
      },
    });
  });

  it('calls no model when another call took the row first', async () => {
    const { writer, studio: steps, logged } = await stepsOf();
    const taken = pick({ begin: () => Promise.resolve(undefined) });
    expect(await steps.inRequest(taken)).toEqual({ kind: 'taken' });
    expect(await steps.inBackground(taken, () => Promise.resolve())).toEqual({ kind: 'taken' });
    expect(writer.asks).toHaveLength(0);
    expect(await logged()).toHaveLength(0);
  });
});

describe('a paid model step in the background', () => {
  it('begins before the model answers and ends once it has', async () => {
    const { writer, studio: steps, logged } = await stepsOf();
    const release: { answer?: () => void } = {};
    const answered = new Promise<void>((resolve) => {
      release.answer = resolve;
    });
    const end = vi.fn(() => Promise.resolve());
    writer.answer(answer('3'));

    const begun = await steps.inBackground(
      pick({
        work: async (_owner, model) => {
          await answered;
          return model.ask(askOf('pick'), number, 1);
        },
        end,
      }),
      () => Promise.resolve(),
    );
    expect(begun).toEqual({ kind: 'begun', owner: 'picked' });
    expect(end).not.toHaveBeenCalled();

    release.answer?.();
    await steps.idle();
    expect(end).toHaveBeenCalledWith(
      'picked',
      { kind: 'answered', value: 3, repaired: false, usage: USAGE },
      { usage: USAGE, costUsd: costUsd(USAGE) },
    );
    expect(await logged()).toHaveLength(1);
  });

  it('ends a step whose work broke unexpectedly as it says it crashed, never left generating', async () => {
    const { studio: steps } = await stepsOf();
    const crashed = vi.fn(() => Promise.resolve());
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await steps.inBackground(pick({ work: () => Promise.reject(new Error('boom')) }), crashed);
    await steps.idle();
    expect(crashed).toHaveBeenCalledWith('picked');
    expect(error).toHaveBeenCalledOnce();
  });
});

describe('the paid model steps a restart cut off', () => {
  it('are settled before the restarted studio answers: a new one fails, a rewritten one keeps its module', async () => {
    const { backend, db } = await stepsOf();
    // This process has settled what it found at boot before it answers.
    await studioDoor(backend).device();
    const request = FreestyleRequestSchema.parse({ prompt: 'кіт на даху', seconds: 12 });
    const [fresh, rewriting, ready] = await db
      .insert(studioFreestyles)
      .values([
        { createdAt: NOON, request, status: 'generating' },
        { createdAt: NOON, request, status: 'generating', module: 'old', version: 2 },
        { createdAt: NOON, request, status: 'ready', module: 'kept', version: 1 },
      ])
      .returning();
    const subject = { kind: 'word', wordId: 'uk-missing', lemma: 'листопад' } as const;
    const [generation] = await db
      .insert(studioGenerations)
      .values({
        createdAt: NOON,
        request: GenerationRequestSchema.parse({ subject }),
        wordId: 'uk-missing',
        status: 'generating',
      })
      .returning();
    if (!fresh || !rewriting || !ready || !generation) throw new Error('the rows were not stored');

    // The deploy: a new process over the same database.
    const door = studioDoor(testApp({ studio: {} }));
    const cookie = await door.device();
    const read = async (path: string): Promise<unknown> =>
      (await door.call(`/api${path}`, { cookie })).json();
    const freestyle = async (id: string) =>
      FreestyleSchema.parse(((await read(`/freestyle/${id}`)) as { freestyle: unknown }).freestyle);

    expect(await freestyle(fresh.id)).toMatchObject({ status: 'failed', error: FAILED });
    expect(await freestyle(rewriting.id)).toMatchObject({
      status: 'ready',
      module: 'old',
      version: 2,
      error: FAILED,
    });
    expect(await freestyle(ready.id)).toMatchObject({
      status: 'ready',
      module: 'kept',
      error: null,
    });
    expect(GenerationSchema.parse(await read(`/generations/${generation.id}`))).toMatchObject({
      status: 'failed',
      error: FAILED,
    });
  });
});
