import { z } from 'zod';

import { declareRecords, InstantSchema } from '../user-state/user-state-record';
import { knowledgeRecordOf } from './knowledge-record';

/** A Knowledge record as kept, of an Entry or of an Own Word. */
export const KnowledgeRecordSchema = z
  .object({
    mark: z.enum(['known', 'unknown']),
    step: z.literal([1, 3, 7, 30, 90]).nullable(),
    reviewDay: z.iso.date().nullable(),
    learned: z.boolean(),
    markedAt: InstantSchema.exactOptional(),
  })
  .transform(knowledgeRecordOf);

/** The records of the Knowledge Marks and the confirmed Entries. */
export const knowledgeRecords = {
  /**
   * The Knowledge Marks, one record per Entry, by Entry id: the mark, the
   * Review step, the next Review local day, whether the Entry is Learned and,
   * from 0.8.13, the instant the mark was set. Removing a mark
   * deletes the record. The mark time is optional, so a record kept before it
   * still reads and needs no migration. A record reads as Learned or in
   * Review; one kept as neither is reduced by the rule of `knowledgeRecordOf`.
   */
  knowledge: declareRecords('knowledge.', KnowledgeRecordSchema),
  /**
   * The confirmed Entries, one record per Entry, by Entry id: the instant the
   * Entry was confirmed, Known on a Review of 7 days or later or answered
   * right in a Game or a Quick Question. A record is never
   * removed: a confirmed Entry stays confirmed whatever its mark does.
   */
  confirmed: declareRecords('confirmed.', InstantSchema),
  /**
   * The local day (`YYYY-MM-DD`) of each Entry's last Review answer, one
   * record per Entry, by Entry id, so a Review answer counts once per Entry on
   * a local day, after a restart too: its XP and its analytics event alike.
   */
  reviewAnswered: declareRecords('reviewAnswered.', z.iso.date()),
};
