import type { RecordChange } from '../ports';

/**
 * The merge of a push with the records kept: the rule of Sync that the later
 * change wins, written once (ADR 0041, 0237). It reads and writes nothing; the
 * store reads what it takes and writes what it answers.
 */

/** The limits a push is merged under (Sync's `SYNC_LIMITS`). */
export interface SyncLimits {
  /** The most records an Account keeps in an Edition, a tombstone not one. */
  readonly recordsPerEdition: number;
  /** The most bytes of values an Account keeps in every Edition together. */
  readonly bytesPerAccount: number;
  /** The most tombstones an Account keeps in an Edition: the latest. */
  readonly tombstonesPerEdition: number;
}

/** What a push that would take the Account's records in the Edition over their limit gets. */
export interface TooManyRecords {
  readonly ok: false;
  readonly reason: 'too-many-records';
}

/**
 * What a push that would take the bytes of the Account's values over their
 * limit gets. A push that takes none more is kept even over it, so a device
 * can always shrink or delete what it keeps.
 */
export interface TooManyBytes {
  readonly ok: false;
  readonly reason: 'too-many-bytes';
}

/** The record kept under a key a push changes. */
export interface KeptOfKey {
  readonly key: string;
  readonly changedAt: Date;
  /** The bytes of its value as the store writes its JSON; null for a tombstone. */
  readonly bytes: number | null;
}

/** A change of a push with the bytes of its value as the store would write its JSON. */
export interface MeasuredChange extends RecordChange {
  /** Counted as none for a tombstone. */
  readonly bytes: number;
}

/** What an Account keeps in Sync: its records in the Edition and the bytes of its values in every Edition. */
export interface Kept {
  readonly records: number;
  readonly bytes: number;
}

/** A push merged: the changes to write, what the Account keeps then, and the tombstones to keep. */
export interface Merged {
  readonly ok: true;
  /** The changes later than the record kept under their key, or with none, in the push's order. */
  readonly winners: readonly RecordChange[];
  readonly after: Kept;
  /** When a tombstone wins: how many of the latest tombstones stay, the rest pruned (ADR 0205). */
  readonly tombstonesKept: number | undefined;
}

/** Whether a change wins over one already there: only a later one does; a tie keeps the one there. */
function later(change: { readonly changedAt: number }, over: { readonly changedAt: number }) {
  return change.changedAt > over.changedAt;
}

/** The change of each key that wins, in the order the keys first came: the later, the first on a tie. */
export function latestOfEachKey<
  Change extends { readonly key: string; readonly changedAt: number },
>(changes: readonly Change[]): Change[] {
  const byKey = new Map<string, Change>();
  for (const change of changes) {
    const there = byKey.get(change.key);
    if (there === undefined || later(change, there)) byKey.set(change.key, change);
  }
  return [...byKey.values()];
}

const tooManyRecords: TooManyRecords = { ok: false, reason: 'too-many-records' };
const tooManyBytes: TooManyBytes = { ok: false, reason: 'too-many-bytes' };

const time = (date: Date) => ({ changedAt: date.getTime() });

/**
 * Merges a push, each key once, with the records kept under its keys. A
 * change wins in place of no record or of an earlier one; a change that does
 * not win counts for nothing. A tombstone is no record and has no bytes, so a
 * deletion frees its room, also for the other changes of the push. A push
 * over the records of the Edition is refused, and one over the bytes of the
 * Account unless it takes none more.
 */
export function mergePush({
  kept,
  changes,
  before,
  limits,
}: {
  readonly kept: readonly KeptOfKey[];
  readonly changes: readonly MeasuredChange[];
  readonly before: Kept;
  readonly limits: SyncLimits;
}): Merged | TooManyRecords | TooManyBytes {
  const keptOf = new Map(kept.map((record) => [record.key, record]));
  const winners: RecordChange[] = [];
  let { records, bytes } = before;
  let tombstoneWins = false;
  for (const { key, value, changedAt, bytes: measured } of changes) {
    const there = keptOf.get(key);
    if (there !== undefined && !later(time(changedAt), time(there.changedAt))) continue;
    winners.push({ key, value, changedAt });
    const thereBytes = there?.bytes ?? null;
    records += (value === null ? 0 : 1) - (thereBytes === null ? 0 : 1);
    bytes += (value === null ? 0 : measured) - (thereBytes ?? 0);
    if (value === null) tombstoneWins = true;
  }
  if (records > limits.recordsPerEdition) return tooManyRecords;
  if (bytes > limits.bytesPerAccount && bytes > before.bytes) return tooManyBytes;
  return {
    ok: true,
    winners,
    after: { records, bytes },
    tombstonesKept: tombstoneWins ? limits.tombstonesPerEdition : undefined,
  };
}
