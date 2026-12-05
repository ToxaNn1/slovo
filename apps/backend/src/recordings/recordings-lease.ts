/**
 * A run's lease on an Edition, so two runs of the Recordings job never record
 * the same Word: an Edition another run holds is skipped until its lease expires.
 */
import type { Clock } from '@slovo/server-core';
import { and, eq, lte } from 'drizzle-orm';

import type { Database } from '../database/database';
import { recordingLeases } from '../database/schema';

/** How long a run's lease on an Edition lasts before another run may take it: 30 minutes. */
export const RECORDING_LEASE_MS = 30 * 60 * 1000;

export function createRecordingLeases({ database, clock }: { database: Database; clock: Clock }) {
  const { db } = database;
  const leaseEnd = () => new Date(clock.now().getTime() + RECORDING_LEASE_MS);

  /** Takes the Edition's lease for the holder when no run holds it or its lease expired; whether it did. */
  async function takeLease(editionId: string, holder: string) {
    const taken = await db
      .insert(recordingLeases)
      .values({ editionId, holder, expiresAt: leaseEnd() })
      .onConflictDoUpdate({
        target: recordingLeases.editionId,
        set: { holder, expiresAt: leaseEnd() },
        setWhere: lte(recordingLeases.expiresAt, clock.now()),
      })
      .returning({ holder: recordingLeases.holder });
    return taken.length > 0;
  }

  /** Extends the holder's lease; false when another run took it over. */
  async function renewLease(editionId: string, holder: string) {
    const renewed = await db
      .update(recordingLeases)
      .set({ expiresAt: leaseEnd() })
      .where(and(eq(recordingLeases.editionId, editionId), eq(recordingLeases.holder, holder)))
      .returning({ holder: recordingLeases.holder });
    return renewed.length > 0;
  }

  async function releaseLease(editionId: string, holder: string) {
    await db
      .delete(recordingLeases)
      .where(and(eq(recordingLeases.editionId, editionId), eq(recordingLeases.holder, holder)));
  }

  return { takeLease, renewLease, releaseLease };
}
