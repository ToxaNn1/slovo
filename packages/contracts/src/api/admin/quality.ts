import { z } from 'zod';

/** One Sentry number of Якість, or none while Sentry can't be read. */
export const QualityKpiSchema = z.discriminatedUnion('state', [
  z.object({
    state: z.literal('ok'),
    /** `null` while Sentry keeps no data for it. */
    value: z.number().nullable(),
    /** The same number a day earlier. */
    yesterday: z.number().nullable(),
    /** `value` is only a floor: Sentry has more than the backend counted (shown as «N+»). */
    atLeast: z.boolean(),
    /** When the backend read it of Sentry: its freshness. */
    fetchedAt: z.iso.datetime(),
    /** The latest read of Sentry failed and this is the last good number. */
    stale: z.boolean(),
  }),
  z.object({ state: z.literal('unavailable') }),
]);

export type QualityKpi = z.infer<typeof QualityKpiSchema>;

/** One CI run on `main`, as CI pushes it. */
export const CiRunSchema = z.object({
  runId: z.number().int().positive(),
  at: z.iso.datetime(),
  sha: z.string().regex(/^[0-9a-f]{7,40}$/),
  tests: z.number().int().nonnegative(),
  failedTests: z.array(z.string().min(1).max(500)).max(1000),
  coverage: z
    .array(
      z.object({
        package: z.string().min(1).max(100),
        lines: z.number().min(0).max(100),
        branches: z.number().min(0).max(100),
      }),
    )
    .max(100),
  jobs: z
    .array(
      z.object({
        name: z.string().min(1).max(200),
        seconds: z.number().nonnegative(),
        /** When the job ran; missing on the runs kept before 2026-11-13. */
        span: z.object({ startedAt: z.iso.datetime(), completedAt: z.iso.datetime() }).optional(),
      }),
    )
    .max(100),
});

export type CiRunInput = z.infer<typeof CiRunSchema>;
