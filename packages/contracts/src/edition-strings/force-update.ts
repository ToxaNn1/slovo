import { z } from 'zod';

import { TextSchema } from '../shared';

/** The words of the force update (ADR 0089): the sheet below the soft minimum, the blocking screen below the hard one. */
export const ForceUpdateStringsSchema = z.strictObject({
  /** The sheet asking the reader to update. */
  sheet: z.strictObject({
    title: TextSchema,
    /** The news beside the Mascot, and the line under it. */
    news: TextSchema,
    waiting: TextSchema,
    /** What an update gives, and that nothing of the reader's is lost. */
    text: TextSchema,
    /** The button that closes the sheet for some days. */
    later: TextSchema,
  }),
  /** The blocking screen's title. */
  title: TextSchema,
  body: TextSchema,
  /** The button to the store, on the sheet and the blocking screen. */
  button: TextSchema,
});
