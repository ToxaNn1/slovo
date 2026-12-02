import {
  FREESTYLE_EXAMPLES,
  FreestyleErrorReportSchema,
  FreestyleNoteSchema,
  FreestyleRequestSchema,
  RatingSchema,
  SIZES,
  type Freestyle,
  type FreestyleItem,
  type FreestyleRender,
  type FreestyleRequest,
} from '@slovo/contracts/studio';
import type { Clock } from '@slovo/server-core';
import { and, desc, eq, gt, isNotNull, sql } from 'drizzle-orm';
import type { PgUpdateSetSource } from 'drizzle-orm/pg-core';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

import type { Database } from '../../database/database';
import { studioFreestyles, studioGenerations, studioModelCalls } from '../../database/schema';
import { NO_USAGE, addUsage, costUsd, paidUsage } from '../generation/pricing';
import { entryOf, scenarioFreestyle } from '../generation/scenario-video';
import { guardSpend, type SpendRefusal } from '../generation/spend';
import type { RenderQueue } from '../render/render-queue';
import { BROWSER_VIDEO_BYTES } from '../render/render-routes';
import type { ScenarioAsk, StudioPorts, TokenUsage } from '../studio-ports';
import {
  FREESTYLE_FPS,
  freestyleAsk,
  freestyleRepairAsk,
  freestyleReviewAsk,
  freestyleRewriteAsk,
  reviewSeconds,
  type ModuleExample,
} from './ask';
import { checkModule, readModule } from './check';
import { freestyleVideoOf, screenshotKeys, type FreestyleRow } from './video';

export interface FreestyleDependencies {
  readonly database: Database;
  readonly clock: Clock;
  readonly ports: Pick<StudioPorts, 'writer' | 'messenger' | 'files' | 'renderer'>;
  readonly queue: Pick<
    RenderQueue,
    'requestFreestyle' | 'getFreestyle' | 'freestyleRenders' | 'browserFreestyleVideo'
  >;
}

/** The free-style videos one page of the list holds. */
const PAGE = 30;

const REFUSALS: Record<SpendRefusal, string> = {
  DAILY_LIMIT:
    'На сьогодні генерації скінчились: ліміт дня вичерпано. Завтра лічильник почнеться знову.',
  MONTHLY_BUDGET: 'Бюджет місяця вичерпано: нові генерації стануть доступні наступного місяця.',
};
const REFUSED = (error: string) =>
  `Claude двічі написав код, який не пройшов перевірку (${error}). Спробуй ще раз або зміни запит.`;
const MODEL_FAILED = 'Claude не відповів. Спробуй ще раз за хвилину.';
const REPAIR_SPENT =
  'Відео не відтворюється і після автоматичного виправлення. Опиши, що змінити, у «Попросити Claude».';

/**
 * A module that already cost this much to write is not reviewed: a story
 * prompt costs about $0.6–0.8 to write and a review call about $0.2–0.35,
 * so a reviewed video stays under about $1.6. `guardSpend` still holds the
 * month's budget.
 */
export const REVIEW_SKIP_ABOVE_USD = 1.2;

const NOT_FOUND = { code: 'NOT_FOUND' } as const;
const Id = z.uuid();
const SizeSchema = z.strictObject({ size: z.enum(SIZES) });

/** The columns a step of a free-style video changes; its cost is a SQL sum. */
type FreestyleUpdate = PgUpdateSetSource<typeof studioFreestyles>;

type Written =
  | {
      readonly kind: 'written';
      readonly module: string;
      /** Whether the module came from the repair request. */
      readonly repaired: boolean;
      readonly usage: TokenUsage;
    }
  | { readonly kind: 'refused'; readonly error: string; readonly usage: TokenUsage }
  | { readonly kind: 'failed'; readonly usage: TokenUsage };

/**
 * A module from the model that passes the check. A module that does not
 * compile or reaches past the API gets one repair request with the error,
 * while `attempts` allows.
 */
async function writeModule(
  ports: FreestyleDependencies['ports'],
  ask: ScenarioAsk,
  attempts: number,
): Promise<Written> {
  let usage = NO_USAGE;
  let next = ask;
  let error = '';
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    let answer;
    try {
      answer = await ports.writer.write(next);
    } catch (cause) {
      return { kind: 'failed', usage: addUsage(usage, paidUsage(cause)) };
    }
    usage = addUsage(usage, answer.usage);
    const module = readModule(answer.text);
    const checked = checkModule(module);
    if (checked.ok) return { kind: 'written', module, repaired: attempt > 0, usage };
    error = checked.error;
    next = freestyleRepairAsk(ask, module, checked.error);
  }
  return { kind: 'refused', error, usage };
}

/** The owner's words for a module that did not come. */
function failure(result: Exclude<Written, { kind: 'written' }>): string {
  return result.kind === 'refused' ? REFUSED(result.error) : MODEL_FAILED;
}

/** What the self-review came to: a module to keep, or the reason there was none. */
type Reviewed =
  | { readonly kind: 'reviewed'; readonly module: string; readonly usage: TokenUsage }
  | { readonly kind: 'dropped'; readonly error: string; readonly usage: TokenUsage }
  | { readonly kind: 'skipped'; readonly reason: string; readonly usage: TokenUsage };

const reasonOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/**
 * The self-review of a module that passed the check: `studio-render` draws
 * five stills of it, and the model, shown them, judges them against its own
 * storyboard and answers the module again, fixed. The fixed module is kept
 * only when it passes the check too; without stills there is no review.
 */
async function reviewModule(
  { database, ports }: Pick<FreestyleDependencies, 'database' | 'ports'>,
  ask: ScenarioAsk,
  request: FreestyleRequest,
  module: string,
): Promise<Reviewed> {
  const skipped = (reason: string, usage = NO_USAGE): Reviewed => ({
    kind: 'skipped',
    reason,
    usage,
  });
  const { renderer } = ports;
  if (renderer === undefined) return skipped('studio-render is not configured');
  const video = await freestyleVideoOf(database, ports.files, { module, request });
  if (video === undefined) return skipped('the module is empty');
  const seconds = reviewSeconds(request);
  let stills: Uint8Array[];
  try {
    stills = await renderer.stills(
      video,
      seconds.map((second) => Math.round(second * FREESTYLE_FPS)),
    );
  } catch (cause) {
    return skipped(`no stills: ${reasonOf(cause)}`);
  }
  const shown = stills.map((jpeg, index) => ({ second: seconds[index] ?? 0, jpeg }));
  let answer;
  try {
    answer = await ports.writer.write(freestyleReviewAsk(ask, module, shown));
  } catch (cause) {
    return skipped(`the review call failed: ${reasonOf(cause)}`, paidUsage(cause));
  }
  const fixed = readModule(answer.text);
  const checked = checkModule(fixed);
  return checked.ok
    ? { kind: 'reviewed', module: fixed, usage: answer.usage }
    : { kind: 'dropped', error: checked.error, usage: answer.usage };
}

/**
 * The review of a new module, or why there is none, logged so a video that
 * kept its first module says why on Railway.
 */
async function reviewed(
  dependencies: Pick<FreestyleDependencies, 'database' | 'ports'>,
  id: string,
  ask: ScenarioAsk,
  request: FreestyleRequest,
  written: Extract<Written, { kind: 'written' }>,
): Promise<Reviewed> {
  const cost = costUsd(written.usage);
  const review: Reviewed =
    cost > REVIEW_SKIP_ABOVE_USD
      ? {
          kind: 'skipped',
          reason: `writing cost $${cost.toFixed(3)}, above $${String(REVIEW_SKIP_ABOVE_USD)}`,
          usage: NO_USAGE,
        }
      : await reviewModule(dependencies, ask, request, written.module);
  if (review.kind === 'reviewed')
    console.info(
      `freestyle ${id}: the self-review kept the fixed module, cost $${costUsd(review.usage).toFixed(3)}`,
    );
  if (review.kind === 'skipped')
    console.warn(`freestyle ${id}: the self-review was skipped: ${review.reason}`);
  if (review.kind === 'dropped')
    console.warn(
      `freestyle ${id}: the reviewed module was dropped, the first one is kept: ${review.error}`,
    );
  return review;
}

/**
 * Settles the free-style videos a stopped process left `generating`: their
 * model call ran in that process only, so none of them can finish. Run at
 * boot, before the server listens, when no call of this process has begun.
 * A new video fails; a rewritten or repaired one keeps its last module, as
 * when its call crashes.
 */
export async function settleCutOffFreestyles({ db }: Database): Promise<void> {
  const generating = eq(studioFreestyles.status, 'generating');
  await db
    .update(studioFreestyles)
    .set({ status: 'failed', error: MODEL_FAILED })
    .where(and(generating, eq(studioFreestyles.version, 0)));
  await db
    .update(studioFreestyles)
    .set({ status: 'ready', error: MODEL_FAILED })
    .where(and(generating, gt(studioFreestyles.version, 0)));
}

function freestyleOf(row: FreestyleRow): Freestyle {
  return {
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    request: row.request,
    status: row.status === 'ready' || row.status === 'failed' ? row.status : 'generating',
    error: row.error,
    module: row.module,
    version: row.version,
    repaired: row.repaired,
    costUsd: row.costUsd,
    rating:
      row.verdict === 'good' || row.verdict === 'bad'
        ? { verdict: row.verdict, reason: row.reason }
        : null,
  };
}

/**
 * «Нове відео в довільному стилі» (ticket #2256): a prompt becomes one
 * drawing module the model writes, checked before it is stored and run in a
 * browser only; a note rewrites it, a runtime error the Player met gets one
 * repair, and it renders through the studio's render queue. Every model call
 * counts against the same caps as a Generation's and is logged with its cost.
 * Mounted behind the studio's sign-in.
 */
export function freestyleRoutes({ database, clock, ports, queue }: FreestyleDependencies) {
  const { db } = database;

  async function examples(): Promise<ModuleExample[]> {
    const rows = await db
      .select()
      .from(studioFreestyles)
      .where(
        and(
          eq(studioFreestyles.verdict, 'good'),
          isNotNull(studioFreestyles.ratedAt),
          sql`${studioFreestyles.module} <> ''`,
        ),
      )
      .orderBy(desc(studioFreestyles.ratedAt))
      .limit(FREESTYLE_EXAMPLES);
    return rows.map((row) => ({
      prompt: row.request.prompt,
      reason: row.reason,
      module: row.module,
    }));
  }

  /** Logs each step's model calls with their cost, a row per step; the video's cost grows by their sum. */
  async function logCall(freestyleId: string, usages: readonly TokenUsage[], now: Date) {
    let total = 0;
    for (const usage of usages) {
      const cost = costUsd(usage);
      total += cost;
      await db.insert(studioModelCalls).values({
        at: now,
        freestyleId,
        kind: 'freestyle',
        inputTokens: usage.input,
        outputTokens: usage.output,
        cacheReadTokens: usage.cacheRead,
        cacheWriteTokens: usage.cacheWrite,
        costUsd: cost,
      });
    }
    return { costUsd: sql`${studioFreestyles.costUsd} + ${total}` };
  }

  async function itemOf(row: FreestyleRow, renders?: FreestyleRender[]): Promise<FreestyleItem> {
    return {
      freestyle: freestyleOf(row),
      video: (await freestyleVideoOf(database, ports.files, row)) ?? null,
      renders: renders ?? (await queue.freestyleRenders([row.id])),
    };
  }

  async function rowOf(id: string): Promise<FreestyleRow | undefined> {
    if (!Id.safeParse(id).success) return undefined;
    const [row] = await db.select().from(studioFreestyles).where(eq(studioFreestyles.id, id));
    return row;
  }

  async function update(id: string, values: FreestyleUpdate) {
    const [row] = await db
      .update(studioFreestyles)
      .set(values)
      .where(eq(studioFreestyles.id, id))
      .returning();
    if (row === undefined) throw new Error('the free-style video went missing');
    return row;
  }

  async function body<T>(request: Request, schema: z.ZodType<T>) {
    const json: unknown = await request.json().catch(() => undefined);
    return schema.safeParse(json);
  }

  const refuse = (refused: SpendRefusal) => ({ code: refused, message: REFUSALS[refused] });

  /**
   * Marks a ready video as being rewritten, so a second call or a Render
   * waits; undefined when another call took it first.
   */
  async function claim(found: FreestyleRow) {
    const [row] = await db
      .update(studioFreestyles)
      .set({ status: 'generating', error: null })
      .where(
        and(
          eq(studioFreestyles.id, found.id),
          eq(studioFreestyles.status, 'ready'),
          eq(studioFreestyles.version, found.version),
        ),
      )
      .returning();
    return row;
  }

  /**
   * A model call goes on after the answer went out: writing a module takes
   * longer than the 100 s Cloudflare holds a request open. The client polls
   * `GET /freestyle/:id` until the video leaves `generating`; whatever goes
   * wrong unexpectedly leaves it on `crashed`, never stuck.
   */
  function inBackground(id: string, crashed: FreestyleUpdate, work: () => Promise<void>) {
    void work().catch(async (cause: unknown) => {
      console.error(`freestyle ${id}: the model step failed`, cause);
      await update(id, crashed).catch(() => undefined);
    });
  }

  /**
   * A new free-style video, past the spend guard: stored as `generating`, its
   * module written, self-reviewed on five stills and checked in the
   * background. `from` is the Scenario it was made from, if any.
   */
  async function start(
    request: FreestyleRequest,
    from: { readonly generationId: string; readonly scenario: number } | null,
  ): Promise<
    | { readonly ok: true; readonly item: FreestyleItem }
    | { readonly ok: false; readonly refused: SpendRefusal }
  > {
    const now = clock.now();
    const { refused } = await guardSpend(database, ports.messenger, now);
    if (refused !== undefined) return { ok: false, refused };

    const [created] = await db
      .insert(studioFreestyles)
      .values({ createdAt: now, request, status: 'generating', ...from })
      .returning();
    if (created === undefined) throw new Error('the free-style video was not stored');

    inBackground(created.id, { status: 'failed', error: MODEL_FAILED }, async () => {
      const [shots, rated] = await Promise.all([screenshotKeys(database, request), examples()]);
      const ask = freestyleAsk({ request, screenshots: shots.length, examples: rated });
      const result = await writeModule(ports, ask, 2);
      const review =
        result.kind === 'written'
          ? await reviewed({ database, ports }, created.id, ask, request, result)
          : undefined;
      // A review that made no paid call logs no row of its own.
      const paid = review !== undefined && costUsd(review.usage) > 0 ? [review.usage] : [];
      const totals = await logCall(created.id, [result.usage, ...paid], now);
      await update(
        created.id,
        result.kind === 'written'
          ? {
              ...totals,
              status: 'ready',
              module: review?.kind === 'reviewed' ? review.module : result.module,
              version: 1,
              repaired: result.repaired,
            }
          : { ...totals, status: 'failed', error: failure(result) },
      );
    });
    return { ok: true, item: await itemOf(created) };
  }

  return (
    new Hono()
      .get('/freestyle', async (c) => {
        const rows = await db
          .select()
          .from(studioFreestyles)
          .orderBy(desc(studioFreestyles.createdAt))
          .limit(PAGE);
        const renders = await queue.freestyleRenders(rows.map((row) => row.id));
        const items = await Promise.all(
          rows.map((row) =>
            itemOf(
              row,
              renders.filter((render) => render.freestyleId === row.id),
            ),
          ),
        );
        return c.json({ items });
      })

      .get('/freestyle/:id', async (c) => {
        const row = await rowOf(c.req.param('id'));
        return row === undefined ? c.json(NOT_FOUND, 404) : c.json(await itemOf(row));
      })

      .post('/freestyle', async (c) => {
        const parsed = await body(c.req.raw, FreestyleRequestSchema);
        if (!parsed.success) return c.json({ code: 'INVALID_REQUEST' }, 400);
        const started = await start(parsed.data, null);
        return started.ok ? c.json(started.item, 201) : c.json(refuse(started.refused), 429);
      })

      // A Scenario's video (#2333 parity): the free-style pipeline, the Scenario its prompt.
      .post('/generations/:id/scenarios/:index/video', async (c) => {
        const index = Number(c.req.param('index'));
        const id = c.req.param('id');
        if (!Id.safeParse(id).success || !Number.isInteger(index)) return c.json(NOT_FOUND, 404);
        const [generation] = await db
          .select()
          .from(studioGenerations)
          .where(eq(studioGenerations.id, id));
        const subject = generation?.request.subject;
        const scenario = generation?.scenarios[index];
        if (generation?.status !== 'ready' || subject?.kind !== 'word' || scenario === undefined)
          return c.json(NOT_FOUND, 404);
        const request = scenarioFreestyle({
          request: generation.request,
          lemma: subject.lemma,
          entry: await entryOf(database, subject.wordId),
          scenario,
        });
        const started = await start(request, { generationId: generation.id, scenario: index });
        return started.ok ? c.json(started.item, 201) : c.json(refuse(started.refused), 429);
      })

      .post('/freestyle/:id/rewrite', async (c) => {
        const parsed = await body(c.req.raw, FreestyleNoteSchema);
        if (!parsed.success) return c.json({ code: 'INVALID_REQUEST' }, 400);
        const found = await rowOf(c.req.param('id'));
        if (found?.status !== 'ready') return c.json(NOT_FOUND, 404);
        const now = clock.now();
        const { refused } = await guardSpend(database, ports.messenger, now);
        if (refused !== undefined) return c.json(refuse(refused), 429);
        const claimed = await claim(found);
        if (claimed === undefined) return c.json(NOT_FOUND, 404);

        inBackground(found.id, { status: 'ready', error: MODEL_FAILED }, async () => {
          const [shots, rated] = await Promise.all([
            screenshotKeys(database, found.request),
            examples(),
          ]);
          const ask = freestyleRewriteAsk({
            request: found.request,
            screenshots: shots.length,
            examples: rated.filter((example) => example.module !== found.module),
            module: found.module,
            note: parsed.data.note,
          });
          const result = await writeModule(ports, ask, 2);
          const totals = await logCall(found.id, [result.usage], now);
          await update(
            found.id,
            result.kind === 'written'
              ? {
                  ...totals,
                  status: 'ready',
                  module: result.module,
                  version: found.version + 1,
                  repaired: false,
                }
              : { ...totals, status: 'ready', error: failure(result) },
          );
        });
        return c.json(await itemOf(claimed), 202);
      })

      .post('/freestyle/:id/repair', async (c) => {
        const parsed = await body(c.req.raw, FreestyleErrorReportSchema);
        if (!parsed.success) return c.json({ code: 'INVALID_REQUEST' }, 400);
        const found = await rowOf(c.req.param('id'));
        if (found?.status !== 'ready') return c.json(NOT_FOUND, 404);
        if (found.repaired || found.version !== parsed.data.version) {
          return c.json({ code: 'REPAIR_SPENT', message: REPAIR_SPENT }, 409);
        }
        const now = clock.now();
        const { refused } = await guardSpend(database, ports.messenger, now);
        if (refused !== undefined) return c.json(refuse(refused), 429);
        const claimed = await claim(found);
        if (claimed === undefined) return c.json(NOT_FOUND, 404);

        inBackground(
          found.id,
          { status: 'ready', repaired: true, error: MODEL_FAILED },
          async () => {
            const [shots, rated] = await Promise.all([
              screenshotKeys(database, found.request),
              examples(),
            ]);
            const base = freestyleAsk({
              request: found.request,
              screenshots: shots.length,
              examples: rated,
            });
            const ask = freestyleRepairAsk(base, found.module, `at runtime: ${parsed.data.error}`);
            const result = await writeModule(ports, ask, 1);
            const totals = await logCall(found.id, [result.usage], now);
            await update(
              found.id,
              result.kind === 'written'
                ? {
                    ...totals,
                    status: 'ready',
                    module: result.module,
                    version: found.version + 1,
                    repaired: true,
                  }
                : { ...totals, status: 'ready', repaired: true, error: failure(result) },
            );
          },
        );
        return c.json(await itemOf(claimed), 202);
      })

      .post('/freestyle/:id/rating', async (c) => {
        const parsed = await body(c.req.raw, RatingSchema);
        if (!parsed.success) return c.json({ code: 'INVALID_REQUEST' }, 400);
        const found = await rowOf(c.req.param('id'));
        if (found === undefined) return c.json(NOT_FOUND, 404);
        const row = await update(found.id, {
          verdict: parsed.data.verdict,
          reason: parsed.data.reason,
          ratedAt: clock.now(),
        });
        return c.json(await itemOf(row));
      })

      .post('/freestyle/:id/renders', async (c) => {
        const id = Id.safeParse(c.req.param('id'));
        if (!id.success) return c.json(NOT_FOUND, 404);
        const parsed = await body(c.req.raw, SizeSchema);
        if (!parsed.success) return c.json({ code: 'INVALID_REQUEST' }, 400);
        const made = await queue.requestFreestyle(id.data, parsed.data.size);
        if (!made.ok) return c.json(NOT_FOUND, 404);
        return c.json(made.render, made.created ? 201 : 200);
      })

      .get('/freestyle/renders/:id', async (c) => {
        const id = Id.safeParse(c.req.param('id'));
        if (!id.success) return c.json(NOT_FOUND, 404);
        const render = await queue.getFreestyle(id.data);
        return render === undefined ? c.json(NOT_FOUND, 404) : c.json(render);
      })

      .put(
        '/freestyle/renders/:id/video',
        bodyLimit({
          maxSize: BROWSER_VIDEO_BYTES,
          onError: (c) => c.json({ code: 'TOO_LARGE' }, 413),
        }),
        async (c) => {
          const id = Id.safeParse(c.req.param('id'));
          if (!id.success) return c.json(NOT_FOUND, 404);
          if (c.req.header('content-type')?.split(';')[0]?.trim() !== 'video/mp4')
            return c.json({ code: 'UNSUPPORTED_MEDIA_TYPE' }, 415);
          const bytes = new Uint8Array(await c.req.arrayBuffer());
          if (bytes.byteLength === 0) return c.json({ code: 'BAD_REQUEST' }, 400);
          const render = await queue.browserFreestyleVideo(id.data, bytes);
          return render === undefined ? c.json(NOT_FOUND, 404) : c.json(render);
        },
      )
  );
}
