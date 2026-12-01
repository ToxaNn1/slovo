import {
  GenerationRequestSchema,
  READINGS_PER_GENERATION,
  RewriteSchema,
  ScenarioSchema,
  SCENARIOS_PER_GENERATION,
  readReadings,
  readScenarios,
  type GenerationRequest,
  type Reading,
  type Scenario,
} from '@slovo/contracts/studio';
import type { Clock } from '@slovo/server-core';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import type { z } from 'zod';

import type { Database } from '../../database/database';
import {
  contentWords,
  studioGenerations,
  studioModelCalls,
  studioRatings,
  studioReferences,
} from '../../database/schema';
import type { ScenarioAsk, StudioPorts, TokenUsage } from '../studio-ports';
import {
  ANSWERS,
  LESSONS,
  generationAsk,
  ideaAsk,
  repairAsk,
  rewriteAsk,
  type RatingLesson,
  type ReferenceImage,
} from './ask';
import { generationOf, type GenerationRow } from './generation-row';
import { referenceFrameKey } from './references';
import { NO_USAGE, addUsage, costUsd, paidUsage } from './pricing';
import { guardSpend, readSpend, type SpendRefusal } from './spend';

export interface GenerationDependencies {
  readonly database: Database;
  readonly clock: Clock;
  readonly ports: Pick<StudioPorts, 'writer' | 'messenger' | 'files'>;
}

/** The Edition whose Words the studio reads. */
const EDITION_ID = 'uk';
/** The longest Entry data put in a prompt. */
const ENTRY_CHARACTERS = 6000;

export { referenceFrameKey } from './references';

const REFUSALS: Record<SpendRefusal, string> = {
  DAILY_LIMIT:
    'На сьогодні генерації скінчились: ліміт дня вичерпано. Завтра лічильник почнеться знову.',
  MONTHLY_BUDGET: 'Бюджет місяця вичерпано: нові генерації стануть доступні наступного місяця.',
};
const MALFORMED =
  'Claude двічі відповів не за форматом, тож сценаріїв немає. Спробуй ще раз або зміни запит.';
const MODEL_FAILED = 'Claude не відповів. Спробуй ще раз за хвилину.';

type Written<T> =
  | { readonly kind: 'written'; readonly items: T[]; readonly usage: TokenUsage }
  | { readonly kind: 'malformed' | 'failed'; readonly usage: TokenUsage };

/** What a new Generation stores: its Scenarios or its Readings. */
type Made = { readonly scenarios: Scenario[] } | { readonly readings: Reading[] };

/** The reply as exactly `wanted` items, asking once more when it holds fewer. */
async function writeList<T>(
  ports: GenerationDependencies['ports'],
  ask: ScenarioAsk,
  wanted: number,
  key: keyof typeof ANSWERS,
  read: (text: string) => T[],
): Promise<Written<T>> {
  let usage = NO_USAGE;
  let next = ask;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let answer;
    try {
      answer = await ports.writer.write(next);
    } catch (cause) {
      return { kind: 'failed', usage: addUsage(usage, paidUsage(cause)) };
    }
    usage = addUsage(usage, answer.usage);
    const items = read(answer.text);
    if (items.length >= wanted) {
      return { kind: 'written', items: items.slice(0, wanted), usage };
    }
    next = repairAsk(ask, answer.text, wanted, key);
  }
  return { kind: 'malformed', usage };
}

/**
 * The studio's Generation API (spec #2242, ticket #2245): three Scenarios
 * from the model about a Word, or three Readings of a free idea that each
 * become an AI-відео; a free-text rewrite of one
 * Scenario, and what the month has cost. Every model call counts against the
 * day's Generations and the month's dollars; past either the call is refused
 * and the owner told once. Mounted behind the studio's sign-in.
 */
export function generationRoutes({ database, clock, ports }: GenerationDependencies) {
  const { db } = database;

  async function entryOf(wordId: string): Promise<string | undefined> {
    const [row] = await db
      .select({ fields: contentWords.fields })
      .from(contentWords)
      .where(
        and(
          eq(contentWords.editionId, EDITION_ID),
          eq(contentWords.id, wordId),
          eq(contentWords.retired, false),
        ),
      );
    return row === undefined ? undefined : JSON.stringify(row.fields).slice(0, ENTRY_CHARACTERS);
  }

  async function lessons(): Promise<RatingLesson[]> {
    const rows = await db
      .select({
        verdict: studioRatings.verdict,
        reason: studioRatings.reason,
        scenario: sql<Scenario | null>`${studioGenerations.scenarios} -> ${studioRatings.scenario}`,
      })
      .from(studioRatings)
      .innerJoin(studioGenerations, eq(studioGenerations.id, studioRatings.generationId))
      .orderBy(desc(studioRatings.ratedAt))
      .limit(LESSONS);
    return rows.map((row) => ({
      verdict: row.verdict === 'good' ? 'good' : 'bad',
      reason: row.reason,
      title: row.scenario?.title ?? '',
      caption: row.scenario?.caption ?? '',
    }));
  }

  async function images(request: GenerationRequest): Promise<ReferenceImage[]> {
    const ids = request.references.flatMap((reference) =>
      reference.kind === 'link' ? [] : [reference.id],
    );
    if (ids.length === 0) return [];
    const rows = await db.select().from(studioReferences).where(inArray(studioReferences.id, ids));
    const byId = new Map(rows.map((row) => [row.id, row]));
    const keys = ids.flatMap((id) => {
      const row = byId.get(id);
      if (row === undefined) return [];
      if (row.kind === 'image') return [row.key];
      return Array.from({ length: row.frames }, (_, index) => referenceFrameKey(row.key, index));
    });
    const files = await Promise.all(keys.map((key) => ports.files.get(key)));
    return files.flatMap((file) =>
      file === undefined ? [] : [{ mime: file.mime, data: file.bytes }],
    );
  }

  async function logCall(
    generationId: string,
    kind: 'generation' | 'rewrite',
    usage: TokenUsage,
    now: Date,
  ) {
    const cost = costUsd(usage);
    await db.insert(studioModelCalls).values({
      at: now,
      generationId,
      kind,
      inputTokens: usage.input,
      outputTokens: usage.output,
      cacheReadTokens: usage.cacheRead,
      cacheWriteTokens: usage.cacheWrite,
      costUsd: cost,
    });
    return {
      inputTokens: sql`${studioGenerations.inputTokens} + ${usage.input}`,
      outputTokens: sql`${studioGenerations.outputTokens} + ${usage.output}`,
      cacheReadTokens: sql`${studioGenerations.cacheReadTokens} + ${usage.cacheRead}`,
      cacheWriteTokens: sql`${studioGenerations.cacheWriteTokens} + ${usage.cacheWrite}`,
      costUsd: sql`${studioGenerations.costUsd} + ${cost}`,
    };
  }

  /** The stored Generation of an id, or undefined for none or a malformed id. */
  async function stored(id: string): Promise<GenerationRow | undefined> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
    const [row] = await db.select().from(studioGenerations).where(eq(studioGenerations.id, id));
    return row;
  }

  /** Asks the model for what the request is about: Scenarios of a Word, Readings of an idea. */
  async function make(
    request: GenerationRequest,
  ): Promise<
    | { readonly kind: 'written'; readonly made: Made; readonly usage: TokenUsage }
    | Exclude<Written<never>, { kind: 'written' }>
  > {
    const { subject } = request;
    if (subject.kind === 'idea') {
      const ask = ideaAsk({ request, idea: subject.text, images: await images(request) });
      const result = await writeList(ports, ask, READINGS_PER_GENERATION, 'readings', readReadings);
      return result.kind === 'written'
        ? { kind: 'written', made: { readings: result.items }, usage: result.usage }
        : result;
    }
    const [entry, ratings, references] = await Promise.all([
      entryOf(subject.wordId),
      lessons(),
      images(request),
    ]);
    const ask = generationAsk({
      request,
      lemma: subject.lemma,
      entry,
      ratings,
      images: references,
    });
    const result = await writeList(
      ports,
      ask,
      SCENARIOS_PER_GENERATION,
      'scenarios',
      readScenarios,
    );
    return result.kind === 'written'
      ? { kind: 'written', made: { scenarios: result.items }, usage: result.usage }
      : result;
  }

  const refuse = (refused: SpendRefusal) => ({ code: refused, message: REFUSALS[refused] });

  async function body<T extends z.ZodType>(request: Request, schema: T) {
    const json: unknown = await request.json().catch(() => undefined);
    return schema.safeParse(json);
  }

  return (
    new Hono()
      .get('/spend', async (c) => c.json(await readSpend(database, clock.now())))

      .post('/generations', async (c) => {
        const parsed = await body(c.req.raw, GenerationRequestSchema);
        if (!parsed.success) return c.json({ code: 'INVALID_REQUEST' }, 400);
        const request = parsed.data;
        const now = clock.now();
        const { refused } = await guardSpend(database, ports.messenger, now);
        if (refused !== undefined) return c.json(refuse(refused), 429);

        const [created] = await db
          .insert(studioGenerations)
          .values({
            createdAt: now,
            request,
            wordId: request.subject.kind === 'word' ? request.subject.wordId : null,
            status: 'generating',
          })
          .returning({ id: studioGenerations.id });
        if (created === undefined) throw new Error('the Generation was not stored');

        const result = await make(request);
        const totals = await logCall(created.id, 'generation', result.usage, now);
        const [row] = await db
          .update(studioGenerations)
          .set(
            result.kind === 'written'
              ? { ...totals, status: 'ready', ...result.made }
              : {
                  ...totals,
                  status: 'failed',
                  error: result.kind === 'malformed' ? MALFORMED : MODEL_FAILED,
                },
          )
          .where(eq(studioGenerations.id, created.id))
          .returning();
        if (row === undefined) throw new Error('the Generation went missing');
        const generation = generationOf(row);
        if (result.kind === 'written') return c.json(generation, 201);
        return c.json(
          {
            code: result.kind === 'malformed' ? 'MODEL_MALFORMED' : 'MODEL_FAILED',
            message: generation.error,
            generation,
          },
          502,
        );
      })

      .get('/generations/:id', async (c) => {
        const found = await stored(c.req.param('id'));
        return found === undefined
          ? c.json({ code: 'NOT_FOUND' }, 404)
          : c.json(generationOf(found));
      })

      // The owner's own edit of one Scenario: stored as it is, no model called.
      .put('/generations/:id/scenarios/:index', async (c) => {
        const index = Number(c.req.param('index'));
        const parsed = await body(c.req.raw, ScenarioSchema);
        if (!parsed.success) return c.json({ code: 'INVALID_REQUEST' }, 400);
        const found = await stored(c.req.param('id'));
        const kept =
          Number.isInteger(index) && found?.request.subject.kind === 'word'
            ? found.scenarios[index]
            : undefined;
        if (found === undefined || kept === undefined) return c.json({ code: 'NOT_FOUND' }, 404);
        const scenarios = found.scenarios.map((old, at) => (at === index ? parsed.data : old));
        const [row] = await db
          .update(studioGenerations)
          .set({ scenarios })
          .where(eq(studioGenerations.id, found.id))
          .returning();
        if (row === undefined) return c.json({ code: 'NOT_FOUND' }, 404);
        return c.json(generationOf(row));
      })

      .post('/generations/:id/scenarios/:index/rewrite', async (c) => {
        const index = Number(c.req.param('index'));
        const id = c.req.param('id');
        const parsed = await body(c.req.raw, RewriteSchema);
        if (!parsed.success) return c.json({ code: 'INVALID_REQUEST' }, 400);
        const found = await stored(id);
        const subject = found?.request.subject;
        const scenario =
          Number.isInteger(index) && subject?.kind === 'word' ? found?.scenarios[index] : undefined;
        if (found === undefined || subject?.kind !== 'word' || scenario === undefined)
          return c.json({ code: 'NOT_FOUND' }, 404);

        const now = clock.now();
        const { refused } = await guardSpend(database, ports.messenger, now);
        if (refused !== undefined) return c.json(refuse(refused), 429);

        const [entry, ratings] = await Promise.all([entryOf(subject.wordId), lessons()]);
        const ask = rewriteAsk({
          lemma: subject.lemma,
          entry,
          ratings,
          scenario,
          instruction: parsed.data.instruction,
        });
        const result = await writeList(ports, ask, 1, 'scenarios', readScenarios);
        const totals = await logCall(found.id, 'rewrite', result.usage, now);
        const [rewritten] = result.kind === 'written' ? result.items : [];
        const scenarios =
          rewritten === undefined
            ? found.scenarios
            : found.scenarios.map((kept, at) => (at === index ? rewritten : kept));
        const [row] = await db
          .update(studioGenerations)
          .set({ ...totals, scenarios })
          .where(eq(studioGenerations.id, found.id))
          .returning();
        if (row === undefined) throw new Error('the Generation went missing');
        const generation = generationOf(row);
        if (result.kind === 'written') return c.json(generation);
        const code = result.kind === 'malformed' ? 'MODEL_MALFORMED' : 'MODEL_FAILED';
        return c.json(
          { code, message: code === 'MODEL_MALFORMED' ? MALFORMED : MODEL_FAILED, generation },
          502,
        );
      })
  );
}
