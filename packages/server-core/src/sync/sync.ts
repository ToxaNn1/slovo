import { fitsSyncRecord, SYNC_BATCH_SIZE, SYNC_RECORD_LIMITS, utf8Bytes } from '@slovo/contracts';

import type { Session } from '../account/accounts';
import type { EditionRegistry, NotServing } from '../edition/edition-registry';
import type {
  Clock,
  Json,
  RateLimits,
  RecordChange,
  TooManyBytes,
  TooManyRecords,
  UserRecords,
} from '../ports';
import { countRequest, wouldNotFit, type TooManyRequests } from '../rate-limit';
import { createTurns } from '../turns';
import { latestOfEachKey } from './merge';

/**
 * The limits of Sync (spec #378), so one Account or a broken device can't
 * fill the database or flood the backend. Those of one record are the
 * contracts' `SYNC_RECORD_LIMITS`, which the device reads too (ADR 0208).
 */
const SYNC_LIMITS = {
  /**
   * The most records an Account keeps in an Edition, a tombstone not one
   * (ADR 0205). A Word finished leaves up to four (Seen, its mark, confirmed,
   * its Review day), so a pack of 23 000 Entries needs about 90 000; 120 000
   * leave room for History, the XP days and what the reader saves. Measured
   * on Postgres 18 (26.12): about 370 bytes a record with both indexes, 45 MB
   * a full Account, and a push of 500 at 120 000 records in about 60 ms.
   */
  recordsPerEdition: 120_000,
  /**
   * The most tombstones an Account keeps in an Edition: the latest, so a
   * deletion reaches a device that syncs before this many more follow it, and
   * the deletions of years don't fill the database (ADR 0205).
   */
  tombstonesPerEdition: 20_000,
  /**
   * The most bytes of values an Account keeps in every Edition together, each
   * value as Postgres writes its JSON, so many Accounts can't fill the
   * database (#2733): 20 MB. A reader's values are a few dozen bytes each (a
   * Word known, a favourite, a setting): 45 to 90 bytes on average, so the
   * 120 000 records an Edition keeps take 5 to 11 MB (measured 26.12); 20 MB is
   * an average of 175 bytes for each of them.
   */
  bytesPerAccount: 20 * 1024 * 1024,
  /**
   * The most bytes of keys an Account keeps in every Edition together, those
   * of tombstones too: 10 MB. A key is kept twice, in its row and in the
   * index, and takes 10 to 45 bytes, so the 120 000 records and the 20 000
   * tombstones of an Edition take 6 MB at the most.
   */
  keyBytesPerAccount: 10 * 1024 * 1024,
  /**
   * Sync requests of one Session, pushes and pulls together. An app from
   * before ADR 0238 syncs after each card of a reader on one every 5 s, a pull
   * and a push: 240 requests in 10 minutes at the most, which 120 held back
   * for up to 10 minutes (review 10.12); a later app syncs after writes once a
   * minute. 600 fits the 240 twice over; a new device that brings 120 000
   * records to an Account that keeps 120 000 pulls 240 pages of
   * `SYNC_BATCH_SIZE` and pushes 240, 481 requests, which fit too. A Session over one
   * request a second is no reader.
   */
  requestsPerSession: { requests: 600, windowSeconds: 10 * 60 },
  /** Sync requests of all the Sessions of one Account: four devices, each at its own limit. */
  requestsPerAccount: { requests: 2400, windowSeconds: 10 * 60 },
  /**
   * The bytes one Account's pushes bring in an hour (`bytesOf`): 128 MB. The
   * largest first sync there is, 120 000 records with 20 MB of values, takes
   * about 55 MB, so it fits twice over.
   */
  bytesPushedPerAccount: { requests: 128 * 1024 * 1024, windowSeconds: 60 * 60 },
  /**
   * The bytes one Account's pulls answer in an hour (`bytesOf`): 512 MB. A new
   * device pulls the whole Account, 60 MB at the most, so eight of them fit,
   * and a device that has it pulls only what changed.
   */
  bytesPulledPerAccount: { requests: 512 * 1024 * 1024, windowSeconds: 60 * 60 },
  /**
   * The pushes of one Account that wait for the one being kept; one more is
   * refused. A device sends one at a time, so this is a push of each of nine devices.
   */
  pushesWaiting: 8,
} as const;

/** What a row of a record takes in the database beside its key and its value, its place in the indexes included. */
const ROW_BYTES = 256;

/** The bytes the changes bring to the database, near enough to count them by. */
const bytesOf = (changes: readonly Pick<SyncChange, 'key' | 'value'>[]) =>
  changes.reduce(
    (bytes, { key, value }) =>
      bytes + ROW_BYTES + utf8Bytes(key) + utf8Bytes(JSON.stringify(value)),
    0,
  );

/** The most bytes a page of a pull takes, a character of a key counted as four. */
const PAGE_BYTES =
  SYNC_BATCH_SIZE * (ROW_BYTES + 4 * SYNC_RECORD_LIMITS.keyLength + SYNC_RECORD_LIMITS.valueBytes);

/** What a push with a key or a value over its limit gets. */
interface TooLarge {
  readonly ok: false;
  readonly reason: 'too-large';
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
 * Every action takes the Session the gate opened, so it acts on its own
 * Account only. A push and a pull are refused in an Edition that doesn't
 * serve the Account and Sync.
 */
export interface Sync {
  /**
   * Counts a request of the Session, a push or a pull, and answers when it
   * may come again if it is over the limit of the Session or of its Account.
   * Every request is counted here once, before its input is checked, so one
   * over the limit costs no check.
   */
  countRequest(session: Session): Promise<TooManyRequests | undefined>;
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
   * bytes of the Account's values or keys in every Edition over theirs is
   * refused too, unless it takes none more.
   *
   * The pushes of one Account are kept one at a time, and the others wait
   * here, before they take a connection to the database. One past those that
   * may wait is `too-many-requests`, as is one over the bytes the Account may
   * push in an hour.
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
   * `SYNC_BATCH_SIZE`. Over the bytes the Account may pull in an hour it is
   * refused before anything is read.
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

const tooLarge: TooLarge = { ok: false, reason: 'too-large' };

/** A push takes a fraction of a second, so the next may come in one. */
const tooManyWaiting: TooManyRequests = {
  ok: false,
  reason: 'too-many-requests',
  retryAfterSeconds: 1,
};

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
  const pushes = createTurns(SYNC_LIMITS.pushesWaiting);

  return {
    async countRequest(session) {
      const now = clock.now();
      return (
        (await countRequest(
          rateLimits,
          `syncRequestsPerSession:${session.id}`,
          SYNC_LIMITS.requestsPerSession,
          now,
        )) ??
        countRequest(
          rateLimits,
          `syncRequestsPerAccount:${session.account.id}`,
          SYNC_LIMITS.requestsPerAccount,
          now,
        )
      );
    },

    async push(session, editionId, changes) {
      const serving = await servingSync(editions, editionId);
      if (!serving.ok) return serving;
      if (!changes.every(fitsSyncRecord)) return tooLarge;
      const now = clock.now().getTime();
      // The device's own times pick the change of each key, before the cut.
      const kept: RecordChange[] = latestOfEachKey(changes).map(({ key, value, changedAt }) => ({
        key,
        value,
        changedAt: new Date(Math.min(changedAt, now)),
      }));
      const accountId = session.account.id;
      const pushed = pushes.take(accountId, async () => {
        const overLimit = await countRequest(
          rateLimits,
          `syncBytesPushedPerAccount:${accountId}`,
          SYNC_LIMITS.bytesPushedPerAccount,
          clock.now(),
          bytesOf(changes),
        );
        return overLimit ?? records.push(accountId, editionId, kept, SYNC_LIMITS);
      });
      if (pushed === undefined) return tooManyWaiting;
      return (await pushed) ?? { ok: true };
    },

    async pull(session, editionId, { after = 0, limit = SYNC_BATCH_SIZE }) {
      const serving = await servingSync(editions, editionId);
      if (!serving.ok) return serving;
      const accountId = session.account.id;
      const pulled = `syncBytesPulledPerAccount:${accountId}`;
      const { bytesPulledPerAccount } = SYNC_LIMITS;
      const now = clock.now();
      const full = await wouldNotFit(rateLimits, pulled, bytesPulledPerAccount, now, PAGE_BYTES);
      if (full !== undefined) return full;
      const pageSize = Math.min(limit, SYNC_BATCH_SIZE);
      // One record past the page tells whether more follow.
      const kept = await records.after(accountId, editionId, after, pageSize + 1);
      const page = kept.slice(0, pageSize);
      if (page.length > 0) {
        const bytes = bytesOf(page);
        // Pulls that came together may each have seen room for one.
        const over = await countRequest(rateLimits, pulled, bytesPulledPerAccount, now, bytes);
        if (over !== undefined) return over;
      }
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
