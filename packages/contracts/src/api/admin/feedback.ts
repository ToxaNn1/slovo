import { z } from 'zod';

import { EditionIdSchema } from '../../edition';
import { FeedbackKindSchema } from '../../feedback';
import { SupportCodeSchema } from '../../support-code';
import { ADMIN_ERRORS } from '../admin-errors';
import { procedure } from '../procedure';

/** How many Feedbacks «Побажання» lists at a time. */
export const FEEDBACK_PAGE_SIZE = 50;

/** A Feedback as the owner reads it in «Побажання» (ADR 0245). */
export const KeptFeedbackSchema = z.object({
  id: z.uuid(),
  editionId: EditionIdSchema,
  kind: FeedbackKindSchema,
  text: z.string(),
  /** The address the reader asked to be answered at; none when they left none. */
  replyEmail: z.string().nullable(),
  appVersion: z.string(),
  /** The phone model; empty when the device named none. */
  deviceModel: z.string(),
  supportCode: SupportCodeSchema,
  receivedAt: z.iso.datetime(),
  /** When the owner marked it read; none while it is unread. */
  readAt: z.iso.datetime().nullable(),
});

export type KeptFeedback = z.infer<typeof KeptFeedbackSchema>;

/** «Побажання»: the Feedbacks readers sent, for the Власник alone, as they carry a reply email. */
export const feedbackContract = {
  list: procedure
    .route({
      method: 'GET',
      path: '/admin/feedback',
      summary: 'The Feedbacks, newest first, a page of 50 at a time, with the count of the unread',
      description: 'A Власник only, and never logged: a Feedback may carry a reply email.',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(
      z.strictObject({
        editionId: EditionIdSchema.optional(),
        /** Only the unread ones. */
        unread: z
          .enum(['true', 'false'])
          .transform((value) => value === 'true')
          .optional(),
        /** The page from 1, of `FEEDBACK_PAGE_SIZE`; past the last one it lists none. */
        page: z.coerce.number<number>().int().positive().optional(),
      }),
    )
    .output(
      z.object({
        feedback: z.array(KeptFeedbackSchema),
        /** How many Feedbacks the filter keeps, on every page. */
        total: z.number().int().nonnegative(),
        /** How many are unread, over every Edition the filter names. */
        unread: z.number().int().nonnegative(),
      }),
    ),
  markRead: procedure
    .route({
      method: 'POST',
      path: '/admin/feedback/{id}/read',
      summary: '«Прочитано»: marks the Feedback read, or unread again',
      tags: ['admin'],
    })
    .errors(ADMIN_ERRORS)
    .input(z.strictObject({ id: z.uuid(), read: z.boolean() }))
    .output(z.object({ readAt: z.iso.datetime().nullable() })),
};
