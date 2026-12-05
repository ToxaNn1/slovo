import type { RenderState } from '@slovo/contracts/studio';
import type { Clock } from '@slovo/server-core';
import { and, asc, desc, eq, isNotNull } from 'drizzle-orm';

import type { Database } from '../../database/database';
import { studioRenders } from '../../database/schema';
import type { StudioPorts } from '../studio-ports';
import { RENDER_ERRORS } from './render-queue-parts';
import {
  type RenderBase,
  type RenderRow as Row,
  type RenderSubject,
  sizeOf,
} from './render-subjects';

/** The ETA of one render before any was logged. */
export const DEFAULT_RENDER_SECONDS = 90;

/** How many of the last done server renders the ETA is the mean of. */
const ETA_SAMPLE = 10;

/** The Renders as the API shows them, each with its state drawn from its row. */
export interface RenderStates {
  rowOf(id: string): Promise<Row | undefined>;
  /** The Renders of the rows as the API shows them: a row of another kind or with no state is left out. */
  shownOf<Shown>(subject: RenderSubject<Shown>, rows: readonly Row[]): Promise<Shown[]>;
  /** The Render with the id as the API shows it; undefined when none of this kind. */
  shownById<Shown>(subject: RenderSubject<Shown>, id: string): Promise<Shown | undefined>;
}

export function createRenderStates({
  database: { db },
  clock,
  ports,
}: {
  database: Database;
  clock: Clock;
  ports: Pick<StudioPorts, 'files'>;
}): RenderStates {
  /** The mean server seconds of the last done renders. */
  async function meanSeconds(): Promise<number> {
    const rows = await db
      .select({ ms: studioRenders.durationMs })
      .from(studioRenders)
      .where(
        and(
          eq(studioRenders.status, 'done'),
          eq(studioRenders.renderer, 'server'),
          isNotNull(studioRenders.durationMs),
        ),
      )
      .orderBy(desc(studioRenders.finishedAt))
      .limit(ETA_SAMPLE);
    if (rows.length === 0) return DEFAULT_RENDER_SECONDS;
    return rows.reduce((sum, { ms }) => sum + (ms ?? 0), 0) / rows.length / 1000;
  }

  /**
   * The one drawing of Renders' states from their rows: a queued one with its
   * place and ETA, a rendering one with its progress and ETA, a done one with
   * its video, a failed one with its error. A done Render whose video the
   * cleanup deleted has none: undefined.
   */
  async function statesOf(rows: readonly Row[]): Promise<(RenderState | undefined)[]> {
    const waiting = rows.some(({ status }) => status === 'queued' || status === 'rendering');
    const [mean, queue, current] = waiting
      ? await Promise.all([
          meanSeconds(),
          db
            .select({ id: studioRenders.id })
            .from(studioRenders)
            .where(eq(studioRenders.status, 'queued'))
            .orderBy(asc(studioRenders.createdAt), asc(studioRenders.id)),
          db
            .select({ startedAt: studioRenders.startedAt })
            .from(studioRenders)
            .where(eq(studioRenders.status, 'rendering'))
            .limit(1),
        ])
      : [DEFAULT_RENDER_SECONDS, [], []];
    const positions = new Map(queue.map(({ id }, index) => [id, index + 1]));
    const now = clock.now();
    const since = (at: Date | null | undefined) =>
      at === null || at === undefined ? undefined : (now.getTime() - at.getTime()) / 1000;
    const runningSince = since(current[0]?.startedAt);
    const left = runningSince === undefined ? 0 : Math.max(0, mean - runningSince);
    return Promise.all(
      rows.map(async (row): Promise<RenderState | undefined> => {
        switch (row.status) {
          case 'done':
            if (row.videoKey === null) return undefined;
            return {
              status: 'done',
              by: row.renderer === 'browser' ? 'browser' : 'server',
              url: await ports.files.readUrl(row.videoKey),
              seconds: row.videoSeconds ?? 0,
              // Every done row has it: set as it finishes, and `off` on rows done before it.
              group: row.groupPost ?? 'off',
            };
          case 'failed':
            return { status: 'failed', error: row.error ?? RENDER_ERRORS.off };
          case 'rendering':
            return {
              status: 'rendering',
              progress: row.progress,
              etaSeconds: Math.max(0, Math.round(mean - (since(row.startedAt) ?? 0))),
            };
          default: {
            const position = positions.get(row.id) ?? 1;
            return { status: 'queued', position, etaSeconds: Math.round(left + position * mean) };
          }
        }
      }),
    );
  }

  async function shownOf<Shown>(
    subject: RenderSubject<Shown>,
    rows: readonly Row[],
  ): Promise<Shown[]> {
    const states = await statesOf(rows);
    const shown = await Promise.all(
      rows.map(async (row, index) => {
        const state = states[index];
        if (subject.idOf(row) === null || state === undefined) return undefined;
        const base: RenderBase = {
          id: row.id,
          size: sizeOf(row.size),
          createdAt: row.createdAt.toISOString(),
          state,
        };
        return subject.shown(row, base);
      }),
    );
    return shown.filter((render) => render !== undefined);
  }

  async function rowOf(id: string): Promise<Row | undefined> {
    const [row] = await db.select().from(studioRenders).where(eq(studioRenders.id, id));
    return row;
  }

  async function shownById<Shown>(
    subject: RenderSubject<Shown>,
    id: string,
  ): Promise<Shown | undefined> {
    const row = await rowOf(id);
    if (row === undefined) return undefined;
    const [render] = await shownOf(subject, [row]);
    return render;
  }

  return { rowOf, shownOf, shownById };
}
