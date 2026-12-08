/**
 * The free-style videos as rows: read, listed with their video and renders,
 * claimed for a rewrite and updated by a step.
 */
import {
  FREESTYLE_EXAMPLES,
  type Freestyle,
  type FreestyleItem,
  type FreestyleRender,
} from '@slovo/contracts/studio';
import type { Clock } from '@slovo/server-core';
import { and, desc, eq, gt, isNotNull, sql } from 'drizzle-orm';
import type { PgUpdateSetSource } from 'drizzle-orm/pg-core';
import { z } from 'zod';

import type { Database } from '../../database/database';
import { studioFreestyles } from '../../database/schema';
import { statusOf, stepTable, type ModelSteps, type Spent } from '../model-step';
import type { RenderQueue } from '../render/render-queue';
import type { StudioPorts } from '../studio-ports';
import type { ModuleExample } from './ask';
import { freestyleVideoOf, type FreestyleRow } from './video';

export interface FreestyleDependencies {
  readonly database: Database;
  readonly clock: Clock;
  readonly ports: Pick<StudioPorts, 'files' | 'renderer'>;
  readonly queue: Pick<RenderQueue['renders'], 'freestyle'>;
  readonly steps: Pick<ModelSteps, 'inBackground'>;
}

export const NOT_FOUND = { code: 'NOT_FOUND' } as const;
export const Id = z.uuid();

/** The columns a step of a free-style video changes; its cost is a SQL sum. */
export type FreestyleUpdate = PgUpdateSetSource<typeof studioFreestyles>;

/**
 * The free-style videos a paid step makes or reworks: a new one fails when
 * its step breaks; a rewritten or repaired one keeps its last module.
 */
export const FREESTYLES = stepTable(studioFreestyles, gt(studioFreestyles.version, 0));

function freestyleOf(row: FreestyleRow): Freestyle {
  return {
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    request: row.request,
    status: statusOf(row.status),
    error: row.error,
    module: row.module,
    version: row.version,
    repaired: row.repaired,
    costUsd: row.costUsd,
    rating:
      row.verdict === 'good' || row.verdict === 'bad'
        ? { verdict: row.verdict, reason: row.reason }
        : null,
  };
}

/** The video's cost grows by what a step's calls cost. */
export const costOf = (spent: Spent): FreestyleUpdate => ({
  costUsd: sql`${studioFreestyles.costUsd} + ${spent.costUsd}`,
});

export function createFreestyleStore({
  database,
  ports,
  queue,
}: Pick<FreestyleDependencies, 'database' | 'ports' | 'queue'>) {
  const { db } = database;

  /** The latest videos the owner rated good: the examples a new module is asked to follow. */
  async function examples(): Promise<ModuleExample[]> {
    const rows = await db
      .select()
      .from(studioFreestyles)
      .where(
        and(
          eq(studioFreestyles.verdict, 'good'),
          isNotNull(studioFreestyles.ratedAt),
          sql`${studioFreestyles.module} <> ''`,
        ),
      )
      .orderBy(desc(studioFreestyles.ratedAt))
      .limit(FREESTYLE_EXAMPLES);
    return rows.map((row) => ({
      prompt: row.request.prompt,
      reason: row.reason,
      module: row.module,
    }));
  }

  async function itemOf(row: FreestyleRow, renders?: FreestyleRender[]): Promise<FreestyleItem> {
    return {
      freestyle: freestyleOf(row),
      video: (await freestyleVideoOf(database, ports.files, row)) ?? null,
      renders: renders ?? (await queue.freestyle.list({ subjects: [row.id] })),
    };
  }

  async function rowOf(id: string): Promise<FreestyleRow | undefined> {
    if (!Id.safeParse(id).success) return undefined;
    const [row] = await db.select().from(studioFreestyles).where(eq(studioFreestyles.id, id));
    return row;
  }

  async function update(id: string, values: FreestyleUpdate) {
    const [row] = await db
      .update(studioFreestyles)
      .set(values)
      .where(eq(studioFreestyles.id, id))
      .returning();
    if (row === undefined) throw new Error('the free-style video went missing');
    return row;
  }

  /**
   * Marks a ready video as being rewritten, so a second call or a Render
   * waits; undefined when another call took it first.
   */
  async function claim(found: FreestyleRow) {
    const [row] = await db
      .update(studioFreestyles)
      .set(FREESTYLES.generating)
      .where(
        and(
          eq(studioFreestyles.id, found.id),
          eq(studioFreestyles.status, 'ready'),
          eq(studioFreestyles.version, found.version),
        ),
      )
      .returning();
    return row;
  }

  return { examples, itemOf, rowOf, update, claim };
}

export type FreestyleStore = ReturnType<typeof createFreestyleStore>;
