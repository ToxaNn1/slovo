import { z } from 'zod';

import { ADMIN_ERRORS } from '../admin-errors';
import { procedure } from '../procedure';
import { ReasonSchema } from '../reason';
import { AlertThresholdKeySchema, AlertThresholdSchema, SentAlertSchema } from './alerts';

/** The alert thresholds and the latest alerts. */
export const alertsContract = {
  alertThresholds: procedure
    .route({
      method: 'GET',
      path: '/admin/alert-thresholds',
      summary: 'The alert thresholds, each with its default',
      description: 'A Безпека procedure: a Власник only.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(z.object({ thresholds: z.array(AlertThresholdSchema) })),

  setAlertThreshold: procedure
    .route({
      method: 'POST',
      path: '/admin/alert-thresholds/{key}',
      summary: 'Changes an alert threshold, with a reason for the Action log',
      description: 'A Безпека write: a Власник only. The next Cron run checks with the new value.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(
      z.strictObject({
        key: AlertThresholdKeySchema,
        value: z.number().min(0).max(100_000),
        reason: ReasonSchema,
      }),
    )
    .output(z.object({ threshold: AlertThresholdSchema })),

  latestAlerts: procedure
    .route({
      method: 'GET',
      path: '/admin/alerts',
      summary: 'The newest alerts the owner was told of, newest first',
      description: 'A Власник only: what Огляд lists as the latest alerts.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .output(z.object({ alerts: z.array(SentAlertSchema) })),
};
