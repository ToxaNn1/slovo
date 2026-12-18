import { fitsSyncRecord, SYNC_BATCH_SIZE } from '@slovo/contracts';

import type { Session } from '../account/accounts';
import type { EditionRegistry, NotServing } from '../edition/edition-registry';
import type { Clock, Json, RateLimits, RecordChange, RecordsKept, UserRecords } from '../ports';
import { countRequest, type TooManyRequests } from '../rate-limit';

/**
 * The limits of Sync (spec #378), so one Account or a broken device can't
 * fill the database or flood the backend. Those of one record are the
 * contracts' `SYNC_RECORD_LIMITS`, which the device reads too (ADR 0208).
 */
const SYNC_LIMITS = {
  /** The most records an Account keeps in an Edition, a tombstone not one (ADR 0205). */
  recordsPerEdition: 20_000,
  /**
   * The most tombstones an Account keeps in an Edition: the latest, so a
   * deletion reaches a device that syncs before this many more follow it, and
   * the deletions of years don't fill the database (ADR 0205).
   */
  tombstonesPerEdition: 20_000,
  /**
   * The most bytes of values an Account keeps in every Edition together, each
   * value as Postgres writes its JSON, so many Accounts can't fill the
   * database (#2733): 20 MB. A reader's records are a few dozen bytes each (a
   * Word known, a favourite, a setting), so even 20 000 of them in each of a
   * few Editions take a few MB; 20 MB is an average of 1 KB for each of the
   * 20 000 records an Edition keeps.
   */
  bytesPerAccount: 20 * 1024 * 1024,
  /**
   * Sync requests of one Session, pushes and pulls together. A reader on a
   * card every 5 s syncs after each one, a pull and a push (the Core's
   * `SYNC_AFTER_WRITE`): 240 requests in 10 minutes at the most, which 120
   * held back for up to 10 minutes (review 10.12). 600 fits that twice over
   * with the pages of a long pull; a Session over one request a second is no
   * reader.
   */
  requestsPerSession: { requests: 600, windowSeconds: 10 * 60 },
} as const;

/** What a push with a key or a value over its limit gets. */
interface TooLarge {
  readonly ok: false;
  readonly reason: 'too-large';
}

/** What a push that would take the Account's records in the Edition over their limit gets. */
interface TooManyRecords {
  readonly ok: false;
  readonly reason: 'too-many-records';
}

/**
 * What a push that would take the bytes of the Account's values over their
 * limit gets. A push that takes none more is kept even over it, so a device
 * can always shrink or delete what it keeps.
 */
interface TooManyBytes {
  readonly ok: false;
  readonly reason: 'too-many-bytes';
}

/** A change of a record as a device pushes it and a pull answers it. */
export interface SyncChange {
  readonly key: string;
  /** The record's value as JSON; null for a tombstone. */
  readonly value: Json;
  /** When the device wrote the change, in milliseconds since 1970-01-01 UTC. */
  readonly changedAt: number;
}

/** A page of the records kept after a cursor. */
export interface SyncPage {
  readonly records: readonly SyncChange[];
  /** The cursor to ask after next: the last record's, or the one asked after when none came. */
  readonly cursor: number;
  /** Whether more records follow the cursor. */
  readonly more: boolean;
}

/**
 * Sync on the backend: it keeps each record of an Account's user state in an
 * Edition as a device sends it, and the later change time wins (ADR 0041).
 * Both actions take the Session the gate opened, so they act on its own
 * Account only, and are refused in an Edition that doesn't serve the Account
 * and Sync, and over the limit of requests of the Session.
 */
export interface Sync {
  /**
   * Keeps each change that is later than the record kept under its key. A
   * change time later than the server's own time counts as the server's
   * time, so a device with a fast clock can't win every conflict; a tie
   * keeps the record kept. Of two changes of one key, the later is pushed,
   * the first on a tie. A change that is not later is ignored.
   *
   * A push with a key or a value over its limit, or one that would take the
   * Account's records in the Edition over theirs, is refused whole. A
   * tombstone is no record of the limit: a deletion frees the room of its
   * record, also for the other changes of its push, and a change that
   * replaces a record kept adds none, so it is kept even at the limit. The
   * tombstones stay for the other devices, the latest
   * `tombstonesPerEdition` of them (ADR 0205). A push that would take the
   * bytes of the Account's values in every Edition over theirs is refused
   * too, unless it takes none more.
   */
  push(
    session: Session,
    editionId: string,
    changes: readonly SyncChange[],
  ): Promise<
    { readonly ok: true } | NotServing | TooManyRequests | TooLarge | TooManyRecords | TooManyBytes
  >;
  /**
   * The records kept after the cursor, from the first without one, in the
   * order they were kept: at most `limit`, and at most a page of
   * `SYNC_BATCH_SIZE`.
   */
  pull(
    session: Session,
    editionId: string,
    page: { readonly after?: number | undefined; readonly limit?: number | undefined },
  ): Promise<({ readonly ok: true } & SyncPage) | NotServing | TooManyRequests>;
}

/** Whether the Edition serves Sync; Sync stands on the Account, which `DEPENDS_ON` checks. */
function servingSync(editions: EditionRegistry, editionId: string) {
  return editions.serving(editionId, 'sync');
}

/** The change of each key that wins, in the order the keys first came: the later, the first on a tie. */
function latestOfEachKey(changes: readonly SyncChange[]): SyncChange[] {
  const byKey = new Map<string, SyncChange>();
  for (const change of changes) {
    const kept = byKey.get(change.key);
    if (kept === undefined || change.changedAt > kept.changedAt) byKey.set(change.key, change);
  }
  return [...byKey.values()];
}

const tooLarge: TooLarge = { ok: false, reason: 'too-large' };
const tooManyRecords: TooManyRecords = { ok: false, reason: 'too-many-records' };
const tooManyBytes: TooManyBytes = { ok: false, reason: 'too-many-bytes' };

/** The refusal of a push that would keep that much, if any. */
function overTheLimits({ records, bytes }: RecordsKept): TooManyRecords | TooManyBytes | undefined {
  if (records > SYNC_LIMITS.recordsPerEdition) return tooManyRecords;
  if (bytes.after > SYNC_LIMITS.bytesPerAccount && bytes.after > bytes.before) return tooManyBytes;
  return undefined;
}

export function createSync({
  editions,
  records,
  rateLimits,
  clock,
}: {
  editions: EditionRegistry;
  records: UserRecords;
  rateLimits: RateLimits;
  clock: Clock;
}): Sync {
  /** Counts a request of the Session, and whether it may act in the Edition. */
  async function admit(session: Session, editionId: string) {
    const overLimit = await countRequest(
      rateLimits,
      `syncRequestsPerSession:${session.id}`,
      SYNC_LIMITS.requestsPerSession,
      clock.now(),
    );
    return overLimit ?? servingSync(editions, editionId);
  }

  return {
    async push(session, editionId, changes) {
      const admitted = await admit(session, editionId);
      if (!admitted.ok) return admitted;
      if (!changes.every(fitsSyncRecord)) return tooLarge;
      const now = clock.now().getTime();
      // The device's own times pick the change of each key, before the cut.
      const kept: RecordChange[] = latestOfEachKey(changes).map(({ key, value, changedAt }) => ({
        key,
        value,
        changedAt: new Date(Math.min(changedAt, now)),
      }));
      const refused = await records.push(
        session.account.id,
        editionId,
        kept,
        overTheLimits,
        SYNC_LIMITS.tombstonesPerEdition,
      );
      return refused ?? { ok: true };
    },

    async pull(session, editionId, { after = 0, limit = SYNC_BATCH_SIZE }) {
      const admitted = await admit(session, editionId);
      if (!admitted.ok) return admitted;
      const pageSize = Math.min(limit, SYNC_BATCH_SIZE);
      // One record past the page tells whether more follow.
      const kept = await records.after(session.account.id, editionId, after, pageSize + 1);
      const page = kept.slice(0, pageSize);
      return {
        ok: true,
        records: page.map(({ key, value, changedAt }) => ({
          key,
          value,
          changedAt: changedAt.getTime(),
        })),
        cursor: page.at(-1)?.sequence ?? after,
        more: kept.length > pageSize,
      };
    },
  };
}
