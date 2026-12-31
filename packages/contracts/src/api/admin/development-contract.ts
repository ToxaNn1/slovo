import { z } from 'zod';

import { ADMIN_ERRORS } from '../admin-errors';
import { procedure } from '../procedure';
import { DevelopmentSchema, OwnerCheckSchema, OwnerCheckVersionSchema } from './development';

/** Розробка and the owner checks. */
export const developmentContract = {
  development: procedure
    .route({
      method: 'GET',
      path: '/admin/development',
      summary:
        'Розробка: open pull requests, CI on main, version milestones, releases and EAS builds',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(DevelopmentSchema),
  ownerChecks: procedure
    .route({
      method: 'GET',
      path: '/admin/owner-checks',
      summary: 'The Owner checks, of one version or of all, with the open count per version',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ version: OwnerCheckVersionSchema.optional() }))
    .output(
      z.object({
        checks: z.array(OwnerCheckSchema),
        open: z.record(z.string(), z.number().int()),
      }),
    ),

  tickOwnerCheck: procedure
    .route({
      method: 'POST',
      path: '/admin/owner-checks/{id}/tick',
      summary: 'Ticks an Owner check: who and when, no reason',
      description:
        'The one admin write that takes no reason (ADR 0088). A ticked check keeps its first tick.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ id: z.coerce.number<number>().int().positive() }))
    .output(z.object({ check: OwnerCheckSchema })),

  addOwnerCheck: procedure
    .route({
      method: 'POST',
      path: '/admin/owner-checks',
      summary: 'Adds an Owner check to a version',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(
      z.strictObject({
        version: OwnerCheckVersionSchema,
        text: z.string().trim().min(1).max(2000),
      }),
    )
    .output(z.object({ check: OwnerCheckSchema })),
};
