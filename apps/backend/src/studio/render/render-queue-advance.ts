import type { Clock } from '@slovo/server-core';
import { asc, eq } from 'drizzle-orm';

import { studioRenders } from '../../database/schema';
import type { StudioLimits } from '../limits/studio-limits';
import type { StudioPorts } from '../studio-ports';
import {
  type Locked,
  RENDER_ERRORS,
  type RenderLife,
  type Tell,
  videoKey,
} from './render-queue-life';
import type { RenderableSubject, RenderRow as Row, Tx } from './render-subjects';

export interface QueueAdvanceDependencies {
  readonly clock: Clock;
  readonly ports: Pick<StudioPorts, 'files' | 'renderer'>;
  readonly limits: Pick<StudioLimits, 'serverRender'>;
  /** The URL `studio-render` reports progress and the outcome to. */
  readonly callbackUrl: string;
  /** The kinds the queue still renders. */
  readonly renderable: readonly RenderableSubject<never, unknown>[];
  readonly locked: Locked;
  readonly life: RenderLife;
  readonly tell: Tell;
}

/**
 * The queue moving on: sweeps the late renders, and starts the oldest queued
 * one when none is rendering. Every queued render fails over to the browser
 * while the server render is closed.
 */
export function createQueueAdvance({
  clock,
  ports,
  limits,
  callbackUrl,
  renderable,
  locked,
  life,
  tell,
}: QueueAdvanceDependencies): () => Promise<void> {
  /** Why no server render may start now, or undefined when one may. */
  async function closedBecause(tx: Tx): Promise<string | undefined> {
    if (ports.renderer === undefined) return RENDER_ERRORS.off;
    const closed = await limits.serverRender(tx).closed();
    return closed === undefined ? undefined : RENDER_ERRORS[closed];
  }

  return async function advance(): Promise<void> {
    for (;;) {
      const step = await locked(async (tx) => {
        const now = clock.now();
        const messages = await life.sweep(tx, now);
        const [busy] = await tx
          .select({ id: studioRenders.id })
          .from(studioRenders)
          .where(eq(studioRenders.status, 'rendering'))
          .limit(1);
        if (busy !== undefined) return { messages, started: undefined };
        const closed = await closedBecause(tx);
        if (closed !== undefined) {
          await life.closeQueue(tx, closed, now);
          return { messages, started: undefined };
        }
        let next: Row | undefined;
        let subject: RenderableSubject<never, unknown> | undefined;
        for (;;) {
          [next] = await tx
            .select()
            .from(studioRenders)
            .where(eq(studioRenders.status, 'queued'))
            .orderBy(asc(studioRenders.createdAt), asc(studioRenders.id))
            .limit(1);
          if (next === undefined) return { messages, started: undefined };
          const of = next;
          subject = renderable.find((kind) => kind.idOf(of) !== null);
          if (subject !== undefined) break;
          await life.failScenario(tx, next.id, now);
        }
        const row = await life.start(tx, next, now);
        const job = {
          ...(await subject.job(tx, row)),
          renderId: row.id,
          uploadUrl: await ports.files.uploadUrl(videoKey(row.id)),
          callbackUrl,
        };
        return { messages, started: { row, job } };
      });
      await tell(step.messages);
      if (step.started === undefined || ports.renderer === undefined) return;
      try {
        await ports.renderer.start(step.started.job);
        return;
      } catch (cause) {
        const error = cause instanceof Error ? cause.message : String(cause);
        const problems = await locked(async (tx) => {
          const [row] = await tx
            .select()
            .from(studioRenders)
            .where(eq(studioRenders.id, step.started.row.id));
          if (row?.status !== 'rendering') return [];
          return life.failAttempt(
            tx,
            row,
            `studio-render did not take the job: ${error}`,
            clock.now(),
          );
        });
        await tell(problems);
      }
    }
  };
}
