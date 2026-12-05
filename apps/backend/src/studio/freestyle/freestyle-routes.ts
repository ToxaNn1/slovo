import {
  FreestyleErrorReportSchema,
  FreestyleNoteSchema,
  FreestyleRequestSchema,
  RatingSchema,
  SIZES,
} from '@slovo/contracts/studio';
import { desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

import { studioFreestyles, studioGenerations } from '../../database/schema';
import { entryOf, scenarioFreestyle } from '../generation/scenario-video';
import { bodyOf } from '../request-body';
import { BROWSER_VIDEO_BYTES } from '../render/render-routes';
import { createFreestyleSteps } from './freestyle-routes-steps';
import {
  createFreestyleStore,
  Id,
  NOT_FOUND,
  type FreestyleDependencies,
} from './freestyle-routes-store';

export type { FreestyleDependencies } from './freestyle-routes-store';

/** The free-style videos one page of the list holds. */
const PAGE = 30;

const REPAIR_SPENT =
  'Відео не відтворюється і після автоматичного виправлення. Опиши, що змінити, у «Попросити Claude».';

const SizeSchema = z.strictObject({ size: z.enum(SIZES) });

/**
 * «Нове відео в довільному стилі» (ticket #2256): a prompt becomes one
 * drawing module the model writes, checked before it is stored and run in a
 * browser only; a note rewrites it, a runtime error the Player met gets one
 * repair, and it renders through the studio's render queue. Every model call
 * counts against the same caps as a Generation's and is logged with its cost.
 * Mounted behind the studio's sign-in.
 */
export function freestyleRoutes({ database, clock, ports, queue, steps }: FreestyleDependencies) {
  const { db } = database;
  const store = createFreestyleStore({ database, ports, queue });
  const { itemOf, rowOf, update } = store;
  const { start, rewrite, repair } = createFreestyleSteps({ database, ports, steps }, store);

  return (
    new Hono()
      .get('/freestyle', async (c) => {
        const rows = await db
          .select()
          .from(studioFreestyles)
          .orderBy(desc(studioFreestyles.createdAt))
          .limit(PAGE);
        const renders = await queue.freestyle.list({ subjects: rows.map((row) => row.id) });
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
        const parsed = await bodyOf(c.req.raw, FreestyleRequestSchema);
        if (!parsed.success) return c.json({ code: 'INVALID_REQUEST' }, 400);
        const answer = await start(parsed.data, null);
        return c.json(answer.body, answer.status);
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
        const answer = await start(request, { generationId: generation.id, scenario: index });
        return c.json(answer.body, answer.status);
      })

      .post('/freestyle/:id/rewrite', async (c) => {
        const parsed = await bodyOf(c.req.raw, FreestyleNoteSchema);
        if (!parsed.success) return c.json({ code: 'INVALID_REQUEST' }, 400);
        const found = await rowOf(c.req.param('id'));
        if (found?.status !== 'ready') return c.json(NOT_FOUND, 404);
        const answer = await rewrite(found, parsed.data.note);
        return c.json(answer.body, answer.status);
      })

      .post('/freestyle/:id/repair', async (c) => {
        const parsed = await bodyOf(c.req.raw, FreestyleErrorReportSchema);
        if (!parsed.success) return c.json({ code: 'INVALID_REQUEST' }, 400);
        const found = await rowOf(c.req.param('id'));
        if (found?.status !== 'ready') return c.json(NOT_FOUND, 404);
        if (found.repaired || found.version !== parsed.data.version) {
          return c.json({ code: 'REPAIR_SPENT', message: REPAIR_SPENT }, 409);
        }
        const answer = await repair(found, parsed.data.error);
        return c.json(answer.body, answer.status);
      })

      .post('/freestyle/:id/rating', async (c) => {
        const parsed = await bodyOf(c.req.raw, RatingSchema);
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
        const parsed = await bodyOf(c.req.raw, SizeSchema);
        if (!parsed.success) return c.json({ code: 'INVALID_REQUEST' }, 400);
        const made = await queue.freestyle.request({ freestyleId: id.data }, parsed.data.size);
        if (!made.ok) return c.json(NOT_FOUND, 404);
        return c.json(made.render, made.created ? 201 : 200);
      })

      .get('/freestyle/renders/:id', async (c) => {
        const id = Id.safeParse(c.req.param('id'));
        if (!id.success) return c.json(NOT_FOUND, 404);
        const render = await queue.freestyle.get(id.data);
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
          const render = await queue.freestyle.browserVideo(id.data, bytes);
          return render === undefined ? c.json(NOT_FOUND, 404) : c.json(render);
        },
      )
  );
}
