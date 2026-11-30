import type { AdminApiOutputs } from '@slovo/contracts/admin-api';
import { queryOptions } from '@tanstack/react-query';

import { adminApi } from './api';
import type { PeriodId } from './filters';

export type CiRun = AdminApiOutputs['ciHistory']['runs'][number];

/** The CI runs on `main` of a period, oldest first; a failure shows at once. */
export const ciHistoryQuery = (period: PeriodId) =>
  queryOptions({
    queryKey: ['ciHistory', period],
    queryFn: () => adminApi.ciHistory({ period }),
    retry: false,
  });

/**
 * How long the owner waited for the run: from the first job's start to the last
 * job's end, as the jobs run side by side. `null` for a run kept before the
 * jobs carried their times.
 */
export function wallClockSeconds(jobs: CiRun['jobs']): number | null {
  const spans = jobs.flatMap((job) => (job.span === undefined ? [] : [job.span]));
  if (spans.length === 0) return null;
  const start = Math.min(...spans.map((span) => Date.parse(span.startedAt)));
  const end = Math.max(...spans.map((span) => Date.parse(span.completedAt)));
  return Math.max(0, (end - start) / 1000);
}
