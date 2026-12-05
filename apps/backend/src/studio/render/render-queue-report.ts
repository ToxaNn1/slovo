import type { RenderCallback } from '@slovo/contracts/studio';
import type { Clock } from '@slovo/server-core';
import { eq } from 'drizzle-orm';

import { studioRenders } from '../../database/schema';
import type { StudioLimits, StudioProblem } from '../limits/studio-limits';
import type { RenderAttempts } from './render-queue-attempts';
import type { RenderGroupPost } from './render-queue-group-post';
import { type Advance, type Locked, spent, type Tell, videoKey } from './render-queue-parts';

/** What a report changed: the owner's problems, and whether the Render just finished. */
interface Reported {
  readonly problems: StudioProblem[];
  readonly finished: boolean;
}

/**
 * Takes what `studio-render` reports. Only a rendering Render takes it: a
 * report on a Render that ended (late, or made in the browser) is dropped.
 */
export function createRenderReport({
  clock,
  limits,
  locked,
  attempts,
  tell,
  groupPost,
  advance,
}: {
  clock: Clock;
  limits: Pick<StudioLimits, 'serverRender'>;
  locked: Locked;
  attempts: Pick<RenderAttempts, 'fail'>;
  tell: Tell;
  groupPost: Pick<RenderGroupPost, 'postFinished'>;
  advance: Advance;
}): (callback: RenderCallback) => Promise<void> {
  return async function report({ renderId, outcome }) {
    const { problems, finished } = await locked(async (tx): Promise<Reported> => {
      const [row] = await tx.select().from(studioRenders).where(eq(studioRenders.id, renderId));
      if (row?.status !== 'rendering') return { problems: [], finished: false };
      const now = clock.now();
      switch (outcome.status) {
        case 'progress':
          await tx
            .update(studioRenders)
            .set({ progress: outcome.progress })
            .where(eq(studioRenders.id, renderId));
          return { problems: [], finished: false };
        case 'failed':
          return { problems: await attempts.fail(tx, row, outcome.error, now), finished: false };
        case 'done': {
          const durationMs = spent(row, now);
          await tx
            .update(studioRenders)
            .set({
              status: 'done',
              renderer: 'server',
              progress: 1,
              finishedAt: now,
              groupPost: 'pending',
              durationMs,
              videoKey: videoKey(row.id),
              videoBytes: outcome.bytes,
              videoSeconds: outcome.seconds,
              error: null,
            })
            .where(eq(studioRenders.id, renderId));
          const problems = await limits.serverRender(tx).done(durationMs, now);
          return { problems, finished: true };
        }
      }
    });
    await tell(problems);
    if (finished) await groupPost.postFinished(renderId);
    await advance();
  };
}
