import type {
  HistoryItem,
  HistoryPage,
  Rating,
  Render,
  RenderState,
  Size,
} from '@slovo/contracts/studio';
import { SIZES } from '@slovo/contracts/studio';
import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';

import type { Database } from '../../database/database';
import { studioGenerations, studioRatings, studioRenders } from '../../database/schema';
import type { StudioFiles } from '../studio-ports';
import { verdictOf } from './ratings';

const PAGE = 20;

/** Where a page ends: the last Generation's time and id, as an opaque string. */
interface Cursor {
  readonly at: Date;
  readonly id: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const cursorText = ({ at, id }: Cursor) =>
  Buffer.from(`${at.toISOString()}|${id}`).toString('base64url');

/** The cursor in a text, or undefined when it is none of ours. */
export function readCursor(text: string): Cursor | undefined {
  const [iso, id, ...rest] = Buffer.from(text, 'base64url').toString('utf8').split('|');
  if (iso === undefined || id === undefined || rest.length > 0 || !UUID.test(id)) return undefined;
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) || at.toISOString() !== iso ? undefined : { at, id };
}

const literal = (text: string) => text.replace(/[\\%_]/g, (char) => `\\${char}`);

/**
 * The shared history: every Generation newest first, with its Renders and the
 * rating of each Scenario; `q` keeps those whose word or idea holds it. A
 * Render whose video the cleanup deleted is left out.
 */
export async function historyPage(
  { db }: Database,
  files: StudioFiles,
  { q, cursor }: { q: string | undefined; cursor: Cursor | undefined },
): Promise<HistoryPage> {
  const subject = sql`${studioGenerations.request}->'subject'`;
  const needle = q === undefined ? undefined : `%${literal(q.toLocaleLowerCase('uk'))}%`;
  const rows = await db
    .select()
    .from(studioGenerations)
    .where(
      and(
        needle === undefined
          ? undefined
          : or(
              sql`lower(${subject}->>'lemma') like ${needle}`,
              sql`lower(${subject}->>'text') like ${needle}`,
            ),
        cursor === undefined
          ? undefined
          : sql`(${studioGenerations.createdAt}, ${studioGenerations.id}) < (${cursor.at.toISOString()}::timestamptz, ${cursor.id}::uuid)`,
      ),
    )
    .orderBy(desc(studioGenerations.createdAt), desc(studioGenerations.id))
    .limit(PAGE + 1);
  const generations = rows.slice(0, PAGE);
  const last = generations.at(-1);
  const ids = generations.map(({ id }) => id);
  const [renders, ratings, queue] = await Promise.all([
    ids.length === 0
      ? []
      : db
          .select()
          .from(studioRenders)
          .where(inArray(studioRenders.generationId, ids))
          .orderBy(asc(studioRenders.createdAt), asc(studioRenders.id)),
    ids.length === 0
      ? []
      : db.select().from(studioRatings).where(inArray(studioRatings.generationId, ids)),
    db
      .select({ id: studioRenders.id })
      .from(studioRenders)
      .where(eq(studioRenders.status, 'queued'))
      .orderBy(asc(studioRenders.createdAt), asc(studioRenders.id)),
  ]);
  const positions = new Map(queue.map(({ id }, index) => [id, index + 1]));
  const states = await Promise.all(renders.map((render) => stateOf(render, files, positions)));

  const items = generations.map((generation): HistoryItem => {
    const rated = new Map(
      ratings
        .filter((rating) => rating.generationId === generation.id)
        .map((rating): [number, Rating] => [
          rating.scenario,
          { verdict: verdictOf(rating.verdict), reason: rating.reason },
        ]),
    );
    return {
      generation: {
        id: generation.id,
        createdAt: generation.createdAt.toISOString(),
        request: generation.request,
        status: generationStatusOf(generation.status),
        error: generation.error,
        scenarios: generation.scenarios,
        costUsd: generation.costUsd,
      },
      renders: renders.flatMap((render, index): Render[] => {
        const state = states[index];
        if (
          render.generationId !== generation.id ||
          render.scenario === null ||
          state === undefined
        )
          return [];
        return [
          {
            id: render.id,
            generationId: generation.id,
            scenario: render.scenario,
            size: sizeOf(render.size),
            createdAt: render.createdAt.toISOString(),
            state,
          },
        ];
      }),
      ratings: generation.scenarios.map((_, index) => rated.get(index) ?? null),
    };
  });
  return {
    items,
    next:
      rows.length > PAGE && last !== undefined
        ? cursorText({ at: last.createdAt, id: last.id })
        : null,
  };
}

type RenderRow = typeof studioRenders.$inferSelect;

/** What the studio shows of a Render; undefined once its video is gone. */
async function stateOf(
  render: RenderRow,
  files: StudioFiles,
  positions: ReadonlyMap<string, number>,
): Promise<RenderState | undefined> {
  switch (render.status) {
    case 'queued':
      return { status: 'queued', position: positions.get(render.id) ?? 1, etaSeconds: 0 };
    case 'rendering':
      return { status: 'rendering', progress: render.progress, etaSeconds: 0 };
    case 'done':
      if (render.videoKey === null) return undefined;
      return {
        status: 'done',
        by: render.renderer === 'browser' ? 'browser' : 'server',
        url: await files.readUrl(render.videoKey),
        seconds: render.videoSeconds ?? 0,
        // Every done row has it: set as it finishes, and `off` on rows done before it.
        group: render.groupPost ?? 'off',
      };
    default:
      return { status: 'failed', error: (render.error ?? '').slice(0, 600) };
  }
}

/** The table's checks keep these columns to the contract's values. */
const sizeOf = (size: string): Size => SIZES.find((known) => known === size) ?? '9:16';

const generationStatusOf = (status: string): HistoryItem['generation']['status'] =>
  status === 'generating' || status === 'failed' ? status : 'ready';
