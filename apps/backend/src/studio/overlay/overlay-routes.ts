import {
  OVERLAY_ROUTES,
  SOURCE_BYTES,
  SOURCE_MIMES,
  SourceFactsSchema,
  type SourceMime,
} from '@slovo/contracts/studio';
import type { Clock } from '@slovo/server-core';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

import type { Database } from '../../database/database';
import { studioSources } from '../../database/schema';
import type { RenderQueue } from '../render/render-queue';
import { sourceOf } from '../render/render-subjects';
import { BROWSER_VIDEO_BYTES } from '../render/render-routes';
import type { StudioFiles } from '../studio-ports';

/** Where the uploaded videos sit in R2. */
export const SOURCES_FOLDER = 'studio/sources/';

/** The overlays' Renders the history shows at once. */
const HISTORY_LIMIT = 50;

const NOT_FOUND = { code: 'NOT_FOUND' } as const;
const BAD_REQUEST = { code: 'BAD_REQUEST' } as const;
const TOO_LARGE = { code: 'TOO_LARGE' } as const;
const UNSUPPORTED = { code: 'UNSUPPORTED_MEDIA_TYPE' } as const;
const Id = z.uuid();

const EXTENSIONS: Readonly<Record<SourceMime, string>> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
};

const mimeOf = (header: string | undefined) => header?.split(';')[0]?.trim().toLowerCase();
const isSourceMime = (mime: string | undefined): mime is SourceMime =>
  SOURCE_MIMES.some((known) => known === mime);

/**
 * «Наш логотип на відео» (#2255): upload any video, then render it with our
 * logo and extras on top through the same render queue and guards as a
 * Scenario (#2248), the browser as the fallback. Mounted after the door.
 */
export function overlayRoutes({
  database,
  clock,
  files,
  queue,
}: {
  readonly database: Database;
  readonly clock: Clock;
  readonly files: StudioFiles;
  readonly queue: RenderQueue;
}) {
  return new Hono()
    .put(
      '/overlays/sources',
      bodyLimit({ maxSize: SOURCE_BYTES, onError: (c) => c.json(TOO_LARGE, 413) }),
      async (c) => {
        const mime = mimeOf(c.req.header('content-type'));
        if (!isSourceMime(mime)) return c.json(UNSUPPORTED, 415);
        const facts = SourceFactsSchema.safeParse(c.req.query());
        if (!facts.success) return c.json(BAD_REQUEST, 400);
        const bytes = new Uint8Array(await c.req.arrayBuffer());
        if (bytes.byteLength === 0) return c.json(BAD_REQUEST, 400);
        if (bytes.byteLength > SOURCE_BYTES) return c.json(TOO_LARGE, 413);
        const id = crypto.randomUUID();
        const key = `${SOURCES_FOLDER}${id}.${EXTENSIONS[mime]}`;
        await files.put(key, { bytes, mime });
        const [row] = await database.db
          .insert(studioSources)
          .values({
            id,
            ...facts.data,
            mime,
            bytes: bytes.byteLength,
            key,
            createdAt: clock.now(),
          })
          .returning();
        if (row === undefined) throw new Error('the source was not kept');
        return c.json(sourceOf(row), 201);
      },
    )
    .on(OVERLAY_ROUTES.request.method, OVERLAY_ROUTES.request.path, async (c) => {
      const raw: unknown = await c.req.json().catch(() => undefined);
      const request = OVERLAY_ROUTES.request.body.safeParse(raw);
      if (!request.success) return c.json(BAD_REQUEST, 400);
      const { size, ...ask } = request.data;
      const made = await queue.renders.overlay.request(ask, size);
      if (!made.ok) return c.json(NOT_FOUND, 404);
      return c.json(made.render, made.created ? 201 : 200);
    })
    .on(OVERLAY_ROUTES.list.method, OVERLAY_ROUTES.list.path, async (c) =>
      c.json({ items: await queue.renders.overlay.list({ limit: HISTORY_LIMIT }) }),
    )
    .on(OVERLAY_ROUTES.read.method, OVERLAY_ROUTES.read.path, async (c) => {
      const id = Id.safeParse(c.req.param('id'));
      if (!id.success) return c.json(NOT_FOUND, 404);
      const render = await queue.renders.overlay.get(id.data);
      return render === undefined ? c.json(NOT_FOUND, 404) : c.json(render);
    })
    .put(
      '/overlays/renders/:id/video',
      bodyLimit({ maxSize: BROWSER_VIDEO_BYTES, onError: (c) => c.json(TOO_LARGE, 413) }),
      async (c) => {
        const id = Id.safeParse(c.req.param('id'));
        if (!id.success) return c.json(NOT_FOUND, 404);
        if (mimeOf(c.req.header('content-type')) !== 'video/mp4') return c.json(UNSUPPORTED, 415);
        const bytes = new Uint8Array(await c.req.arrayBuffer());
        if (bytes.byteLength === 0) return c.json(BAD_REQUEST, 400);
        const render = await queue.renders.overlay.browserVideo(id.data, bytes);
        return render === undefined ? c.json(NOT_FOUND, 404) : c.json(render);
      },
    );
}
