import { createInTurn, createSubscribers } from '../in-turn';
import type { Clock, UserStateChanges, UserStatePort } from '../ports';
import { createMemoryUserStatePort, openUserState, type UserState } from './user-state';
import { z } from 'zod';

import { declareRecords } from './user-state-record';
import { heightOf, syncs, userStateRecords } from '../user-state-schema';

/**
 * A change of a synced record not yet sent to the Account: the instant it was
 * written, and the record's new text, or nothing for a deletion (a tombstone).
 */
export interface PendingChange {
  readonly changedAt: Date;
  readonly value: string | undefined;
}

/**
 * The user state every module reads and writes through (spec #378). Each
 * write of a record that syncs also writes, in the same batch, its pending
 * change; Sync reads the pending changes and the cursor, and deletes what it
 * sent.
 */
export interface TrackedUserState extends UserState {
  /** Every pending change, by the key of its record. */
  pendingChanges(): Promise<ReadonlyMap<string, PendingChange>>;
  /** The Sync cursor; nothing until a sync has pulled. */
  cursor(): Promise<number | undefined>;
  /**
   * Deletes the pending changes the Account accepted, each only while it is
   * still the one sent, so a newer change of the same key written meanwhile
   * stays for the next push; and keeps their latest change time as one the
   * Account holds, so a change written next is later.
   */
  deleteSent(sent: ReadonlyMap<string, PendingChange>): Promise<void>;
  /**
   * Writes what Sync makes of the user state in one batch, in turn with every
   * write, so none lands between what `make` reads and the batch it answers:
   * `untracked` as it is, such as the records of the Account a pull brings,
   * and `tracked` as `write` writes it, with the pending change of each
   * synced record. `tracked` wins over `untracked` for a key in both. `make`
   * reads and never writes.
   */
  merge(
    make: () => Promise<{
      readonly untracked: UserStateChanges;
      readonly tracked: UserStateChanges;
    }>,
  ): Promise<void>;
  /**
   * Calls `listener` after each `write` that left a pending change, so Sync
   * knows when the reader changed something. What `merge` and `deleteSent`
   * write tells nothing: Sync writes it. Returns the call that stops it.
   */
  subscribe(listener: () => void): () => void;
}

const { syncAccountChangedAt, syncPending, syncCursor } = userStateRecords;

/** Every record of the user state, by key, as the JSON it keeps. */
const everyRecord = declareRecords('', z.json());

/**
 * Wraps the user state so that every write of a synced record leaves its
 * pending change in the same atomic batch, with the clock's time, or the time
 * the change was made at when the write says one (`madeAt`), or 1 ms
 * after the latest change time the Account holds when that is not past
 * it (ADR 0215): a write that
 * fails leaves none. `device-only` records, the schema version, the pending
 * changes and the cursor are never tracked, and nothing written before is
 * back-filled. A write never brings a `highest` record lower than it stands;
 * the rest of its changes land. Writes, `deleteSent` and `merge` run one at a time.
 */
export function trackChanges({
  userState,
  clock,
}: {
  userState: UserState;
  clock: Clock;
}): TrackedUserState {
  const inTurn = createInTurn();
  const subscribers = createSubscribers();

  async function pendingChanges(): Promise<ReadonlyMap<string, PendingChange>> {
    const pending = new Map<string, PendingChange>();
    for (const [key, { changedAt, value }] of await userState.list(syncPending)) {
      pending.set(key, { changedAt: new Date(changedAt), value: value ?? undefined });
    }
    return pending;
  }

  /** The latest change time the Account holds, of the record or of a write that changes it. */
  async function accountChangedAt(changes: UserStateChanges = new Map()): Promise<number> {
    const kept = (await userState.read(syncAccountChangedAt)) ?? 0;
    const written = syncAccountChangedAt.decode(changes.get(syncAccountChangedAt.key)) ?? 0;
    return Math.max(kept, written);
  }

  /**
   * The changes without those that would bring a `highest` record lower than
   * it stands: what a module opened before a pull brought a further Cycle
   * still writes, such as the first Cycle a new install opened at launch,
   * never takes the Account's place (review 1.0). A deletion stays.
   */
  async function withoutLower(changes: UserStateChanges): Promise<UserStateChanges> {
    const kept = new Map(changes);
    for (const [key, value] of changes) {
      const record = everyRecord.record(key);
      const height = heightOf(key, record.decode(value));
      if (height === undefined) continue;
      const stored = heightOf(key, await userState.read(record));
      if (stored !== undefined && height < stored) kept.delete(key);
    }
    return kept;
  }

  /** The changes with the pending change of each synced record, later than what the Account holds. */
  function withPending(
    changes: UserStateChanges,
    after: number,
    madeAt: ReadonlyMap<string, Date> = new Map(),
  ): UserStateChanges {
    const now = clock.now();
    const changedAt = (key: string) =>
      new Date(Math.max((madeAt.get(key) ?? now).getTime(), after + 1)).toISOString();
    const pending = [...changes]
      .filter(([key]) => syncs(key))
      .flatMap(([key, value]) => [
        ...syncPending.record(key).change({ changedAt: changedAt(key), value: value ?? null }),
      ]);
    return new Map([...changes, ...pending]);
  }

  return {
    read: (record) => userState.read(record),
    list: (records) => userState.list(records),
    watch: (listener) => userState.watch(listener),
    write: (changes, madeAt) =>
      inTurn(async () => {
        const written = await withoutLower(changes);
        if (written.size === 0) return;
        const tracked = withPending(written, await accountChangedAt(), madeAt);
        await userState.write(tracked);
        if (tracked.size > written.size) subscribers.tell();
      }),
    pendingChanges,
    cursor: () => userState.read(syncCursor),
    deleteSent: (sent) =>
      inTurn(async () => {
        const current = await pendingChanges();
        const sentAt = Math.max(
          0,
          ...[...sent.values()].map(({ changedAt }) => changedAt.getTime()),
        );
        const changes: UserStateChanges = new Map([
          ...(sentAt > (await accountChangedAt()) ? syncAccountChangedAt.change(sentAt) : []),
          ...[...sent]
            .filter(([key, change]) => {
              const stored = current.get(key);
              return (
                stored?.changedAt.getTime() === change.changedAt.getTime() &&
                stored.value === change.value
              );
            })
            .map(([key]): [string, undefined] => [syncPending.record(key).key, undefined]),
        ]);
        if (changes.size > 0) await userState.write(changes);
      }),
    merge: (make) =>
      inTurn(async () => {
        const { untracked, tracked } = await make();
        const changes = new Map([
          ...untracked,
          ...withPending(tracked, await accountChangedAt(untracked)),
        ]);
        if (changes.size > 0) await userState.write(changes);
      }),
    subscribe: subscribers.subscribe,
  };
}

/**
 * Opens the user state over the port, bringing an older schema forward, and
 * tracks every write of a synced record (spec #378). Without a port the
 * records live in memory, so they last until the app quits.
 */
export async function openTrackedUserState({
  port = createMemoryUserStatePort(),
  clock,
}: {
  port?: UserStatePort;
  clock: Clock;
}): Promise<TrackedUserState> {
  return trackChanges({ userState: await openUserState({ port }), clock });
}
