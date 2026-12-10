import { z } from 'zod';

import type { UserStateChanges } from '../ports';

/**
 * How a record syncs (ADR 0013, 0041); each record's declaration marks it. A record without a mark syncs by last write wins, one record at a
 * time.
 * - `device-only`: stays on this device (the notification times, say).
 * - `union`: the records of every device are all kept (Active Days, so the
 *   Streak derived from them is the same on every device).
 * - `highest`: the higher of two devices' values is kept (the best Game
 *   result, so a lower result on one device never replaces a higher one; the
 *   Cycle and a Seen mark's Cycle, so an earlier Cycle of one device never
 *   replaces a further one). The record declares the `height` Sync compares;
 *   a deletion of the record syncs by last write wins.
 */
export type SyncMark = 'device-only' | 'union' | 'highest';

/** An instant, kept as an ISO 8601 date and time in UTC. */
export const InstantSchema = z.iso.datetime();

/** A local date, kept as `YYYY-MM-DD`. */
export const LocalDateKeySchema = z.iso.date();

/**
 * How a declared record syncs: by a mark, by last write wins without one, or
 * as `highest`, which always names the height Sync keeps the higher of.
 */
type RecordOptions<T> =
  | { readonly sync?: Exclude<SyncMark, 'highest'> | undefined }
  | {
      readonly sync: 'highest';
      /** The number the higher of two values has more of. */
      readonly height: (value: T) => number;
    };

/**
 * One record of the user state: its key, and the schema of the value it
 * holds. Every value is kept as JSON.
 */
export type UserStateRecord<T> = {
  readonly key: string;
  /** The value kept as the text, if it is one of the schema. */
  decode(text: string | undefined): T | undefined;
  /** The change that keeps the value in the record, or deletes it for `undefined`. */
  change(value: T | undefined): UserStateChanges;
} & (
  | {
      /** How the record syncs; unmarked records sync by last write wins. */
      readonly sync?: Exclude<SyncMark, 'highest'> | undefined;
    }
  | {
      readonly sync: 'highest';
      /** How high the JSON value is; nothing for no value of the schema. */
      height(value: unknown): number | undefined;
    }
);

/**
 * Records of one kind, one per id (one per Favorite, say): each under the
 * prefix followed by its id, and each holding a value of the same schema.
 */
export interface UserStateRecords<T> {
  readonly prefix: string;
  /** How every record of the kind syncs; unmarked records sync by last write wins. */
  readonly sync?: SyncMark | undefined;
  /** The record of the id. */
  record(id: string): UserStateRecord<T>;
}

/** The value the text holds as JSON, or nothing when it is not JSON. */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Declares the record under the key, holding values of the schema. */
export function declareRecord<T>(
  key: string,
  schema: z.ZodType<T>,
  options: RecordOptions<T> = {},
): UserStateRecord<T> {
  function read(value: unknown): T | undefined {
    const parsed = schema.safeParse(value);
    return parsed.success ? parsed.data : undefined;
  }
  const record = {
    key,
    decode: (text: string | undefined) => (text === undefined ? undefined : read(parseJson(text))),
    change: (value: T | undefined): UserStateChanges =>
      new Map([[key, value === undefined ? undefined : JSON.stringify(value)]]),
  };
  if (options.sync !== 'highest') return { ...record, sync: options.sync };
  const { height } = options;
  return {
    ...record,
    sync: 'highest',
    height(value) {
      const own = read(value);
      return own === undefined ? undefined : height(own);
    },
  };
}

/** Declares records of one kind under the prefix, each holding a value of the schema. */
export function declareRecords<T>(
  prefix: string,
  schema: z.ZodType<T>,
  options: RecordOptions<T> = {},
): UserStateRecords<T> {
  return {
    prefix,
    sync: options.sync,
    record: (id) => declareRecord(`${prefix}${id}`, schema, options),
  };
}
