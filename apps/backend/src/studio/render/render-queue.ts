import type { Clock } from '@slovo/server-core';
import { sql } from 'drizzle-orm';

import type { Database } from '../../database/database';
import type { StudioLimits } from '../limits/studio-limits';
import type { StudioPorts } from '../studio-ports';
import { createQueueAdvance } from './render-queue-advance';
import { createRenderGroupPost } from './render-queue-group-post';
import { createRenderLife, type Locked, type Tell } from './render-queue-life';
import { createRenderKinds, type ListFilter } from './render-queue-renders';
import { createRenderReport } from './render-queue-report';
import { createRenderStates } from './render-queue-states';
import { type RenderRow as Row, renderSubjects } from './render-subjects';

export type { PostAgainRefusal } from './render-queue-group-post';
export { RENDER_ERRORS } from './render-queue-life';
export type { ListFilter } from './render-queue-renders';
export { DEFAULT_RENDER_SECONDS } from './render-queue-states';

export interface RenderQueueDependencies {
  readonly database: Database;
  readonly clock: Clock;
  /** The writer writes a free-style video's caption for its group post. */
  readonly ports: Pick<StudioPorts, 'files' | 'renderer' | 'messenger' | 'writer'>;
  /** The server-render lock and the month's minutes; the owner hears of a failed render through them. */
  readonly limits: StudioLimits;
  /** The URL `studio-render` reports progress and the outcome to. */
  readonly callbackUrl: string;
  /** A page of the studio by its path, `/generations/<id>` say, for the group post's link. */
  readonly studioUrl: (path: string) => string;
  /**
   * The build of the free-style runtime this deploy renders with
   * (`readRuntimeBuild`): part of a free-style Render's revision, so a
   * runtime fix renders anew instead of handing back an old video.
   */
  readonly freestyleRuntime: string;
}

/**
 * The render queue of Студія Рупора (spec #2242, decision 10) over
 * `studio_renders`: one server render at a time, inside every guard. The
 * guards are checked on every call, so a client asking for its Render moves
 * the queue on: a render past 10 minutes is tried once more, then fails and
 * the browser renders it. It only wires its private parts: the Render's life
 * (the one writer of its `status`), the queue moving on, the Renders' states,
 * the group post, the reports and the Renders of each kind.
 */
export function createRenderQueue({
  database,
  clock,
  ports,
  limits,
  callbackUrl,
  studioUrl,
  freestyleRuntime,
}: RenderQueueDependencies) {
  const subjects = renderSubjects({
    database,
    clock,
    ports,
    limits,
    studioUrl,
    freestyleRuntime,
  });
  /** The kinds the queue still renders; a Scenario's Render is only shown and posted again. */
  const renderable = [subjects.overlay, subjects.freestyle] as const;
  const subjectOf = (row: Row) =>
    [...renderable, subjects.scenario].find((subject) => subject.idOf(row) !== null);

  /** Every write of the queue runs one at a time. */
  const locked: Locked = (work) =>
    database.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('studio_renders'))`);
      return work(tx);
    });

  const tell: Tell = async (problems) => {
    for (const problem of problems) await limits.tell(problem);
  };

  const life = createRenderLife({ limits });
  const advance = createQueueAdvance({
    clock,
    ports,
    limits,
    callbackUrl,
    renderable,
    locked,
    life,
    tell,
  });
  const states = createRenderStates({ database, clock, ports });
  const groupPost = createRenderGroupPost({ database, ports, subjectOf, states });
  const { rendersOf, listOf } = createRenderKinds({
    database,
    clock,
    ports,
    locked,
    life,
    advance,
    states,
    groupPost,
  });

  return {
    /** The Renders of each kind the queue renders, behind one interface. */
    renders: {
      overlay: rendersOf(subjects.overlay),
      freestyle: rendersOf(subjects.freestyle),
      /** A Scenario's Renders, made before #2365: only listed, for the history. */
      scenario: { list: (filter: ListFilter) => listOf(subjects.scenario, filter) },
    },

    /** What `studio-render` reports: `createRenderReport`. */
    report: createRenderReport({ clock, locked, life, tell, groupPost, advance }),

    /** «Надіслати ще раз»: `RenderGroupPost.postAgain`. */
    postAgain: groupPost.postAgain,
  };
}

export type RenderQueue = ReturnType<typeof createRenderQueue>;
