import type { Clock } from '@slovo/server-core';
import { asc, eq } from 'drizzle-orm';

import { studioRenders } from '../../database/schema';
import type { StudioLimits } from '../limits/studio-limits';
import type { StudioPorts } from '../studio-ports';
import type { RenderAttempts } from './render-queue-attempts';
import {
  type Advance,
  type Locked,
  RENDER_ERRORS,
  type Tell,
  videoKey,
} from './render-queue-parts';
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
  readonly attempts: RenderAttempts;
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
  attempts,
  tell,
}: QueueAdvanceDependencies): Advance {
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
        const messages = await attempts.sweep(tx, now);
        const [busy] = await tx
          .select({ id: studioRenders.id })
          .from(studioRenders)
          .where(eq(studioRenders.status, 'rendering'))
          .limit(1);
        if (busy !== undefined) return { messages, started: undefined };
        const closed = await closedBecause(tx);
        if (closed !== undefined) {
          await tx
            .update(studioRenders)
            .set({ status: 'failed', finishedAt: now, error: closed })
            .where(eq(studioRenders.status, 'queued'));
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
          // A Scenario's Render queued before #2365: the server no longer makes one.
          await tx
            .update(studioRenders)
            .set({ status: 'failed', finishedAt: now, error: RENDER_ERRORS.scenario })
            .where(eq(studioRenders.id, next.id));
        }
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
          return attempts.fail(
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
