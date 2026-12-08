import type { RenderCallback } from '@slovo/contracts/studio';
import type { Clock } from '@slovo/server-core';
import { eq } from 'drizzle-orm';

import { studioRenders } from '../../database/schema';
import type { StudioProblem } from '../limits/studio-limits';
import type { RenderGroupPost } from './render-queue-group-post';
import type { Locked, RenderLife, Tell } from './render-queue-life';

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
  locked,
  life,
  tell,
  groupPost,
  advance,
}: {
  clock: Clock;
  locked: Locked;
  life: Pick<RenderLife, 'progress' | 'failAttempt' | 'finish'>;
  tell: Tell;
  groupPost: Pick<RenderGroupPost, 'postFinished'>;
  advance: () => Promise<void>;
}): (callback: RenderCallback) => Promise<void> {
  return async function report({ renderId, outcome }) {
    const { problems, finished } = await locked(async (tx): Promise<Reported> => {
      const [row] = await tx.select().from(studioRenders).where(eq(studioRenders.id, renderId));
      if (row?.status !== 'rendering') return { problems: [], finished: false };
      const now = clock.now();
      switch (outcome.status) {
        case 'progress':
          await life.progress(tx, renderId, outcome.progress);
          return { problems: [], finished: false };
        case 'failed':
          return { problems: await life.failAttempt(tx, row, outcome.error, now), finished: false };
        case 'done':
          return life.finish(
            tx,
            row,
            { by: 'server', bytes: outcome.bytes, seconds: outcome.seconds },
            now,
          );
      }
    });
    await tell(problems);
    if (finished) await groupPost.postFinished(renderId);
    await advance();
  };
}
