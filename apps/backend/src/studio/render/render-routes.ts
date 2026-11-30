import { timingSafeEqual } from 'node:crypto';

import {
  type GroupPostResult,
  RenderCallbackSchema,
  RenderRequestSchema,
  STUDIO_RENDER_SECRET_HEADER,
  STUDIO_UPLOAD_BYTES,
} from '@slovo/contracts/studio';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

import type { RenderQueue } from './render-queue';

/** The largest MP4 the browser may upload: what one upload through Cloudflare carries. */
export const BROWSER_VIDEO_BYTES = STUDIO_UPLOAD_BYTES;

const NOT_FOUND = { code: 'NOT_FOUND' } as const;
const BAD_REQUEST = { code: 'BAD_REQUEST' } as const;
const Id = z.uuid();

/** True when the header holds the shared secret. */
export function isRenderSecret(given: string | undefined, secret: string): boolean {
  if (given === undefined) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Reads the JSON body with the schema, or undefined when it is not one. */
async function bodyOf<T>(request: Request, schema: z.ZodType<T>): Promise<T | undefined> {
  const raw: unknown = await request.json().catch(() => undefined);
  const read = schema.safeParse(raw);
  return read.success ? read.data : undefined;
}

/**
 * The studio API's Renders (spec #2242): mounted under the studio's `/api`
 * behind its sign-in. Ask for a Render, follow it, upload the MP4 the
 * browser made when the server could not, and post a done Render of any
 * kind to the Telegram group again.
 */
export function renderRoutes(queue: RenderQueue) {
  return new Hono()
    .post('/generations/:id/renders', async (c) => {
      const generationId = Id.safeParse(c.req.param('id'));
      if (!generationId.success) return c.json(NOT_FOUND, 404);
      const request = await bodyOf(c.req.raw, RenderRequestSchema);
      if (request === undefined) return c.json(BAD_REQUEST, 400);
      const made = await queue.request(generationId.data, request);
      if (!made.ok) return c.json(NOT_FOUND, 404);
      return c.json(made.render, made.created ? 201 : 200);
    })
    .post('/renders/:id/group', async (c) => {
      const id = Id.safeParse(c.req.param('id'));
      if (!id.success) return c.json(NOT_FOUND, 404);
      const posted = await queue.postAgain(id.data);
      if (!posted.ok)
        return posted.refusal === 'no-render'
          ? c.json(NOT_FOUND, 404)
          : c.json({ code: 'NOT_DONE' }, 409);
      switch (posted.outcome) {
        case 'sent':
          return c.json({ group: 'sent' } satisfies GroupPostResult);
        case 'off':
          return c.json({ code: 'NO_GROUP' }, 409);
        case 'failed':
          return c.json({ code: 'GROUP_POST_FAILED' }, 502);
      }
    })
    .get('/renders/:id', async (c) => {
      const id = Id.safeParse(c.req.param('id'));
      if (!id.success) return c.json(NOT_FOUND, 404);
      const render = await queue.get(id.data);
      return render === undefined ? c.json(NOT_FOUND, 404) : c.json(render);
    })
    .put(
      '/renders/:id/video',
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
        if (bytes.byteLength === 0) return c.json(BAD_REQUEST, 400);
        const render = await queue.browserVideo(id.data, bytes);
        return render === undefined ? c.json(NOT_FOUND, 404) : c.json(render);
      },
    );
}

/**
 * Where `studio-render` reports progress and the outcome of a job, behind
 * the shared secret rather than the studio's sign-in.
 */
export function renderCallbackRoute(queue: RenderQueue, secret: string) {
  return new Hono().post('/render-callback', async (c) => {
    if (!isRenderSecret(c.req.header(STUDIO_RENDER_SECRET_HEADER), secret))
      return c.json({ code: 'UNAUTHORIZED' }, 401);
    const callback = await bodyOf(c.req.raw, RenderCallbackSchema);
    if (callback === undefined) return c.json(BAD_REQUEST, 400);
    await queue.report(callback);
    return c.body(null, 204);
  });
}
