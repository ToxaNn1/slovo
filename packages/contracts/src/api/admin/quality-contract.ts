import { z } from 'zod';

import { EditionIdSchema } from '../../edition';
import { ADMIN_ERRORS } from '../admin-errors';
import { procedure } from '../procedure';
import { AdminPeriodSchema } from './editions';
import { CiRunSchema, QualityKpiSchema } from './quality';

/** Якість and the CI history. */
export const qualityContract = {
  quality: procedure
    .route({
      method: 'GET',
      path: '/admin/quality',
      summary: 'Якість: the Sentry numbers of a period, with the day before',
      description:
        'Crash-free rate of sessions and of users, crashes, errors, new issues, backend p95 and app start times. Sentry keeps 30 days, so a longer period is cut to 30 days and answers `capped`.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ editionId: EditionIdSchema.optional(), period: AdminPeriodSchema }))
    .output(
      z.object({
        capped: z.boolean(),
        from: z.iso.datetime(),
        to: z.iso.datetime(),
        kpis: z.object({
          crashFree: QualityKpiSchema,
          crashFreeUsers: QualityKpiSchema,
          crashes: QualityKpiSchema,
          errors: QualityKpiSchema,
          newIssues: QualityKpiSchema,
          backendP95: QualityKpiSchema,
          appStart: QualityKpiSchema,
        }),
      }),
    ),

  ciHistory: procedure
    .route({
      method: 'GET',
      path: '/admin/quality/ci',
      summary: 'Якість: the CI runs on main of a period, oldest first',
      description:
        "Each run with its coverage per package, job durations and its flaky tests: failed in it and passed in another run of the same commit in the period; and each package's coverage from the newest run that measured it.",
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ period: AdminPeriodSchema }))
    .output(
      z.object({
        runs: z.array(CiRunSchema.extend({ flakyTests: z.array(z.string()) })),
        /**
         * Each package's coverage from the newest run that measured it, whatever
         * the period, by package name: CI measures only the packages a change touches.
         */
        coverage: z.array(
          z.object({
            package: z.string(),
            lines: z.number(),
            branches: z.number(),
            /** When the run that measured it ran. */
            at: z.iso.datetime(),
          }),
        ),
      }),
    ),

  pushCiRun: procedure
    .route({
      method: 'POST',
      path: '/admin/ci-runs',
      summary: 'CI pushes a run on main to the history',
      description:
        'Called by CI after each run on main, with the CI history token as Bearer. A run already kept stays as it is. At most 60 runs an hour and 200 a day; a run is kept for 91 days, and up to a year while it holds the newest coverage of a package.',
      tags: ['admin'],
    })
    .errors({
      ...ADMIN_ERRORS,
      TOO_MANY_REQUESTS: {
        message: 'Too many runs were pushed: try again later',
        data: z.object({ retryAfterSeconds: z.number().int().positive() }),
      },
    })
    .input(z.strictObject(CiRunSchema.shape))
    .output(z.object({ kept: z.literal(true) })),
};
