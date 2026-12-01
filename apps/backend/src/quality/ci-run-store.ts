import type { CiRun, CiRunStore, MeasuredCoverage } from '@slovo/server-core';
import { and, asc, gte, lte, sql } from 'drizzle-orm';

import type { Database } from '../database/database';
import { ciRuns } from '../database/schema';

/** The CI runs on `main`, kept in Postgres. */
export function createCiRunStore({ db }: Database): CiRunStore {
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
    async between(from, to): Promise<readonly CiRun[]> {
      return db
        .select()
        .from(ciRuns)
        .where(and(gte(ciRuns.at, from), lte(ciRuns.at, to)))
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
      `);
      return rows.rows.map((row) => ({ ...row, at: new Date(row.at) }));
    },
  };
}
