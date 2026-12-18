import { LIBRARY_ROUTES, MUSIC_BYTES, MUSIC_ROUTES } from '@slovo/contracts/studio';
import type { Clock } from '@slovo/server-core';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';

import type { Database } from '../../database/database';
import type { StudioFiles } from '../studio-ports';
import { studioRoute } from '../studio-route';
import { type HistoryRenders, historyPage, readCursor } from './history';
import { addTrack, deleteTrack, listTracks } from './music';
import { rateScenario } from './ratings';
import { searchWords } from './words';

export interface LibraryDependencies {
  readonly database: Database;
  readonly clock: Clock;
  readonly files: StudioFiles;
  readonly renders: HistoryRenders;
}

const BAD_REQUEST = { code: 'BAD_REQUEST' } as const;
const NOT_FOUND = { code: 'NOT_FOUND' } as const;
const TOO_LARGE = { code: 'PAYLOAD_TOO_LARGE' } as const;
const WRONG_TYPE = { code: 'UNSUPPORTED_MEDIA_TYPE' } as const;

/** Room for the form's own fields and boundaries around the largest track. */
const FORM_OVERHEAD = 64 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The studio's library under its `/api` (spec #2242): Word search, the shared
 * history, the ratings and the music library.
 */
export function studioLibraryApi({ database, clock, files, renders }: LibraryDependencies) {
  return new Hono()
    .on(LIBRARY_ROUTES.words.method, LIBRARY_ROUTES.words.path, async (c) => {
      const query = LIBRARY_ROUTES.words.body.safeParse({ q: c.req.query('q') });
      if (!query.success) return c.json(BAD_REQUEST, 400);
      return c.json(await searchWords(database, query.data.q));
    })
    .on(LIBRARY_ROUTES.history.method, LIBRARY_ROUTES.history.path, async (c) => {
      const query = LIBRARY_ROUTES.history.body.parse(c.req.query());
      const q = query.q?.trim().slice(0, 60);
      const cursorText = query.cursor;
      const cursor = cursorText === undefined ? undefined : readCursor(cursorText);
      if (cursorText !== undefined && cursor === undefined) return c.json(BAD_REQUEST, 400);
      return c.json(await historyPage(database, renders, { q: q === '' ? undefined : q, cursor }));
    })
    .on(LIBRARY_ROUTES.rate.method, LIBRARY_ROUTES.rate.path, async (c) => {
      const id = c.req.param('id');
      const scenario = Number(c.req.param('scenario'));
      if (!UUID.test(id) || !Number.isInteger(scenario) || scenario < 0) {
        return c.json(NOT_FOUND, 404);
      }
      const rating = LIBRARY_ROUTES.rate.body.safeParse(await c.req.json().catch(() => undefined));
      if (!rating.success) return c.json(BAD_REQUEST, 400);
      const rated = await rateScenario(database, clock, {
        generationId: id,
        scenario,
        rating: rating.data,
      });
      return rated ? c.json(rating.data) : c.json(NOT_FOUND, 404);
    })
    .on(
      MUSIC_ROUTES.list.method,
      MUSIC_ROUTES.list.path,
      studioRoute(MUSIC_ROUTES.list, async () => ({
        kind: 'answer',
        answer: await listTracks(database),
      })),
    )
    .post(
      '/music',
      bodyLimit({
        maxSize: MUSIC_BYTES + FORM_OVERHEAD,
        onError: (c) => c.json(TOO_LARGE, 413),
      }),
      async (c) => {
        const form = await c.req.formData().catch(() => undefined);
        const file = form?.get('file');
        const secondsText = form?.get('seconds');
        const seconds =
          typeof secondsText === 'string' && secondsText !== '' ? Number(secondsText) : NaN;
        if (!(file instanceof File) || !Number.isFinite(seconds) || seconds < 0) {
          return c.json(BAD_REQUEST, 400);
        }
        const upload = await addTrack(database, files, clock, { file, seconds });
        switch (upload.kind) {
          case 'added':
            return c.json(upload.track, 201);
          case 'too-large':
            return c.json(TOO_LARGE, 413);
          case 'wrong-type':
            return c.json(WRONG_TYPE, 415);
        }
      },
    )
    .delete('/music/:id', async (c) => {
      const id = c.req.param('id');
      if (!UUID.test(id) || !(await deleteTrack(database, files, id))) {
        return c.json(NOT_FOUND, 404);
      }
      return c.body(null, 204);
    });
}
