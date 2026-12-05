import type { HistoryItem, HistoryPage, Rating, Render } from '@slovo/contracts/studio';
import { and, desc, inArray, or, sql } from 'drizzle-orm';

import type { Database } from '../../database/database';
import { studioGenerations, studioRatings } from '../../database/schema';
import { generationOf } from '../generation/generation-row';
import type { RenderQueue } from '../render/render-queue';
import { verdictOf } from './ratings';

/** The Renders the history shows: a Scenario's, as the render queue draws them. */
export type HistoryRenders = Pick<RenderQueue['renders'], 'scenario'>;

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
  renders: HistoryRenders,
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
  const [newestFirst, ratings] = await Promise.all([
    renders.scenario.list({ subjects: ids }),
    ids.length === 0
      ? []
      : db.select().from(studioRatings).where(inArray(studioRatings.generationId, ids)),
  ]);
  const oldestFirst = newestFirst.toReversed();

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
      generation: generationOf(generation),
      renders: oldestFirst.filter((render: Render) => render.generationId === generation.id),
      ratings:
        generation.request.subject.kind === 'word'
          ? generation.scenarios.map((_, index) => rated.get(index) ?? null)
          : [],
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
