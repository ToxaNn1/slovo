import { PERIOD_DAYS } from '@slovo/contracts/admin-api';
import type { Edition, Quality, QualityKpi } from '@slovo/server-core';

import { adminImplementer } from './admin-procedures-parts';

/** A Sentry number as the contract carries it: its freshness as an ISO time. */
const kpiOf = (kpi: QualityKpi) =>
  kpi.state === 'ok' ? { ...kpi, fetchedAt: kpi.fetchedAt.toISOString() } : kpi;

/** Якість: the Sentry numbers of an Edition served, and the CI history CI pushes. */
export function qualityProcedures({
  quality,
  served,
}: {
  readonly quality: Quality;
  /** The Editions the backend serves, the only ones a Якість read is cached by. */
  readonly served: readonly Edition[];
}) {
  const os = adminImplementer();
  return {
    quality: os.quality.handler(async ({ input, errors }) => {
      // A read is cached by its Edition: only an Edition served is read.
      const { editionId } = input;
      if (editionId !== undefined && !served.some(({ config }) => config.id === editionId)) {
        throw errors.NOT_FOUND();
      }
      const answer = await quality.read({
        editionId: input.editionId,
        days: PERIOD_DAYS[input.period],
      });
      const {
        crashFree,
        crashFreeUsers,
        crashes,
        errors: errorCount,
        newIssues,
        backendP95,
        appStart,
      } = answer.kpis;
      return {
        capped: answer.capped,
        from: answer.from.toISOString(),
        to: answer.to.toISOString(),
        kpis: {
          crashFree: kpiOf(crashFree),
          crashFreeUsers: kpiOf(crashFreeUsers),
          crashes: kpiOf(crashes),
          errors: kpiOf(errorCount),
          newIssues: kpiOf(newIssues),
          backendP95: kpiOf(backendP95),
          appStart: kpiOf(appStart),
        },
      };
    }),

    ciHistory: os.ciHistory.handler(async ({ input }) => {
      const [runs, coverage] = await Promise.all([
        quality.ciHistory(PERIOD_DAYS[input.period]),
        quality.latestCoverage(),
      ]);
      return {
        coverage: coverage.map((item) => ({ ...item, at: item.at.toISOString() })),
        runs: runs.map((run) => ({
          ...run,
          at: run.at.toISOString(),
          failedTests: [...run.failedTests],
          flakyTests: [...run.flakyTests],
          coverage: [...run.coverage],
          jobs: [...run.jobs],
        })),
      };
    }),

    // Data CI pushes, not an admin change: no Action log row.
    pushCiRun: os.pushCiRun.handler(async ({ input, errors }) => {
      const over = await quality.pushCiRun({ ...input, at: new Date(input.at) });
      if (over !== undefined) {
        throw errors.TOO_MANY_REQUESTS({ data: { retryAfterSeconds: over.retryAfterSeconds } });
      }
      return { kept: true as const };
    }),
  };
}
