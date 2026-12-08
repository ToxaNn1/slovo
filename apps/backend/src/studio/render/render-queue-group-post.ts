import { and, eq } from 'drizzle-orm';

import type { Database } from '../../database/database';
import { studioRenders } from '../../database/schema';
import type { GroupPostOutcome } from '../studio-ports';
import type { RenderStates } from './render-queue-states';
import type { RenderPost } from './render-post';
import type { RenderRow as Row } from './render-subjects';

/** Why a done Render could not be posted to the group again. */
export type PostAgainRefusal = 'no-render' | 'not-done';

/** The group post of done Renders (spec #2242, decision 7). */
export interface RenderGroupPost {
  /** Posts a Render that has just finished, and records how it ended. */
  readonly postFinished: (renderId: string) => Promise<void>;
  /**
   * «Надіслати ще раз»: posts a done Render of any kind to the group again
   * and records how it ended.
   */
  readonly postAgain: (
    id: string,
  ) => Promise<{ ok: true; outcome: GroupPostOutcome } | { ok: false; refusal: PostAgainRefusal }>;
}

export function createRenderGroupPost({
  database: { db },
  post,
  states,
}: {
  database: Database;
  /** The group post, which reacts to a done Render. */
  post: RenderPost;
  states: Pick<RenderStates, 'rowOf'>;
}): RenderGroupPost {
  /**
   * Hands a done Render, a Scenario's, an overlay's or a free-style video's,
   * to the group post and records how it ended. A post that fails leaves
   * the Render done.
   */
  async function postToGroup(row: Row): Promise<GroupPostOutcome> {
    const outcome = await post(row).catch((): GroupPostOutcome => 'failed');
    await db
      .update(studioRenders)
      .set({ groupPost: outcome })
      .where(and(eq(studioRenders.id, row.id), eq(studioRenders.status, 'done')));
    return outcome;
  }

  return {
    postFinished: async (renderId) => {
      const row = await states.rowOf(renderId);
      if (row !== undefined) await postToGroup(row);
    },

    postAgain: async (id) => {
      const row = await states.rowOf(id);
      if (row === undefined) return { ok: false, refusal: 'no-render' };
      if (row.status !== 'done') return { ok: false, refusal: 'not-done' };
      await db
        .update(studioRenders)
        .set({ groupPost: 'pending' })
        .where(eq(studioRenders.id, row.id));
      return { ok: true, outcome: await postToGroup(row) };
    },
  };
}
