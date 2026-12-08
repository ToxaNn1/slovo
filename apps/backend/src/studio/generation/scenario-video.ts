import { and, eq } from 'drizzle-orm';

import type { Database } from '../../database/database';
import { contentWords } from '../../database/schema';
import { STUDIO_EDITION_ID } from '../library/words';

/** The longest Entry data put in a Generation's prompt. */
const ENTRY_CHARACTERS = 6000;

/** The Entry of a live Word of the studio's Edition as JSON, or undefined for none. */
export async function entryOf({ db }: Pick<Database, 'db'>, wordId: string) {
  const [row] = await db
    .select({ fields: contentWords.fields })
    .from(contentWords)
    .where(
      and(
        eq(contentWords.editionId, STUDIO_EDITION_ID),
        eq(contentWords.id, wordId),
        eq(contentWords.retired, false),
      ),
    );
  return row === undefined ? undefined : JSON.stringify(row.fields).slice(0, ENTRY_CHARACTERS);
}
