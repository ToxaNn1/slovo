import { z } from 'zod';

import {
  AdminStudioActionSchema,
  AdminStudioLimitSchema,
  AdminStudioStateSchema,
} from '../../studio';
import { ADMIN_ERRORS } from '../admin-errors';
import { procedure } from '../procedure';

/** The «Студія» block (ADR 0219). */
export const studioContract = {
  studio: procedure
    .route({
      method: 'GET',
      path: '/admin/studio',
      summary:
        'The «Студія» block: server render, failures in a row, signed-in devices, the monthly cap',
      description: 'A Власник only. Not found while Студія Рупора is off.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(z.object({ studio: AdminStudioStateSchema })),

  studioAction: procedure
    .route({
      method: 'POST',
      path: '/admin/studio/actions',
      summary: "One of the «Студія» block's three actions",
      description:
        'A Власник only: sign every device out, change the shared password, or turn the server render back on.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(AdminStudioActionSchema)
    .output(z.object({ studio: AdminStudioStateSchema })),

  setStudioMonthlyLimit: procedure
    .route({
      method: 'POST',
      path: '/admin/studio/monthly-limit',
      summary: "Changes the studio's monthly cap of the model's spend",
      description: 'A Власник only.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(AdminStudioLimitSchema)
    .output(z.object({ studio: AdminStudioStateSchema })),
};
