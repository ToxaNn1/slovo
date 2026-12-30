import { z } from 'zod';

import { TextSchema } from '../shared';
import { templateOf } from './shared';

/** The texts of a Mistake Report: the card menu's action, a pick Round's, the sheets and their toasts. */
export const MistakeReportStringsSchema = z.strictObject({
  /** The sheet's title, as the card menu's action names it, e.g. «Повідомити про помилку». */
  action: TextSchema,
  /** The name of every type of mistake the reader picks from. */
  types: z.strictObject({
    typo: TextSchema,
    stress: TextSchema,
    definition: TextSchema,
    other: TextSchema,
  }),
  /** The label of the comment field, which says it is optional. */
  comment: TextSchema,
  /** The label of the comment field for type other, which needs a comment, e.g. «Коментар (обовʼязково)». */
  commentRequired: TextSchema,
  /** The comment's character count as VoiceOver reads it, such as «12 з 500 символів». Takes `{count}` and `{max}`. */
  commentCount: templateOf('count', 'max'),
  /** What VoiceOver reads for the flag of a pick Round in the Game Review, which reports its options, e.g. «Погане питання?». */
  roundAction: TextSchema,
  /** The line under the Game Review's title that says what the flag is for. */
  reviewHint: TextSchema,
  /** The title of the sheet it opens, e.g. «Що не так із варіантами?». */
  roundTitle: TextSchema,
  /** The button that sends the report and closes the sheet. */
  send: TextSchema,
  /** The toast as soon as the report is sent, before the Core answers. */
  sent: TextSchema,
  /** The toast that replaces it when the reader has sent too many reports today. */
  tooMany: TextSchema,
  /** The toast that replaces it when the report could not be kept to send. */
  failed: TextSchema,
});
