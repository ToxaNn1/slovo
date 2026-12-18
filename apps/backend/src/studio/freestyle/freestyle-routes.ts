import {
  FREESTYLE_ROUTES,
  type FreestyleItem,
  type StudioReply,
  STUDIO_UPLOAD_BYTES,
} from '@slovo/contracts/studio';
import { desc } from 'drizzle-orm';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';

import { studioFreestyles } from '../../database/schema';
import { bodyOf } from '../request-body';
import { studioRoute } from '../studio-route';
import { createFreestyles, type Repaired } from './freestyle';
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

/** A free-style outcome as the route's reply: a video whose step began, or a refusal. */
function replyOf(outcome: Repaired): StudioReply<FreestyleItem> {
  switch (outcome.kind) {
    case 'started':
      return { kind: 'answer', answer: outcome.item };
    case 'refused':
      return { kind: 'refused', status: 429, refusal: outcome.refusal };
    case 'missing':
      return { kind: 'not-found' };
    case 'spent':
      return {
        kind: 'refused',
        status: 409,
        refusal: { code: 'REPAIR_SPENT', message: REPAIR_SPENT },
      };
  }
}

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
  const freestyles = createFreestyles({ database, ports, steps }, store);

  return (
    new Hono()
      .on(
        FREESTYLE_ROUTES.list.method,
        FREESTYLE_ROUTES.list.path,
        studioRoute(FREESTYLE_ROUTES.list, async () => {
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
          return { kind: 'answer', answer: { items } };
        }),
      )

      .on(
        FREESTYLE_ROUTES.read.method,
        FREESTYLE_ROUTES.read.path,
        studioRoute(FREESTYLE_ROUTES.read, async ({ params }) => {
          const row = await rowOf(params.id);
          return row === undefined
            ? { kind: 'not-found' }
            : { kind: 'answer', answer: await itemOf(row) };
        }),
      )

      .on(
        FREESTYLE_ROUTES.create.method,
        FREESTYLE_ROUTES.create.path,
        studioRoute(FREESTYLE_ROUTES.create, async ({ body }) =>
          replyOf(await freestyles.start(body)),
        ),
      )

      // A Scenario's video (#2333 parity): the free-style pipeline, the Scenario its prompt.
      .on(
        FREESTYLE_ROUTES.scenarioVideo.method,
        FREESTYLE_ROUTES.scenarioVideo.path,
        studioRoute(FREESTYLE_ROUTES.scenarioVideo, async ({ params }) => {
          const id = Id.safeParse(params.id);
          if (!id.success) return { kind: 'not-found' };
          return replyOf(await freestyles.fromScenario(id.data, Number(params.index)));
        }),
      )

      .on(
        FREESTYLE_ROUTES.rewrite.method,
        FREESTYLE_ROUTES.rewrite.path,
        studioRoute(FREESTYLE_ROUTES.rewrite, async ({ params, body }) =>
          replyOf(await freestyles.rewrite(params.id, body.note)),
        ),
      )

      .on(
        FREESTYLE_ROUTES.repair.method,
        FREESTYLE_ROUTES.repair.path,
        studioRoute(FREESTYLE_ROUTES.repair, async ({ params, body }) =>
          replyOf(await freestyles.repair(params.id, body)),
        ),
      )

      .on(
        FREESTYLE_ROUTES.rate.method,
        FREESTYLE_ROUTES.rate.path,
        studioRoute(FREESTYLE_ROUTES.rate, async ({ params, body: rating }) => {
          const found = await rowOf(params.id);
          if (found === undefined) return { kind: 'not-found' };
          const row = await update(found.id, {
            verdict: rating.verdict,
            reason: rating.reason,
            ratedAt: clock.now(),
          });
          return { kind: 'answer', answer: await itemOf(row) };
        }),
      )

      // Its own handler: a Render that already exists answers 200.
      .on(FREESTYLE_ROUTES.requestRender.method, FREESTYLE_ROUTES.requestRender.path, async (c) => {
        const id = Id.safeParse(c.req.param('id'));
        if (!id.success) return c.json(NOT_FOUND, 404);
        const parsed = await bodyOf(c.req.raw, FREESTYLE_ROUTES.requestRender.body);
        if (!parsed.success) return c.json({ code: 'INVALID_REQUEST' }, 400);
        const made = await queue.freestyle.request({ freestyleId: id.data }, parsed.data.size);
        if (!made.ok) return c.json(NOT_FOUND, 404);
        return c.json(made.render, made.created ? 201 : 200);
      })

      .on(
        FREESTYLE_ROUTES.render.method,
        FREESTYLE_ROUTES.render.path,
        studioRoute(FREESTYLE_ROUTES.render, async ({ params }) => {
          const id = Id.safeParse(params.id);
          const render = id.success ? await queue.freestyle.get(id.data) : undefined;
          return render === undefined ? { kind: 'not-found' } : { kind: 'answer', answer: render };
        }),
      )

      .put(
        '/freestyle/renders/:id/video',
        bodyLimit({
          maxSize: STUDIO_UPLOAD_BYTES,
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
