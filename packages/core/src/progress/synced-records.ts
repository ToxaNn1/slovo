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
 * A synced record of a declared kind: `read` with its value as the kind
 * reads it, or `unread` when its value does not read as the kind, which the
 * app drops.
 */
export type RecordRead<T> =
  | { readonly kind: 'read'; readonly id: string; readonly value: T }
  | { readonly kind: 'unread' };

const readOf = <T>(id: string, value: T | undefined): RecordRead<T> =>
  value === undefined ? { kind: 'unread' } : { kind: 'read', id, value };

/**
 * A synced record read as one of the records declared under a prefix, its id
 * the rest of the key; none when the key is not one of theirs.
 */
export function readRecords<T>(
  records: UserStateRecords<T>,
  { key, value }: SyncedRecord,
): RecordRead<T> | undefined {
  if (!key.startsWith(records.prefix) || key.length === records.prefix.length) return undefined;
  const id = key.slice(records.prefix.length);
  return readOf(id, valueOf(records.record(id), value));
}

/** A synced record read as the record declared under its key, its id the key; none when the key is another. */
export function readRecord<T>(
  record: UserStateRecord<T>,
  { key, value }: SyncedRecord,
): RecordRead<T> | undefined {
  return key === record.key ? readOf(key, valueOf(record, value)) : undefined;
}

/** The XP log of an Account's synced records, by id: its records and its XP days, read as the app reads them. */
export function xpLogOfSynced(records: Iterable<SyncedRecord>): Map<string, XpRecord> {
  const live: [string, XpRecord][] = [];
  const days: [string, XpDay][] = [];
  for (const synced of records) {
    const record = readRecords(progressRecords.xpLog, synced);
    if (record?.kind === 'read') live.push([record.id, record.value]);
    const day = readRecords(progressRecords.xpDays, synced);
    if (day?.kind === 'read') days.push([day.id, day.value]);
  }
  return xpLogOf(live, days);
}
