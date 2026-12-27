import type { CiRun, CiRunStore, MeasuredCoverage } from '@slovo/server-core';
import { and, asc, desc, eq, getTableColumns, gte, lte, sql } from 'drizzle-orm';

import type { Database } from '../database/database';
import { ciRuns } from '../database/schema';

/**
 * The most text the runs of one read take together: a run takes a few KB, so
 * every run of the longest period fits many times over.
 */
const READ_LENGTH = 20_000_000;
/** The most packages whose coverage is read. */
const PACKAGES = 1000;

/** The CI runs on `main`, kept in Postgres; `readLength` bounds the runs one read answers. */
export function createCiRunStore(
  { db }: Database,
  { readLength = READ_LENGTH }: { readonly readLength?: number } = {},
): CiRunStore {
  return {
    async add(run) {
      await db
        .insert(ciRuns)
        .values({
          ...run,
          failedTests: [...run.failedTests],
          coverage: [...run.coverage],
          jobs: [...run.jobs],
        })
        .onConflictDoNothing();
    },
    async dropBefore(from, coverageFrom) {
      await db.execute(sql`
        delete from ${ciRuns}
        where ${ciRuns.at} < ${from.toISOString()}::timestamptz
          and (
            ${ciRuns.at} < ${coverageFrom.toISOString()}::timestamptz
            or ${ciRuns.runId} not in (
              select distinct on (item->>'package') measured.run_id
              from ${ciRuns} as measured, jsonb_array_elements(measured.coverage) as item
              order by item->>'package', measured.at desc
            )
          )
      `);
    },
    async between(from, to): Promise<readonly CiRun[]> {
      const length = sql`length(${ciRuns.failedTests}::text) + length(${ciRuns.coverage}::text) + length(${ciRuns.jobs}::text)`;
      // The newest runs whose text fits, each with the text of it and the runs newer than it.
      const sized = db
        .select({
          runId: ciRuns.runId,
          length:
            sql<number>`sum(${length}) over (order by ${desc(ciRuns.at)}, ${desc(ciRuns.runId)})`.as(
              'length',
            ),
        })
        .from(ciRuns)
        .where(and(gte(ciRuns.at, from), lte(ciRuns.at, to)))
        .as('sized');
      return db
        .select(getTableColumns(ciRuns))
        .from(ciRuns)
        .innerJoin(sized, eq(sized.runId, ciRuns.runId))
        .where(lte(sized.length, readLength))
        .orderBy(asc(ciRuns.at));
    },
    async latestCoverage(): Promise<readonly MeasuredCoverage[]> {
      const rows = await db.execute<{
        package: string;
        lines: number;
        branches: number;
        at: Date | string;
      }>(sql`
        select distinct on (item->>'package')
          item->>'package' as package,
          (item->>'lines')::float8 as lines,
          (item->>'branches')::float8 as branches,
          ${ciRuns.at} as at
        from ${ciRuns}, jsonb_array_elements(${ciRuns.coverage}) as item
        order by item->>'package', ${ciRuns.at} desc
        limit ${PACKAGES}
      `);
      return rows.rows.map((row) => ({ ...row, at: new Date(row.at) }));
    },
  };
}
