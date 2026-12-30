import { PlatformSchema, type Platform } from '@slovo/contracts';
import { type AnonymousReader, readSupportCode, supportCodeOf } from '@slovo/contracts/admin-api';

import type { AnalyticsRow } from '../ports';

/** One page of the anonymous readers, newest last seen first, with how many there are in all. */
export interface AnonymousReadersPage {
  readonly readers: AnonymousReader[];
  readonly total: number;
}

/** What a reader's key holds: the head of the reader without its events, its times as times. */
export interface AnonymousReaderKeyParts {
  readonly installId: string;
  readonly editionIds: readonly string[];
  readonly firstSeenAt: Date;
  readonly lastSeenAt: Date;
  readonly visits: number;
  /** The platform of the reader's newest event, or null when it said none. */
  readonly platform: Platform | null;
}

const seconds = (date: Date) => String(Math.floor(date.getTime() / 1000));

/**
 * The key of a reader's `anonymousReaders` row, which PostHog's read builds
 * the same way: the Install id, the Editions by commas, the first and last
 * event in Unix seconds, the Відвідини and the platform (empty for none), one
 * space apart.
 */
export const anonymousReaderKey = (reader: AnonymousReaderKeyParts): string =>
  [
    reader.installId,
    reader.editionIds.join(','),
    seconds(reader.firstSeenAt),
    seconds(reader.lastSeenAt),
    String(reader.visits),
    reader.platform ?? '',
  ].join(' ');

const COUNT = /^\d+$/;

/** The reader of a row, or none for a row whose key is not `anonymousReaderKey`'s. */
export function readerOf({ key, count }: AnalyticsRow): AnonymousReader | undefined {
  const [
    installId = '',
    editions = '',
    first = '',
    last = '',
    visits = '',
    platform = '',
    ...rest
  ] = key.split(' ');
  if (installId === '' || rest.length > 0) return undefined;
  if (![first, last, visits].every((part) => COUNT.test(part))) return undefined;
  return {
    installId,
    supportCode: supportCodeOf(installId),
    editionIds: editions === '' ? [] : editions.split(',').sort(),
    firstSeenAt: new Date(Number(first) * 1000).toISOString(),
    lastSeenAt: new Date(Number(last) * 1000).toISOString(),
    visits: Number(visits),
    events: count,
    platform: PlatformSchema.safeParse(platform).data ?? null,
  };
}

/**
 * The page, from 1, of the readers of the rows, newest last seen first; with
 * a Support code as typed, only its reader, and none for text that is no code.
 */
export function anonymousReadersOf(
  rows: readonly AnalyticsRow[],
  page: number,
  pageSize: number,
  typedSupportCode?: string,
): AnonymousReadersPage {
  const wanted = typedSupportCode === undefined ? undefined : readSupportCode(typedSupportCode);
  const readers = rows
    .map(readerOf)
    .filter((reader) => reader !== undefined)
    .filter((reader) => typedSupportCode === undefined || reader.supportCode === wanted)
    .sort(
      (a, b) =>
        Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt) ||
        a.installId.localeCompare(b.installId),
    );
  return {
    readers: readers.slice((page - 1) * pageSize, page * pageSize),
    total: readers.length,
  };
}
