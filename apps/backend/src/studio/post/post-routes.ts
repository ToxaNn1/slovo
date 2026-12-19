import { randomUUID } from 'node:crypto';

import {
  POST_ROUTES,
  postSlideCount,
  type RefusalStatus,
  type PostItem,
  type PostPick,
  type WordPostCarousel,
  studioPath,
} from '@slovo/contracts/studio';
import type { Clock } from '@slovo/server-core';
import { desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';

import type { Database } from '../../database/database';
import { studioPosts } from '../../database/schema';
import { MODEL_FAILED, type ModelSteps, type Read } from '../model-step';
import type { GroupAlbum, StudioPorts } from '../studio-ports';
import { studioRoute } from '../studio-route';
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
/** A refusal the owner reads, in the owner's words. */
const refused = (status: RefusalStatus, code: keyof typeof MESSAGES) =>
  ({ kind: 'refused', status, refusal: { code, message: MESSAGES[code] } }) as const;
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
    slides: Array.from({ length: count }, (_, at) =>
      studioPath(POST_ROUTES.slide.path, { id: row.id, file: `${String(at + 1)}.png` }),
    ),
    zip: studioPath(POST_ROUTES.zip.path, { id: row.id }),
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
    .on(
      POST_ROUTES.word.method,
      POST_ROUTES.word.path,
      studioRoute(POST_ROUTES.word, async ({ params }) => {
        const [draft] = await draftsOf(database, [params.wordId]);
        return draft === undefined ? { kind: 'not-found' } : { kind: 'answer', answer: draft };
      }),
    )

    .on(
      POST_ROUTES.pick.method,
      POST_ROUTES.pick.path,
      studioRoute(POST_ROUTES.pick, async ({ body: { theme, count } }) => {
        const step = await pick(theme, count);
        if (step.kind === 'refused') return { kind: 'refused', status: 429, refusal: step.refusal };
        if (step.kind === 'taken') return { kind: 'not-found' };
        const result = step.ended;
        if (result.kind === 'too-few') return refused(422, 'TOO_FEW_WORDS');
        if (result.kind === 'failed') return refused(502, 'MODEL_FAILED');
        if (result.kind === 'malformed') return refused(502, 'MALFORMED');
        const answer: PostPick = {
          cover: result.value.cover,
          words: await draftsOf(database, result.value.wordIds),
        };
        return { kind: 'answer', answer };
      }),
    )

    .on(
      POST_ROUTES.make.method,
      POST_ROUTES.make.path,
      studioRoute(POST_ROUTES.make, async ({ body: carousel }) => {
        if (ports.renderer === undefined) return refused(503, 'NO_RENDERER');
        const pngs = await ports.renderer.postStills(carousel).catch(() => undefined);
        if (pngs?.length !== postSlideCount(carousel)) return refused(502, 'RENDER_FAILED');

        const id = randomUUID();
        const slides = pngs.map((bytes, at) => ({
          file: { bytes, mime: 'image/png' },
          fileName: slideName(at + 1),
        }));
        await Promise.all(
          slides.map(({ file }, at) => ports.files.put(slideKey(id, at + 1), file)),
        );
        const group = await postAlbum(carousel, slides);
        const [row] = await db
          .insert(studioPosts)
          .values({ id, createdAt: clock.now(), carousel, groupPost: group })
          .returning();
        if (row === undefined) throw new Error('the post was not stored');
        return { kind: 'answer', answer: itemOf(row) };
      }),
    )

    .on(
      POST_ROUTES.list.method,
      POST_ROUTES.list.path,
      studioRoute(POST_ROUTES.list, async () => {
        const rows = await db
          .select()
          .from(studioPosts)
          .orderBy(desc(studioPosts.createdAt))
          .limit(LISTED);
        return { kind: 'answer', answer: { items: rows.map(itemOf) } };
      }),
    )

    .on(POST_ROUTES.slide.method, POST_ROUTES.slide.path, async (c) => {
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

    .on(POST_ROUTES.zip.method, POST_ROUTES.zip.path, async (c) => {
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

    .on(
      POST_ROUTES.group.method,
      POST_ROUTES.group.path,
      studioRoute(POST_ROUTES.group, async ({ params }) => {
        const row = await stored(params.id);
        if (row === undefined) return { kind: 'not-found' };
        const group = await postAlbum(row.carousel, await slidesOf(row));
        const [updated] = await db
          .update(studioPosts)
          .set({ groupPost: group })
          .where(eq(studioPosts.id, row.id))
          .returning();
        return { kind: 'answer', answer: itemOf(updated ?? row) };
      }),
    );
}
