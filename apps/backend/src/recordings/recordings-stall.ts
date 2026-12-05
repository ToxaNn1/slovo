/**
 * The count of stuck runs of the Recordings job per Edition: after STALL_RUNS
 * stuck runs in a row it tells the owner and the job stops for the Edition
 * until its content or the job's deployment changes.
 */
import type { Alert, Alerts } from '@slovo/server-core';
import { eq } from 'drizzle-orm';

import type { Database } from '../database/database';
import { contentVersions, recordingStalls } from '../database/schema';

/**
 * How many stuck runs in a row stop the job for an Edition: runs whose
 * generator made no file of the Words it had or hit its time limit.
 */
export const STALL_RUNS = 2;

/** Why a run was stuck. */
export type StuckCause = Extract<Alert, { kind: 'recordings-stalled' }>['cause'];

export function createRecordingStalls({
  database,
  alerts,
  deployment,
}: {
  database: Database;
  alerts: Alerts;
  deployment: string;
}) {
  const { db } = database;

  async function stallOf(editionId: string) {
    const [version] = await db
      .select({ contentVersion: contentVersions.contentVersion })
      .from(contentVersions)
      .where(eq(contentVersions.editionId, editionId));
    const [row] = await db
      .select()
      .from(recordingStalls)
      .where(eq(recordingStalls.editionId, editionId));
    const contentVersion = version?.contentVersion ?? 0;
    // A count kept at another deployment or content version starts again.
    const emptyRuns =
      row?.deployment === deployment && row.contentVersion === contentVersion ? row.emptyRuns : 0;
    return { contentVersion, emptyRuns };
  }

  /**
   * Counts a stuck run on top of the count the run started with; tells the
   * owner, with the run's cause, once the job stops. The count keeps the
   * content version as the run left it, since a run that hit its time limit
   * saved the Words it made at a new one.
   */
  async function countStuckRun(editionId: string, cause: StuckCause, before: number) {
    const { contentVersion } = await stallOf(editionId);
    const runs = before + 1;
    await db
      .insert(recordingStalls)
      .values({ editionId, emptyRuns: runs, deployment, contentVersion })
      .onConflictDoUpdate({
        target: recordingStalls.editionId,
        set: { emptyRuns: runs, deployment, contentVersion },
      });
    if (runs === STALL_RUNS)
      await alerts.send({ kind: 'recordings-stalled', editionId, runs, cause });
  }

  /** The generator made a file in time: the job is not stuck, and the count starts again. */
  async function clearStall(editionId: string) {
    await db.delete(recordingStalls).where(eq(recordingStalls.editionId, editionId));
  }

  return { stallOf, countStuckRun, clearStall };
}
