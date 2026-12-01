import type { WordHit } from '@slovo/contracts/studio';
import { and, asc, desc, eq, or, sql } from 'drizzle-orm';

import type { Database } from '../../database/database';
import {
  contentWords,
  studioFreestyles,
  studioGenerations,
  studioRenders,
} from '../../database/schema';

/** Рупор speaks Ukrainian: the studio's Words are the UA Edition's. */
export const STUDIO_EDITION_ID = 'uk';
const HITS = 20;
const SUGGESTIONS = 8;
const DEFINITION_CHARS = 600;

/** `%` and `_` of a query are letters, not wildcards. */
const literal = (text: string) => text.replace(/[\\%_]/g, (char) => `\\${char}`);

/** How close a lemma must be (pg_trgm) to count as a hit; «сонний» → «сонце» is 0.3. */
const SIMILARITY = 0.25;

/**
 * Words of our database like the query (ADR 0146: it only reads): those whose
 * lemma starts with it first, then those that hold it, then the closest by
 * trigrams, so a typo still finds the Word. An empty query suggests Words that
 * had no video yet, the newest first. Each Word carries the last finished
 * Render of a Generation about it (or of a Scenario's free-style video), so the studio flags «вже було у відео».
 */
export async function searchWords({ db }: Database, q: string): Promise<WordHit[]> {
  const lemma = sql<string>`lower(${contentWords.fields}->>'lemma')`;
  // A Scenario's video is a Render of the Scenario, or of the free-style video made from it.
  const lastVideoAt = sql<Date | string | null>`(
    select max(r.created_at) from ${studioRenders} r
    left join ${studioFreestyles} f on f.id = r.freestyle_id
    join ${studioGenerations} g on g.id = coalesce(r.generation_id, f.generation_id)
    where g.word_id = ${contentWords}.id and r.status = 'done')`;
  const live = and(eq(contentWords.editionId, STUDIO_EDITION_ID), eq(contentWords.retired, false));
  const columns = { wordId: contentWords.id, fields: contentWords.fields, lastVideoAt };
  const text = q.toLocaleLowerCase('uk');
  const rows =
    text === ''
      ? await db
          .select(columns)
          .from(contentWords)
          .where(and(live, sql`${lastVideoAt} is null`))
          .orderBy(desc(contentWords.contentVersion), asc(lemma))
          .limit(SUGGESTIONS)
      : await db.transaction(async (tx) => {
          await tx.execute(
            sql.raw(`set local pg_trgm.similarity_threshold = ${String(SIMILARITY)}`),
          );
          const needle = literal(text);
          return tx
            .select(columns)
            .from(contentWords)
            .where(and(live, or(sql`${lemma} like ${`%${needle}%`}`, sql`${lemma} % ${text}`)))
            .orderBy(
              sql`${lemma} like ${`${needle}%`} desc`,
              sql`${lemma} like ${`%${needle}%`} desc`,
              sql`similarity(${lemma}, ${text}) desc`,
              sql`length(${lemma})`,
              asc(lemma),
            )
            .limit(HITS);
        });
  return rows.map(({ wordId, fields, lastVideoAt: at }) => ({
    wordId,
    lemma: fields.lemma,
    definition: fields.primaryDefinition.slice(0, DEFINITION_CHARS),
    lastVideoAt: at === null ? null : new Date(at).toISOString(),
  }));
}
