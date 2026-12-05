/**
 * The Recordings job (ADRs 0099 and 0195): records every Word of an Edition
 * that misses a live Recording in one of its Recording Kinds, or whose Lemma
 * or Stress changed: in the default Narrator Voice, and in every declared one
 * for the Words in all voices and the sample Word. It puts the files in the Media Store and
 * saves their rows at one content version per run. It then deletes the files
 * of rows retired longer than RETIRED_FILE_KEPT_MS, which no device on a
 * Patch that old still asks for. After STALL_RUNS stuck runs in a row, whose
 * generator made no file of the Words it had or hit its time limit, it tells
 * the owner and stops for the Edition until its content or the job's
 * deployment changes.
 */
import { randomUUID } from 'node:crypto';

import type { Alerts, Clock, Edition } from '@slovo/server-core';

import type { Database } from '../database/database';
import type { MediaStore } from '../media/media-store';
import type { RecordingGenerator } from './generator';
import { createRecordingCandidates } from './recordings-candidates';
import { createEditionRecorder } from './recordings-edition';
import { createRecordingLeases } from './recordings-lease';
import { createRetiredFiles } from './recordings-retired-files';
import { createRecordingStalls, STALL_RUNS } from './recordings-stall';

export { RECORDING_LEASE_MS } from './recordings-lease';
export { RETIRED_FILE_KEPT_MS } from './recordings-retired-files';

/** What one run did, summed over the Editions. */
export interface RecordingsRun {
  /** Words that got their Recordings. */
  readonly recorded: number;
  /** Words the generator failed for: the next run tries them again. */
  readonly failed: number;
  /** Editions skipped because the job stopped for them. */
  readonly stalled: number;
  /** Files of retired rows deleted from the Media Store. */
  readonly deleted: number;
}

export function createRecordings({
  database,
  clock,
  store,
  generator,
  editions,
  alerts,
  deployment,
  batch = 50,
}: {
  database: Database;
  clock: Clock;
  store: MediaStore;
  generator: RecordingGenerator;
  editions: readonly Edition[];
  /** Where the owner hears that the job stopped for an Edition. */
  alerts: Alerts;
  /** The job's deployment: a new one tries an Edition the job stopped for again. */
  deployment: string;
  /** The most Words one run records per Edition. */
  batch?: number;
}) {
  const { candidates } = createRecordingCandidates({ database, batch });
  const { takeLease, renewLease, releaseLease } = createRecordingLeases({ database, clock });
  const { stallOf, countStuckRun, clearStall } = createRecordingStalls({
    database,
    alerts,
    deployment,
  });
  const { recordEdition } = createEditionRecorder({
    database,
    clock,
    store,
    generator,
    candidates,
    renewLease,
  });
  const { deleteRetired } = createRetiredFiles({ database, clock, store });

  /**
   * One run: every Edition records its next batch under the run's lease on
   * it, so two runs never record the same Word; an Edition another run holds
   * is skipped until that lease expires.
   */
  async function run(): Promise<RecordingsRun> {
    const holder = randomUUID();
    let recorded = 0;
    let failed = 0;
    let stalled = 0;
    for (const edition of editions) {
      const editionId = edition.config.id;
      const { emptyRuns } = await stallOf(editionId);
      if (emptyRuns >= STALL_RUNS) {
        console.error(
          `recordings: stopped for ${editionId} until its content or the deployment changes`,
        );
        stalled += 1;
        continue;
      }
      if (!(await takeLease(editionId, holder))) continue;
      try {
        const counts = await recordEdition(edition, holder);
        recorded += counts.recorded;
        failed += counts.failed;
        if (counts.stuck !== undefined) await countStuckRun(editionId, counts.stuck, emptyRuns);
        // The generator made a file in time: the job is not stuck, and the count starts again.
        else if (counts.recorded + counts.failed > 0) await clearStall(editionId);
      } finally {
        await releaseLease(editionId, holder);
      }
    }
    return { recorded, failed, stalled, deleted: await deleteRetired() };
  }

  return { run };
}
