import { z } from 'zod';

import { EditionIdSchema } from './edition';
import { ReportedAppVersionSchema } from './mistake-report';
import { SupportCodeSchema } from './support-code';

/** How many characters a Feedback's text has at most, trimmed. */
export const FEEDBACK_TEXT_LENGTH = 2000;

/** How many characters a reply email has at most, as the mail standard allows. */
export const FEEDBACK_EMAIL_LENGTH = 254;

/** How many characters the phone model has at most, such as `iPhone 15 Pro Max`. */
export const DEVICE_MODEL_LENGTH = 64;

/** What a Feedback is about: «Ідея», «Помилка» or «Інше». */
export const FeedbackKindSchema = z.enum(['idea', 'bug', 'other']);

export type FeedbackKind = z.output<typeof FeedbackKindSchema>;

/**
 * The reply email a reader may leave: empty when they leave none, else one
 * address, trimmed.
 */
export const FeedbackEmailSchema = z
  .string()
  .trim()
  .max(FEEDBACK_EMAIL_LENGTH)
  .pipe(z.union([z.literal(''), z.email()]));

/**
 * A Feedback as the app sends it (ADR 0245): what it is about, the reader's
 * text, an optional reply email, and what the form says it adds, the app
 * version and the phone model, with the reader's Support code so the owner
 * finds the reader. Its body names no Account, no Install id and no device
 * id; a signed-in device sends its Session beside it.
 */
export const FeedbackSchema = z.strictObject({
  editionId: EditionIdSchema,
  kind: FeedbackKindSchema,
  /** The reader's text, trimmed; never empty. */
  text: z.string().trim().min(1).max(FEEDBACK_TEXT_LENGTH),
  /** The address to answer at, or empty for none. */
  replyEmail: FeedbackEmailSchema,
  appVersion: ReportedAppVersionSchema,
  /** The phone's model as the device names it, such as `iPhone 15`; empty when it names none. */
  deviceModel: z.string().trim().max(DEVICE_MODEL_LENGTH),
  supportCode: SupportCodeSchema,
});

export type Feedback = z.output<typeof FeedbackSchema>;
