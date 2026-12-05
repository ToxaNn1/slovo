import type { Clock, EditionRegistry, Random } from '@slovo/server-core';

import type { Database } from '../database/database';
import { createBatches } from './batches';
import { createContentChecks } from './content-writes-checks';
import { createAddOtherVoices } from './content-writes-narrator-voices';
import { createContentReads } from './content-writes-reads';
import { createKeptRecords } from './content-writes-records';
import { createRecordWrites } from './content-writes-saves';

/**
 * The content write API's store (ADR 0090): every write runs in one
 * transaction, one at a time per Edition, through the shared content rules,
 * and publishes a new content version with its Action log row.
 */
export function createContentWrites({
  database,
  clock,
  random,
  editions,
}: {
  database: Database;
  clock: Clock;
  random: Random;
  editions: EditionRegistry;
}) {
  // The records of each content version last seen, shared by the writes and the reads.
  const kept = createKeptRecords();
  const writes = createRecordWrites({ clock, random, kept });
  const { report, record, list } = createContentReads({ database, editions, kept });
  const { unchecked, check, checkAll } = createContentChecks({ database, clock, editions });
  return {
    batches: createBatches({ database, clock, editions, writes }),
    report,
    record,
    list,
    unchecked,
    check,
    checkAll,
    addOtherVoices: createAddOtherVoices({ database, clock, editions }),
  };
}

export type ContentWrites = ReturnType<typeof createContentWrites>;
