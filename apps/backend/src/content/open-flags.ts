import type { ContentActionKey } from '@slovo/contracts';
import { and, inArray, isNotNull, notExists, sql } from 'drizzle-orm';
import { alias, QueryBuilder } from 'drizzle-orm/pg-core';

import { actionLog } from '../database/schema';
import { RecordKindSchema } from './content-records';

/** The kinds of record a flag names: a Crossword day takes none. */
export const FlagKindSchema = RecordKindSchema.exclude(['crosswordDay']);

const FLAG_KEYS = FlagKindSchema.options.map((kind): ContentActionKey => `content.${kind}.flag`);

const decision = alias(actionLog, 'decision');

/** An Action log row that is an open flag: on a record of an Edition, not accepted or rejected yet. */
export const isOpenFlag = and(
  inArray(actionLog.what, FLAG_KEYS),
  isNotNull(actionLog.editionId),
  sql`jsonb_typeof(${actionLog.after}->'id') = 'string'`,
  notExists(
    new QueryBuilder()
      .select({ id: decision.id })
      .from(decision)
      .where(
        and(
          inArray(decision.what, ['content.flag.accept', 'content.flag.reject']),
          sql`${decision.before}->>'flagId' = ${actionLog.id}::text`,
        ),
      ),
  ),
);
