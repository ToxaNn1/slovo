import type { Clock, EditionRegistry } from '@slovo/server-core';
import { and, eq, sql } from 'drizzle-orm';

import type { Database } from '../database/database';
import { contentWords, wordsInAllVoices } from '../database/schema';
import { createEditionContentChange } from './content-change';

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
  const changeEditionContent = createEditionContentChange({ database, clock, editions });
  return async function addOtherVoices(
    email: string,
    { editionId, id }: { editionId: string; id: string },
  ) {
    return changeEditionContent(editionId, async ({ tx, edition, now, log }) => {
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
        .values({ editionId, wordId: id, addedAt: now })
        .onConflictDoNothing()
        .returning({ wordId: wordsInAllVoices.wordId });
      if (added.length === 0) return { ok: false, reason: 'listed' } as const;
      await log({
        who: { kind: 'admin-user', email },
        what: 'content.word.allVoices',
        before: null,
        // The Word's Lemma names the row in the Action log, as a content write's snapshot does.
        after: { id, recordVersion: word.recordVersion, fields: { lemma: word.lemma } },
      });
      return { ok: true, id } as const;
    });
  };
}
