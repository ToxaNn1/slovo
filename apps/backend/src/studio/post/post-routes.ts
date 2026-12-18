import { randomUUID } from 'node:crypto';

import {
  PostPickRequestSchema,
  postSlideCount,
  WordPostCarouselSchema,
  type PostItem,
  type PostPick,
  type WordPostCarousel,
} from '@slovo/contracts/studio';
import type { Clock } from '@slovo/server-core';
import { desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';

import type { Database } from '../../database/database';
import { studioPosts } from '../../database/schema';
import { MODEL_FAILED, type ModelSteps, type Read } from '../model-step';
import { bodyOf } from '../request-body';
import type { GroupAlbum, StudioPorts } from '../studio-ports';
import { pickAsk, readPick, repairPick } from './post-pick';
import { candidatesFor, draftsOf } from './post-words';
import { storedZip } from './stored-zip';

export interface PostDependencies {
  readonly database: Database;
  readonly clock: Clock;
  readonly ports: Pick<StudioPorts, 'messenger' | 'files' | 'renderer'>;
  readonly steps: Pick<ModelSteps, 'inRequest'>;
}

/** The latest carousels `GET /posts` lists. */
const LISTED = 30;

const MESSAGES = {
  MODEL_FAILED,
  MALFORMED: 'Claude двічі обрав не з наших слів, тож підбірки немає. Спробуй ще раз.',
  TOO_FEW_WORDS: 'У базі замало слів на стільки слайдів.',
  NO_RENDERER: 'Сервер рендеру не налаштований, тож слайди не намалювати.',
  RENDER_FAILED: 'Сервер рендеру не намалював слайди. Спробуй ще раз.',
} as const;
const failure = (code: keyof typeof MESSAGES) => ({ code, message: MESSAGES[code] });
const NOT_FOUND = { code: 'NOT_FOUND' } as const;

const slideKey = (id: string, n: number) => `studio/posts/${id}/${String(n)}.png`;
const slideName = (n: number) => `slovo-post-${String(n)}.png`;
const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

type PostRow = typeof studioPosts.$inferSelect;

function itemOf(row: PostRow): PostItem {
  const count = postSlideCount(row.carousel);
  return {
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    carousel: row.carousel,
    slides: Array.from(
      { length: count },
      (_, at) => `/api/posts/${row.id}/slides/${String(at + 1)}.png`,
    ),
    zip: `/api/posts/${row.id}/slovo-post.zip`,
    group: row.groupPost,
  };
}

/** The album's caption: the cover and the Words, so the group finds the post by them. */
const captionOf = (carousel: WordPostCarousel) =>
  `🖼 Пост: ${carousel.cover}\n${carousel.words.map(({ word }) => word).join(', ')}`;

/**
 * «Пост» (04.12): static carousels of our Words in the `WordPost` design.
 * A Word slide is drafted from its Entry; «Згенерувати підбірку» asks the
 * studio's model, under the spend caps, to pick Words of a theme from the
 * live base; a made carousel is drawn by `studio-render`, kept in R2 and
 * posted to the group as one album of PNG documents.
 */
export function postRoutes({ database, clock, ports, steps }: PostDependencies) {
  const { db } = database;

  async function stored(id: string): Promise<PostRow | undefined> {
    if (!isId(id)) return undefined;
    const [row] = await db.select().from(studioPosts).where(eq(studioPosts.id, id));
    return row;
  }

  async function slidesOf(row: PostRow) {
    const files = await Promise.all(
      Array.from({ length: postSlideCount(row.carousel) }, (_, at) =>
        ports.files.get(slideKey(row.id, at + 1)),
      ),
    );
    return files.flatMap((file, at) =>
      file === undefined ? [] : [{ file, fileName: slideName(at + 1) }],
    );
  }

  /** The writer's pick of `count` Words of a theme, asked once more when its reply cannot be taken. */
  function pick(theme: string, count: number) {
    return steps.inRequest({
      kind: 'post-pick',
      begin: () => Promise.resolve(theme),
      calls: () => undefined,
      work: async (_theme, model) => {
        const candidates = await candidatesFor(database, theme);
        if (candidates.length < count) return { kind: 'too-few' } as const;
        const ids = new Set(candidates.map((candidate) => candidate.wordId));
        const ask = pickAsk(theme, count, candidates);
        return model.ask(
          ask,
          (text): Read<{ readonly cover: string; readonly wordIds: string[] }> => {
            const read = readPick(text, count, ids);
            return 'problem' in read
              ? { ok: false, problem: read.problem, repair: repairPick(ask, text, read.problem) }
              : { ok: true, value: read };
          },
          2,
        );
      },
      end: (_theme, worked) => Promise.resolve(worked),
    });
  }

  async function postAlbum(carousel: WordPostCarousel, slides: GroupAlbum['slides']) {
    return ports.messenger.postAlbumToGroup({ slides, caption: captionOf(carousel) });
  }

  return new Hono()
    .get('/posts/words/:wordId', async (c) => {
      const [draft] = await draftsOf(database, [c.req.param('wordId')]);
      return draft === undefined ? c.json(NOT_FOUND, 404) : c.json(draft);
    })

    .post('/posts/pick', async (c) => {
      const parsed = await bodyOf(c.req.raw, PostPickRequestSchema);
      if (!parsed.success) return c.json({ code: 'INVALID_REQUEST' }, 400);
      const { theme, count } = parsed.data;
      const step = await pick(theme, count);
      if (step.kind === 'refused') return c.json(step.refusal, 429);
      if (step.kind === 'taken') return c.json(NOT_FOUND, 404);
      const result = step.ended;
      if (result.kind === 'too-few') return c.json(failure('TOO_FEW_WORDS'), 422);
      if (result.kind === 'failed') return c.json(failure('MODEL_FAILED'), 502);
      if (result.kind === 'malformed') return c.json(failure('MALFORMED'), 502);
      const answer: PostPick = {
        cover: result.value.cover,
        words: await draftsOf(database, result.value.wordIds),
      };
      return c.json(answer);
    })

    .post('/posts', async (c) => {
      const parsed = await bodyOf(c.req.raw, WordPostCarouselSchema);
      if (!parsed.success) return c.json({ code: 'INVALID_REQUEST' }, 400);
      const carousel = parsed.data;
      if (ports.renderer === undefined) return c.json(failure('NO_RENDERER'), 503);
      const pngs = await ports.renderer.postStills(carousel).catch(() => undefined);
      if (pngs?.length !== postSlideCount(carousel)) return c.json(failure('RENDER_FAILED'), 502);

      const id = randomUUID();
      const slides = pngs.map((bytes, at) => ({
        file: { bytes, mime: 'image/png' },
        fileName: slideName(at + 1),
      }));
      await Promise.all(slides.map(({ file }, at) => ports.files.put(slideKey(id, at + 1), file)));
      const group = await postAlbum(carousel, slides);
      const [row] = await db
        .insert(studioPosts)
        .values({ id, createdAt: clock.now(), carousel, groupPost: group })
        .returning();
      if (row === undefined) throw new Error('the post was not stored');
      return c.json(itemOf(row), 201);
    })

    .get('/posts', async (c) => {
      const rows = await db
        .select()
        .from(studioPosts)
        .orderBy(desc(studioPosts.createdAt))
        .limit(LISTED);
      return c.json({ items: rows.map(itemOf) });
    })

    .get('/posts/:id/slides/:file', async (c) => {
      const n = Number(/^(\d{1,2})\.png$/.exec(c.req.param('file'))?.[1]);
      const row = await stored(c.req.param('id'));
      if (row === undefined || !(n >= 1 && n <= postSlideCount(row.carousel)))
        return c.json(NOT_FOUND, 404);
      const file = await ports.files.get(slideKey(row.id, n));
      if (file === undefined) return c.json(NOT_FOUND, 404);
      return c.body(new Uint8Array(file.bytes), 200, {
        'content-type': 'image/png',
        'content-disposition': `inline; filename="${slideName(n)}"`,
      });
    })

    .get('/posts/:id/slovo-post.zip', async (c) => {
      const row = await stored(c.req.param('id'));
      if (row === undefined) return c.json(NOT_FOUND, 404);
      const slides = await slidesOf(row);
      const zip = storedZip(
        slides.map(({ file, fileName }) => ({ name: fileName, bytes: file.bytes })),
      );
      return c.body(new Uint8Array(zip), 200, {
        'content-type': 'application/zip',
        'content-disposition': 'attachment; filename="slovo-post.zip"',
      });
    })

    .post('/posts/:id/group', async (c) => {
      const row = await stored(c.req.param('id'));
      if (row === undefined) return c.json(NOT_FOUND, 404);
      const group = await postAlbum(row.carousel, await slidesOf(row));
      const [updated] = await db
        .update(studioPosts)
        .set({ groupPost: group })
        .where(eq(studioPosts.id, row.id))
        .returning();
      return c.json(itemOf(updated ?? row));
    });
}
