import type { UserStateRecord, UserStateRecords } from '../user-state/user-state-record';
import { progressRecords, type XpDay, type XpRecord } from './records';
import { xpLogOf } from './xp-days';

/** One record of an Account as Sync keeps it on the server: its key and its value, read from JSON. */
export interface SyncedRecord {
  readonly key: string;
  readonly value: unknown;
}

/** The value as the declaration reads it, as the app reads it from storage. */
const valueOf = <T>(record: UserStateRecord<T>, value: unknown) =>
  record.decode(JSON.stringify(value));

/**
 * A synced record read as one of the records declared under a prefix: its
 * id after the prefix and its value; none when the key is not one of theirs
 * or its value does not read as theirs.
 */
export function readRecords<T>(
  records: UserStateRecords<T>,
  { key, value }: SyncedRecord,
): { readonly id: string; readonly value: T } | undefined {
  if (!key.startsWith(records.prefix) || key.length === records.prefix.length) return undefined;
  const id = key.slice(records.prefix.length);
  const read = valueOf(records.record(id), value);
  return read === undefined ? undefined : { id, value: read };
}

/** A synced record read as the record declared under its key; none when it is another or does not read as it. */
export function readRecord<T>(record: UserStateRecord<T>, synced: SyncedRecord): T | undefined {
  return synced.key === record.key ? valueOf(record, synced.value) : undefined;
}

/** The XP log of an Account's synced records, by id: its records and its XP days, read as the app reads them. */
export function xpLogOfSynced(records: Iterable<SyncedRecord>): Map<string, XpRecord> {
  const live: [string, XpRecord][] = [];
  const days: [string, XpDay][] = [];
  for (const synced of records) {
    const record = readRecords(progressRecords.xpLog, synced);
    if (record !== undefined) live.push([record.id, record.value]);
    const day = readRecords(progressRecords.xpDays, synced);
    if (day !== undefined) days.push([day.id, day.value]);
  }
  return xpLogOf(live, days);
}
