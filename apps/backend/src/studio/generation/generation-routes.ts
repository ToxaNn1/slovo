import {
  GENERATION_ROUTES,
  READINGS_PER_GENERATION,
  SCENARIOS_PER_GENERATION,
  readReadings,
  readScenarios,
  type GenerationRequest,
  type Reading,
  type Scenario,
} from '@slovo/contracts/studio';
import { desc, eq, inArray, sql } from 'drizzle-orm';
import type { PgUpdateSetSource } from 'drizzle-orm/pg-core';
import { Hono } from 'hono';

import type { Database } from '../../database/database';
import { studioGenerations, studioRatings, studioReferences } from '../../database/schema';
import {
  MODEL_FAILED,
  type Answer,
  type ModelSteps,
  type Read,
  type Spent,
  type StepModel,
} from '../model-step';
import type { StudioLimits } from '../limits/studio-limits';
import type { ScenarioAsk, StudioPorts } from '../studio-ports';
import { studioRoute } from '../studio-route';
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
import { GENERATIONS, generationOf, type GenerationRow } from './generation-row';
import { referenceFrameKey } from './references';
import { entryOf } from './scenario-video';

export interface GenerationDependencies {
  readonly database: Database;
  readonly ports: Pick<StudioPorts, 'files'>;
  readonly steps: Pick<ModelSteps, 'inRequest'>;
  readonly limits: Pick<StudioLimits, 'spend'>;
}

export { referenceFrameKey } from './references';

const MALFORMED =
  'Claude двічі відповів не за форматом, тож сценаріїв немає. Спробуй ще раз або зміни запит.';

/** What a new Generation stores: its Scenarios or its Readings. */
type Made = { readonly scenarios: Scenario[] } | { readonly readings: Reading[] };

/** A reply read as exactly `wanted` items; one that holds fewer is asked once more. */
function listOf<T>(
  ask: ScenarioAsk,
  wanted: number,
  key: keyof typeof ANSWERS,
  read: (text: string) => T[],
): (text: string) => Read<T[]> {
  return (text) => {
    const items = read(text);
    return items.length >= wanted
      ? { ok: true, value: items.slice(0, wanted) }
      : {
          ok: false,
          problem: `${String(items.length)} of ${String(wanted)} ${key}`,
          repair: repairAsk(ask, text, wanted, key),
        };
  };
}

/** A Generation's columns grown by what a step cost. */
const totalsOf = ({ usage, costUsd }: Spent) => ({
  inputTokens: sql`${studioGenerations.inputTokens} + ${usage.input}`,
  outputTokens: sql`${studioGenerations.outputTokens} + ${usage.output}`,
  cacheReadTokens: sql`${studioGenerations.cacheReadTokens} + ${usage.cacheRead}`,
  cacheWriteTokens: sql`${studioGenerations.cacheWriteTokens} + ${usage.cacheWrite}`,
  costUsd: sql`${studioGenerations.costUsd} + ${costUsd}`,
});

const failureOf = (answer: Answer<unknown>) =>
  answer.kind === 'malformed'
    ? ({ code: 'MODEL_MALFORMED', message: MALFORMED } as const)
    : ({ code: 'MODEL_FAILED', message: MODEL_FAILED } as const);

/**
 * The studio's Generation API (spec #2242, ticket #2245): three Scenarios
 * from the model about a Word, or three Readings of a free idea that each
 * become an AI-відео; a free-text rewrite of one
 * Scenario, and what the month has cost. Every model call counts against the
 * day's Generations and the month's dollars; past either the call is refused
 * and the owner told once. Mounted behind the studio's sign-in.
 */
export function generationRoutes({ database, ports, steps, limits }: GenerationDependencies) {
  const { db } = database;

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

  /** The stored Generation of an id, or undefined for none or a malformed id. */
  async function stored(id: string): Promise<GenerationRow | undefined> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
    const [row] = await db.select().from(studioGenerations).where(eq(studioGenerations.id, id));
    return row;
  }

  /** Asks the model for what the request is about: Scenarios of a Word, Readings of an idea. */
  async function make(request: GenerationRequest, model: StepModel): Promise<Answer<Made>> {
    const { subject } = request;
    if (subject.kind === 'idea') {
      const ask = ideaAsk({ request, idea: subject.text, images: await images(request) });
      const answer = await model.ask(
        ask,
        listOf(ask, READINGS_PER_GENERATION, 'readings', readReadings),
        2,
      );
      return answer.kind === 'answered' ? { ...answer, value: { readings: answer.value } } : answer;
    }
    const [entry, ratings, references] = await Promise.all([
      entryOf(database, subject.wordId),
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
    const answer = await model.ask(
      ask,
      listOf(ask, SCENARIOS_PER_GENERATION, 'scenarios', readScenarios),
      2,
    );
    return answer.kind === 'answered' ? { ...answer, value: { scenarios: answer.value } } : answer;
  }

  async function update(id: string, values: PgUpdateSetSource<typeof studioGenerations>) {
    const [row] = await db
      .update(studioGenerations)
      .set(values)
      .where(eq(studioGenerations.id, id))
      .returning();
    if (row === undefined) throw new Error('the Generation went missing');
    return row;
  }

  return (
    new Hono()
      .on(
        GENERATION_ROUTES.spend.method,
        GENERATION_ROUTES.spend.path,
        studioRoute(GENERATION_ROUTES.spend, async () => ({
          kind: 'answer',
          answer: await limits.spend(),
        })),
      )

      .on(
        GENERATION_ROUTES.generate.method,
        GENERATION_ROUTES.generate.path,
        studioRoute(GENERATION_ROUTES.generate, async ({ body: request }) => {
          const step = await steps.inRequest({
            kind: 'generation',
            begin: async (now) => {
              const [created] = await db
                .insert(studioGenerations)
                .values({
                  createdAt: now,
                  request,
                  wordId: request.subject.kind === 'word' ? request.subject.wordId : null,
                  ...GENERATIONS.generating,
                })
                .returning({ id: studioGenerations.id });
              if (created === undefined) throw new Error('the Generation was not stored');
              return created.id;
            },
            calls: (generationId) => ({ generationId }),
            work: (_id, model) => make(request, model),
            end: async (id, answer, spent) => ({
              answer,
              row: await update(
                id,
                answer.kind === 'answered'
                  ? { ...totalsOf(spent), ...GENERATIONS.ready, ...answer.value }
                  : { ...totalsOf(spent), ...GENERATIONS.broken(failureOf(answer).message) },
              ),
            }),
          });
          if (step.kind === 'refused')
            return { kind: 'refused', status: 429, refusal: step.refusal };
          if (step.kind === 'taken') return { kind: 'not-found' };
          const { answer, row } = step.ended;
          const generation = generationOf(row);
          if (answer.kind === 'answered') return { kind: 'answer', answer: generation };
          // The failure's body also holds the Generation as stored.
          const refusal = {
            code: failureOf(answer).code,
            message: generation.error ?? failureOf(answer).message,
            generation,
          };
          return { kind: 'refused', status: 502, refusal };
        }),
      )

      .on(
        GENERATION_ROUTES.read.method,
        GENERATION_ROUTES.read.path,
        studioRoute(GENERATION_ROUTES.read, async ({ params }) => {
          const found = await stored(params.id);
          return found === undefined
            ? { kind: 'not-found' }
            : { kind: 'answer', answer: generationOf(found) };
        }),
      )

      // The owner's own edit of one Scenario: stored as it is, no model called.
      .on(
        GENERATION_ROUTES.saveScenario.method,
        GENERATION_ROUTES.saveScenario.path,
        studioRoute(GENERATION_ROUTES.saveScenario, async ({ params, body: edited }) => {
          const index = Number(params.index);
          const found = await stored(params.id);
          const kept =
            Number.isInteger(index) && found?.request.subject.kind === 'word'
              ? found.scenarios[index]
              : undefined;
          if (found === undefined || kept === undefined) return { kind: 'not-found' };
          const scenarios = found.scenarios.map((old, at) => (at === index ? edited : old));
          const [row] = await db
            .update(studioGenerations)
            .set({ scenarios })
            .where(eq(studioGenerations.id, found.id))
            .returning();
          return row === undefined
            ? { kind: 'not-found' }
            : { kind: 'answer', answer: generationOf(row) };
        }),
      )

      .on(
        GENERATION_ROUTES.rewrite.method,
        GENERATION_ROUTES.rewrite.path,
        studioRoute(GENERATION_ROUTES.rewrite, async ({ params, body: { instruction } }) => {
          const index = Number(params.index);
          const found = await stored(params.id);
          const subject = found?.request.subject;
          const scenario =
            Number.isInteger(index) && subject?.kind === 'word'
              ? found?.scenarios[index]
              : undefined;
          if (found === undefined || subject?.kind !== 'word' || scenario === undefined)
            return { kind: 'not-found' };

          const step = await steps.inRequest({
            kind: 'rewrite',
            begin: () => Promise.resolve(found.id),
            calls: (generationId) => ({ generationId }),
            work: async (_id, model) => {
              const [entry, ratings] = await Promise.all([
                entryOf(database, subject.wordId),
                lessons(),
              ]);
              const ask = rewriteAsk({
                lemma: subject.lemma,
                entry,
                ratings,
                scenario,
                instruction,
              });
              return model.ask(ask, listOf(ask, 1, 'scenarios', readScenarios), 2);
            },
            end: async (id, answer, spent) => {
              const [rewritten] = answer.kind === 'answered' ? answer.value : [];
              const scenarios =
                rewritten === undefined
                  ? found.scenarios
                  : found.scenarios.map((kept, at) => (at === index ? rewritten : kept));
              return { answer, row: await update(id, { ...totalsOf(spent), scenarios }) };
            },
          });
          if (step.kind === 'refused')
            return { kind: 'refused', status: 429, refusal: step.refusal };
          if (step.kind === 'taken') return { kind: 'not-found' };
          const { answer, row } = step.ended;
          const generation = generationOf(row);
          if (answer.kind === 'answered') return { kind: 'answer', answer: generation };
          // The failure's body also holds the Generation as stored.
          const refusal = { ...failureOf(answer), generation };
          return { kind: 'refused', status: 502, refusal };
        }),
      )
  );
}
