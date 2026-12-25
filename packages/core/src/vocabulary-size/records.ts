import { RaritySchema } from '@slovo/contracts';
import { z } from 'zod';

import { declareRecords, LocalDateKeySchema } from '../user-state/user-state-record';

/** A result of the Vocabulary Size Test as it is kept. */
export const VocabularySizeKeptSchema = z.strictObject({
  /** The estimate as the result shows it, rounded. */
  estimate: z.number().int().nonnegative(),
  /** The live Words of the Language Pack it was out of. */
  total: z.number().int().nonnegative(),
  /** The top of the Rarity Range it set. */
  top: RaritySchema,
  /** The local date `YYYY-MM-DD` it was taken on. */
  date: LocalDateKeySchema,
});

/** A result of the Vocabulary Size Test as it is kept. */
export type VocabularySizeKept = Readonly<z.infer<typeof VocabularySizeKeptSchema>>;

/** The records of the Vocabulary Size Test. */
export const vocabularySizeRecords = {
  /**
   * Each result, under the instant it was taken (ISO 8601 in UTC), so the
   * next one shows the change from the last. Each key is written once, so
   * Sync's last write wins never has two values to choose between; an older
   * app keeps the records it doesn't declare and a pull never drops them.
   */
  vocabularySizeResults: declareRecords('vocabularySize.result.', VocabularySizeKeptSchema),
};
