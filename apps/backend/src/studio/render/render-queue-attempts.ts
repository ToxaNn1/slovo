import { RENDER_MAX_SECONDS } from '@slovo/contracts/studio';
import { and, eq, lt } from 'drizzle-orm';

import { studioRenders } from '../../database/schema';
import type { StudioLimits, StudioProblem } from '../limits/studio-limits';
import { RENDER_ERRORS, spent } from './render-queue-parts';
import type { RenderRow, Tx } from './render-subjects';

/** A server render is tried this many times before the browser renders. */
const RENDER_ATTEMPTS = 2;

/** The attempts of server renders: a failed or late one is tried once more, then fails the Render. */
export interface RenderAttempts {
  /** One attempt failed: try once more, or fail the Render and count it. */
  fail(tx: Tx, row: RenderRow, error: string, now: Date): Promise<StudioProblem[]>;
  /** Fails, or retries, every render that ran past its time. */
  sweep(tx: Tx, now: Date): Promise<StudioProblem[]>;
}

export function createRenderAttempts({
  limits,
}: {
  limits: Pick<StudioLimits, 'serverRender'>;
}): RenderAttempts {
  async function fail(tx: Tx, row: RenderRow, error: string, now: Date): Promise<StudioProblem[]> {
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

  async function sweep(tx: Tx, now: Date): Promise<StudioProblem[]> {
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
    for (const row of late) problems.push(...(await fail(tx, row, RENDER_ERRORS.timeout, now)));
    return problems;
  }

  return { fail, sweep };
}
