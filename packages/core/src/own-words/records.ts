import { z } from 'zod';

import { KnowledgeRecordSchema } from '../knowledge/records';
import { declareRecords, InstantSchema } from '../user-state/user-state-record';

/** The parts of speech the reader picks from for an Own Word; `other` is any the form doesn't name. */
export const OWN_WORD_PARTS_OF_SPEECH = ['noun', 'verb', 'adjective', 'adverb', 'other'] as const;

/** The records of the reader's Own Words, which sync by last write wins. */
export const ownWordRecords = {
  /** The Own Words, one record per word, by its id (`own-…`, which no Entry's id can be). */
  ownWords: declareRecords(
    'ownWords.',
    z.object({
      text: z.string().min(1),
      meaning: z.string().min(1),
      partOfSpeech: z.enum(OWN_WORD_PARTS_OF_SPEECH),
      addedAt: InstantSchema,
      editedAt: InstantSchema,
    }),
  ),
  /**
   * The Knowledge Mark of each Own Word, by its id, in the shape of an
   * Entry's. A kind of its own, not `knowledge.`: app 1.0.1 counts every due
   * id of that kind in «на повторення», also one it has no Entry of, so an
   * Own Word there would raise a number the reader could never bring down.
   */
  ownWordKnowledge: declareRecords('ownWordKnowledge.', KnowledgeRecordSchema),
};
