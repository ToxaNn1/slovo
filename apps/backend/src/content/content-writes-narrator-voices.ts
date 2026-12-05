import type { Clock, EditionRegistry } from '@slovo/server-core';
import { and, eq, sql } from 'drizzle-orm';

import type { Database } from '../database/database';
import { actionLog, contentWords, wordsInAllVoices } from '../database/schema';
import { holdContentVersion } from './content-records';

/**
 * An Admin user puts a live Word on the Edition's list of Words in all
 * voices, with an Action log row; the next run of the Recordings job
 * records it in the missing Narrator Voices (ADR 0195).
 */
export function createAddOtherVoices({
  database,
  clock,
  editions,
}: {
  database: Database;
  clock: Clock;
  editions: EditionRegistry;
}) {
  const { db } = database;
  return async function addOtherVoices(
    email: string,
    { editionId, id }: { editionId: string; id: string },
  ) {
    const edition = editions.find(editionId);
    if (edition === undefined) return { ok: false, reason: 'not-found' } as const;
    return db.transaction(async (tx) => {
      if ((await holdContentVersion(tx, editionId)) === undefined) {
        return { ok: false, reason: 'not-imported' } as const;
      }
      const [word] = await tx
        .select({
          retired: contentWords.retired,
          recordVersion: contentWords.recordVersion,
          lemma: sql<string>`${contentWords.fields}->>'lemma'`,
        })
        .from(contentWords)
        .where(and(eq(contentWords.editionId, editionId), eq(contentWords.id, id)));
      if (word === undefined || word.retired) return { ok: false, reason: 'not-live' } as const;
      if (id === edition.config.narratorVoices.sample.word) {
        return { ok: false, reason: 'listed' } as const;
      }
      const added = await tx
        .insert(wordsInAllVoices)
        .values({ editionId, wordId: id, addedAt: clock.now() })
        .onConflictDoNothing()
        .returning({ wordId: wordsInAllVoices.wordId });
      if (added.length === 0) return { ok: false, reason: 'listed' } as const;
      await tx.insert(actionLog).values({
        who: { kind: 'admin-user', email },
        at: clock.now(),
        what: 'content.word.allVoices',
        before: null,
        // The Word's Lemma names the row in the Action log, as a content write's snapshot does.
        after: { id, recordVersion: word.recordVersion, fields: { lemma: word.lemma } },
        reason: null,
        editionId,
        batchId: null,
      });
      return { ok: true, id } as const;
    });
  };
}
