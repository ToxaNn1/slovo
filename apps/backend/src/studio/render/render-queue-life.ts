import { RENDER_MAX_SECONDS } from '@slovo/contracts/studio';
import { and, eq, lt, ne } from 'drizzle-orm';

import { studioRenders } from '../../database/schema';
import type { StudioLimits, StudioProblem } from '../limits/studio-limits';
import type { RenderRow, Tx } from './render-subjects';

/** Where the finished videos sit in R2. */
const RENDERS_FOLDER = 'studio/renders/';

/** A server render is tried this many times before the browser renders. */
const RENDER_ATTEMPTS = 2;

export const RENDER_ERRORS = {
  off: 'server render is off: render it in the browser',
  cap: 'the server minutes of this month are spent: render it in the browser',
  timeout: 'the server render took over 10 minutes',
  scenario: 'a Scenario is no longer rendered: make its video as a free-style video',
} as const;

/** Where the video of a Render sits in R2. */
export const videoKey = (renderId: string) => `${RENDERS_FOLDER}${renderId}.mp4`;

/** Runs a write of the queue in a transaction, one at a time. */
export type Locked = <T>(work: (tx: Tx) => Promise<T>) => Promise<T>;

/** Tells the owner of the problems, one after another. */
export type Tell = (problems: readonly StudioProblem[]) => Promise<void>;

/** The video a Render was made into: by `studio-render`, or by the browser. */
export interface MadeVideo {
  readonly by: 'server' | 'browser';
  readonly bytes: number;
  readonly seconds: number;
}

/** Ends the current attempt of a rendering row with its server time logged. */
function spent(row: RenderRow, now: Date): number {
  const ms = row.startedAt === null ? 0 : Math.max(0, now.getTime() - row.startedAt.getTime());
  return (row.durationMs ?? 0) + ms;
}

/**
 * The life of a Render: queued → rendering → done, or back to queued for one
 * more attempt, or failed so the browser renders it; a failed or waiting one
 * the browser made is done too. The only writer of a Render's `status`; every
 * transition takes the queue's transaction.
 */
export interface RenderLife {
  /** Queues a new Render of the values; its id. */
  queue(tx: Tx, values: Omit<typeof studioRenders.$inferInsert, 'status'>): Promise<string>;
  /** Starts the server render of a queued row, one attempt more. */
  start(tx: Tx, row: RenderRow, now: Date): Promise<RenderRow>;
  /** The progress `studio-render` reports of a rendering row. */
  progress(tx: Tx, id: string, progress: number): Promise<void>;
  /** One attempt failed: queued for one more, or failed and counted. */
  failAttempt(tx: Tx, row: RenderRow, error: string, now: Date): Promise<StudioProblem[]>;
  /** Fails, or tries once more, every render that ran past `RENDER_MAX_SECONDS`. */
  sweep(tx: Tx, now: Date): Promise<StudioProblem[]>;
  /** The server render is closed: every queued Render fails over to the browser. */
  closeQueue(tx: Tx, error: string, now: Date): Promise<void>;
  /** A Scenario's Render queued before #2365: the server no longer makes one. */
  failScenario(tx: Tx, id: string, now: Date): Promise<void>;
  /**
   * The Render is done with its video, unless it already was; whether it just
   * finished. A server render's minutes are counted; the owner's problems are
   * returned with it.
   */
  finish(
    tx: Tx,
    row: RenderRow,
    video: MadeVideo,
    now: Date,
  ): Promise<{ finished: boolean; problems: StudioProblem[] }>;
}

export function createRenderLife({
  limits,
}: {
  limits: Pick<StudioLimits, 'serverRender'>;
}): RenderLife {
  async function failAttempt(
    tx: Tx,
    row: RenderRow,
    error: string,
    now: Date,
  ): Promise<StudioProblem[]> {
    const durationMs = spent(row, now);
    if (row.attempts < RENDER_ATTEMPTS) {
      await tx
        .update(studioRenders)
        .set({ status: 'queued', progress: 0, startedAt: null, durationMs, error })
        .where(eq(studioRenders.id, row.id));
      return [];
    }
    const failure = `the server render failed twice: ${error}`.slice(0, 600);
    await tx
      .update(studioRenders)
      .set({ status: 'failed', finishedAt: now, durationMs, error: failure })
      .where(eq(studioRenders.id, row.id));
    return [
      // No Render of a Generation renders any more: the owner reads the error alone.
      { kind: 'render-failed', word: '', error },
      ...(await limits.serverRender(tx).failed()),
    ];
  }

  return {
    async queue(tx, values) {
      const [row] = await tx
        .insert(studioRenders)
        .values({ ...values, status: 'queued' })
        .returning({ id: studioRenders.id });
      if (row === undefined) throw new Error('the render was not made');
      return row.id;
    },

    async start(tx, next, now) {
      const [row] = await tx
        .update(studioRenders)
        .set({
          status: 'rendering',
          renderer: 'server',
          attempts: next.attempts + 1,
          startedAt: now,
          progress: 0,
        })
        .where(eq(studioRenders.id, next.id))
        .returning();
      if (row === undefined) throw new Error('the queued render is gone');
      return row;
    },

    async progress(tx, id, progress) {
      await tx.update(studioRenders).set({ progress }).where(eq(studioRenders.id, id));
    },

    failAttempt,

    async sweep(tx, now) {
      const late = await tx
        .select()
        .from(studioRenders)
        .where(
          and(
            eq(studioRenders.status, 'rendering'),
            lt(studioRenders.startedAt, new Date(now.getTime() - RENDER_MAX_SECONDS * 1000)),
          ),
        );
      const problems: StudioProblem[] = [];
      for (const row of late) {
        problems.push(...(await failAttempt(tx, row, RENDER_ERRORS.timeout, now)));
      }
      return problems;
    },

    async closeQueue(tx, error, now) {
      await tx
        .update(studioRenders)
        .set({ status: 'failed', finishedAt: now, error })
        .where(eq(studioRenders.status, 'queued'));
    },

    async failScenario(tx, id, now) {
      await tx
        .update(studioRenders)
        .set({ status: 'failed', finishedAt: now, error: RENDER_ERRORS.scenario })
        .where(eq(studioRenders.id, id));
    },

    async finish(tx, row, video, now) {
      // A Render the browser made while it waited keeps the server time it had.
      const durationMs = row.status === 'rendering' ? spent(row, now) : row.durationMs;
      const finished = await tx
        .update(studioRenders)
        .set({
          status: 'done',
          renderer: video.by,
          progress: 1,
          finishedAt: now,
          groupPost: 'pending',
          durationMs,
          videoKey: videoKey(row.id),
          videoBytes: video.bytes,
          videoSeconds: video.seconds,
          error: null,
        })
        .where(and(eq(studioRenders.id, row.id), ne(studioRenders.status, 'done')))
        .returning({ id: studioRenders.id });
      if (finished.length === 0) return { finished: false, problems: [] };
      const problems =
        video.by === 'server' ? await limits.serverRender(tx).done(durationMs ?? 0, now) : [];
      return { finished: true, problems };
    },
  };
}
