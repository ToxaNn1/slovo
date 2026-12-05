import { SIZES } from '@slovo/contracts/studio';
import { and, eq } from 'drizzle-orm';

import type { Database } from '../../database/database';
import { studioRenders } from '../../database/schema';
import type { GroupPostOutcome, StudioPorts } from '../studio-ports';
import { groupPost } from '../telegram/group-post';
import type { RenderStates } from './render-queue-states';
import type { RenderRow as Row, RenderSubject } from './render-subjects';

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
  ports,
  subjectOf,
  states,
}: {
  database: Database;
  ports: Pick<StudioPorts, 'files' | 'messenger'>;
  /** The subject of the row's kind, a Scenario's included. */
  subjectOf: (row: Row) => RenderSubject<unknown> | undefined;
  states: Pick<RenderStates, 'rowOf'>;
}): RenderGroupPost {
  /**
   * Posts a done Render, a Scenario's, an overlay's or a free-style video's,
   * to the shared group and records how it ended. A post that fails leaves
   * the Render done: the studio offers «Надіслати ще раз», and the video is
   * downloaded from the studio all the same.
   */
  async function postToGroup(row: Row): Promise<GroupPostOutcome> {
    let outcome: GroupPostOutcome = 'failed';
    try {
      const posted = await subjectOf(row)?.posted(row);
      const video =
        posted === undefined || row.videoKey === null
          ? undefined
          : await ports.files.get(row.videoKey);
      if (posted !== undefined && video !== undefined)
        outcome = await ports.messenger.postToGroup(
          groupPost({ ...posted, size: SIZES.find((size) => size === row.size) ?? '9:16', video }),
        );
    } catch {
      // Telegram or R2 failing is a failed post; the Render stays as it is.
    }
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
