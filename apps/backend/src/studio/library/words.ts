import type { WordHit } from '@slovo/contracts/studio';
import { and, asc, eq, sql } from 'drizzle-orm';

import type { Database } from '../../database/database';
import { contentWords, studioGenerations, studioRenders } from '../../database/schema';

/** Рупор speaks Ukrainian: the studio's Words are the UA Edition's. */
export const STUDIO_EDITION_ID = 'uk';
const HITS = 20;
const DEFINITION_CHARS = 600;

/** `%` and `_` of a query are letters, not wildcards. */
const literal = (text: string) => text.replace(/[\\%_]/g, (char) => `\\${char}`);

/**
 * Words of our database whose lemma holds the query, those that start with it
 * first; each with the last finished Render of a Generation about it, so the
 * studio flags «вже було відео». It only reads (ADR 0146).
 */
export async function searchWords({ db }: Database, q: string): Promise<WordHit[]> {
  const needle = literal(q.toLocaleLowerCase('uk'));
  const lemma = sql<string>`${contentWords.fields}->>'lemma'`;
  const lastVideoAt = sql<Date | string | null>`(
    select max(r.created_at) from ${studioRenders} r
    join ${studioGenerations} g on g.id = r.generation_id
    where g.word_id = ${contentWords}.id and r.status = 'done')`;
  const rows = await db
    .select({ wordId: contentWords.id, fields: contentWords.fields, lastVideoAt })
    .from(contentWords)
    .where(
      and(
        eq(contentWords.editionId, STUDIO_EDITION_ID),
        eq(contentWords.retired, false),
        sql`lower(${lemma}) like ${`%${needle}%`}`,
      ),
    )
    .orderBy(sql`lower(${lemma}) like ${`${needle}%`} desc`, sql`length(${lemma})`, asc(lemma))
    .limit(HITS);
  return rows.map(({ wordId, fields, lastVideoAt: at }) => ({
    wordId,
    lemma: fields.lemma,
    definition: fields.primaryDefinition.slice(0, DEFINITION_CHARS),
    lastVideoAt: at === null ? null : new Date(at).toISOString(),
  }));
}
