import { z } from 'zod';

import { TextSchema } from '../shared';
import { templateOf } from './shared';

/** The texts of the Feedback form «Побажання» and its toasts (ADR 0245). */
export const FeedbackStringsSchema = z.strictObject({
  /** The form's title, e.g. «Побажання». */
  title: TextSchema,
  /** The line under it. */
  intro: TextSchema,
  /** The label of the kind's segments, e.g. «Про що». */
  about: TextSchema,
  /** The name of each kind. */
  kinds: z.strictObject({ idea: TextSchema, bug: TextSchema, other: TextSchema }),
  /** The label of the text field, which is required. */
  text: TextSchema,
  /** The text's character count as VoiceOver reads it. Takes `{count}` and `{max}`. */
  textCount: templateOf('count', 'max'),
  /** The label of the reply email field. */
  email: TextSchema,
  /** Its placeholder, which says it is optional. */
  emailPlaceholder: TextSchema,
  /** The line under a reply email that is no address. */
  emailInvalid: TextSchema,
  /** The line that says what the form adds, the app version and the phone model. */
  attached: TextSchema,
  /** The button that sends the Feedback and closes the form. */
  send: TextSchema,
  /** The toast as soon as it is sent, before the Core answers. */
  sent: TextSchema,
  /** The toast that replaces it when the reader has sent too many today. */
  tooMany: TextSchema,
  /** The toast that replaces it when it could not be kept to send. */
  failed: TextSchema,
});
