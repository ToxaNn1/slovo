import type { Size } from '@slovo/contracts/studio';
import type { Clock } from '@slovo/server-core';
import { and, desc, eq, inArray, isNotNull, ne } from 'drizzle-orm';

import type { Database } from '../../database/database';
import { studioRenders } from '../../database/schema';
import type { StudioPorts } from '../studio-ports';
import type { RenderGroupPost } from './render-queue-group-post';
import { type Advance, type ListFilter, type Locked, spent, videoKey } from './render-queue-parts';
import type { RenderStates } from './render-queue-states';
import type { RenderableSubject, RenderRow as Row, RenderSubject } from './render-subjects';

export interface RenderKindsDependencies {
  readonly database: Database;
  readonly clock: Clock;
  readonly ports: Pick<StudioPorts, 'files'>;
  readonly locked: Locked;
  readonly advance: Advance;
  readonly states: RenderStates;
  readonly groupPost: Pick<RenderGroupPost, 'postFinished'>;
}

/** The Renders of each kind behind one interface: asked for, followed, listed and kept from the browser. */
export function createRenderKinds({
  database: { db },
  clock,
  ports,
  locked,
  advance,
  states,
  groupPost,
}: RenderKindsDependencies) {
  /** Keeps the browser's MP4 of a row that is not done, as made in the browser. */
  async function keepBrowserVideo(
    subject: RenderableSubject<never, unknown>,
    row: Row,
    bytes: Uint8Array,
  ): Promise<void> {
    if (row.status === 'done') return;
    const seconds = await subject.seconds(row);
    await ports.files.put(videoKey(row.id), { bytes, mime: 'video/mp4' });
    const now = clock.now();
    const finished = await locked((tx) =>
      tx
        .update(studioRenders)
        .set({
          status: 'done',
          renderer: 'browser',
          progress: 1,
          finishedAt: now,
          groupPost: 'pending',
          durationMs: row.status === 'rendering' ? spent(row, now) : row.durationMs,
          videoKey: videoKey(row.id),
          videoBytes: bytes.byteLength,
          videoSeconds: seconds,
        })
        .where(
          and(
            eq(studioRenders.id, row.id),
            inArray(studioRenders.status, ['queued', 'rendering', 'failed']),
          ),
        )
        .returning({ id: studioRenders.id }),
    );
    if (finished.length > 0) await groupPost.postFinished(row.id);
    await advance();
  }

  /** The Renders of a kind as they are now, newest first, the queue moved on first. */
  async function listOf<Shown>(
    subject: RenderSubject<Shown>,
    { subjects: ids, limit }: ListFilter,
  ): Promise<Shown[]> {
    if (ids?.length === 0) return [];
    await advance();
    const query = db
      .select()
      .from(studioRenders)
      .where(ids === undefined ? isNotNull(subject.column) : inArray(subject.column, [...ids]))
      .orderBy(desc(studioRenders.createdAt), desc(studioRenders.id));
    return states.shownOf(subject, await (limit === undefined ? query : query.limit(limit)));
  }

  /**
   * One interface for every kind the queue renders: asks for a Render of a
   * subject in a size, follows it, lists them and keeps the browser's MP4.
   */
  function rendersOf<Ask, Shown>(subject: RenderableSubject<Ask, Shown>) {
    return {
      /**
       * Asks for a Render of the subject in a size. A Render of the same
       * subject and size that has not failed is returned as it is.
       */
      async request(
        ask: Ask,
        size: Size,
      ): Promise<{ ok: true; created: boolean; render: Shown } | { ok: false }> {
        const made = await locked(async (tx) => {
          const found = await subject.find(tx, ask);
          if (found === undefined) return { ok: false } as const;
          const [kept] = await tx
            .select({ id: studioRenders.id })
            .from(studioRenders)
            .where(
              and(found.same, eq(studioRenders.size, size), ne(studioRenders.status, 'failed')),
            )
            .limit(1);
          if (kept !== undefined) return { ok: true, created: false, id: kept.id } as const;
          const [row] = await tx
            .insert(studioRenders)
            .values({ ...found.values, size, createdAt: clock.now(), status: 'queued' })
            .returning({ id: studioRenders.id });
          if (row === undefined) throw new Error('the render was not made');
          return { ok: true, created: true, id: row.id } as const;
        });
        if (!made.ok) return made;
        await advance();
        const render = await states.shownById(subject, made.id);
        if (render === undefined) throw new Error('the render is gone');
        return { ok: true, created: made.created, render };
      },

      /** The Render with the id as it is now, the queue moved on first; undefined when none of this kind. */
      async get(id: string): Promise<Shown | undefined> {
        await advance();
        return states.shownById(subject, id);
      },

      list: (filter: ListFilter) => listOf(subject, filter),

      /**
       * Keeps the MP4 the browser made for a Render that is not done, as
       * made in the browser. A server render still running for it is dropped.
       */
      async browserVideo(id: string, bytes: Uint8Array): Promise<Shown | undefined> {
        const row = await states.rowOf(id);
        if (row === undefined || subject.idOf(row) === null) return undefined;
        await keepBrowserVideo(subject, row, bytes);
        return states.shownById(subject, id);
      },
    };
  }

  return { rendersOf, listOf };
}
