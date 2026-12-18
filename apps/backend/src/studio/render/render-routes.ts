import { timingSafeEqual } from 'node:crypto';

import {
  type GroupPostResult,
  RENDER_ROUTES,
  RenderCallbackSchema,
  STUDIO_RENDER_SECRET_HEADER,
  STUDIO_UPLOAD_BYTES,
} from '@slovo/contracts/studio';
import { Hono } from 'hono';
import { z } from 'zod';

import type { RenderQueue } from './render-queue';

/** The largest MP4 the browser may upload: what one upload through Cloudflare carries. */
export const BROWSER_VIDEO_BYTES = STUDIO_UPLOAD_BYTES;

const NOT_FOUND = { code: 'NOT_FOUND' } as const;
const BAD_REQUEST = { code: 'BAD_REQUEST' } as const;
const Id = z.uuid();

/** True when the header holds the shared secret. */
function isRenderSecret(given: string | undefined, secret: string): boolean {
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
 * behind its sign-in. Posts a done Render of any kind to the Telegram group
 * again; each kind is asked for and followed under its own routes.
 */
export function renderRoutes(queue: RenderQueue) {
  const { group } = RENDER_ROUTES;
  // Its own handler: its refusals carry a code alone.
  return new Hono().on(group.method, group.path, async (c) => {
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
  });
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
