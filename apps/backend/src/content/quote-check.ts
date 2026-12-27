/**
 * The quote check job (ADR 0090): checks the quoted text of every record
 * changed since its last check against its first source's page, through the
 * sourcing port and the Postgres sourcing cache. A save never waits for it:
 * every write other than an import raises the record version, and a record
 * with no check at its version is unverified.
 */
import {
  quotedTextOf,
  quoteOnPage,
  type QuotedRecord,
  type SourcePage,
} from '@slovo/content-rules';
import { ENTRY_KINDS } from '@slovo/contracts';
import type { Clock } from '@slovo/server-core';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';

import type { Database } from '../database/database';
import {
  actionLog,
  contentCorrections,
  contentIdioms,
  contentSynonymRows,
  contentTips,
  contentVersions,
  contentWords,
  quoteChecks,
  sourcingCache,
} from '../database/schema';
import { TABLES } from './content-records';

/** The sourcing port: fetches a source page. */
export interface SourcePages {
  get(url: string): Promise<SourcePage>;
}

/** How long a cached page (a 200 or a 404) stands in for the source: 30 days. */
export const QUOTE_CHECK_FRESHNESS_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * How long a source's refusal (a 403, a 429, a 5xx) stands: a day, so a
 * source that blocks the check is not asked again every hour.
 */
export const QUOTE_CHECK_FAILURE_FRESHNESS_MS = 24 * 60 * 60 * 1000;

/**
 * The most of a page the check reads and the sourcing cache keeps: a quote
 * sits in the page's dictionary article, near its top, and a whole page per
 * source would outgrow the database.
 */
export const QUOTE_CHECK_PAGE_MAX_CHARS = 300_000;

/** Whether a page answer is the source's own (a page or no such page), not a refusal. */
const answered = (status: number) => status === 200 || status === 404;

type Db = Pick<Database['db'], 'select'>;
type QuotedKind = QuotedRecord['kind'];

/** A live quoted record changed since the import, unverified at its version, with its first source's page. */
interface Unverified {
  readonly record: QuotedRecord;
  readonly id: string;
  readonly recordVersion: number;
  readonly url: string;
}

/** A quoted record is an Entry. */
const QUOTED_KINDS: readonly QuotedKind[] = ENTRY_KINDS;

type Table = (typeof TABLES)[QuotedKind];
type Check = 'unverified' | 'verified' | 'failed';

/**
 * The Edition's live quoted records an Admin user or an Агент changed. An
 * imported record passed `pnpm content verify` in CI, and a record with no
 * source page (a Tip quoting its book alone) has nothing to fetch: neither is
 * listed.
 */
const liveOf = (table: Table, editionId: string) =>
  and(eq(table.editionId, editionId), eq(table.retired, false), ne(table.changedBy, 'import'));

/** The check state of a record at its version, from the Edition's quote checks. */
async function checkStateOf(db: Db, editionId: string) {
  const checks = await db.select().from(quoteChecks).where(eq(quoteChecks.editionId, editionId));
  const byRecord = new Map(checks.map((check) => [`${check.kind}:${check.id}`, check]));
  return (kind: QuotedKind, id: string, recordVersion: number): Check => {
    const check = byRecord.get(`${kind}:${id}`);
    return check?.recordVersion !== recordVersion
      ? 'unverified'
      : check.outcome === 'verified'
        ? 'verified'
        : 'failed';
  };
}

/**
 * Each listed record's kind, id and check at its version. It reads only each
 * record's id, version and first source url, not its fields.
 */
async function checkStates(db: Db, editionId: string) {
  const checkOf = await checkStateOf(db, editionId);
  const states: { kind: QuotedKind; id: string; check: Check }[] = [];
  for (const kind of QUOTED_KINDS) {
    const table = TABLES[kind];
    const rows = await db
      .select({
        id: table.id,
        recordVersion: table.recordVersion,
        url: sql<string | null>`${table.fields}->'sources'->0->>'url'`,
      })
      .from(table)
      .where(liveOf(table, editionId));
    for (const { id, recordVersion, url } of rows) {
      if (url !== null) states.push({ kind, id, check: checkOf(kind, id, recordVersion) });
    }
  }
  return states;
}

/** The listed records unverified at their version, with their fields: those of the others are not read. */
async function unverifiedRecords(db: Db, editionId: string): Promise<Unverified[]> {
  const states = await checkStates(db, editionId);
  const unverifiedOf = (table: Table, kind: QuotedKind) =>
    and(
      liveOf(table, editionId),
      inArray(
        table.id,
        states
          .filter((state) => state.kind === kind && state.check === 'unverified')
          .map(({ id }) => id),
      ),
    );
  const rows = [
    ...(
      await db
        .select({
          id: contentWords.id,
          fields: contentWords.fields,
          recordVersion: contentWords.recordVersion,
        })
        .from(contentWords)
        .where(unverifiedOf(contentWords, 'word'))
    ).map((row) => ({ ...row, record: { kind: 'word', fields: row.fields } as const })),
    ...(
      await db
        .select({
          id: contentCorrections.id,
          fields: contentCorrections.fields,
          recordVersion: contentCorrections.recordVersion,
        })
        .from(contentCorrections)
        .where(unverifiedOf(contentCorrections, 'correction'))
    ).map((row) => ({ ...row, record: { kind: 'correction', fields: row.fields } as const })),
    ...(
      await db
        .select({
          id: contentIdioms.id,
          fields: contentIdioms.fields,
          recordVersion: contentIdioms.recordVersion,
        })
        .from(contentIdioms)
        .where(unverifiedOf(contentIdioms, 'idiom'))
    ).map((row) => ({ ...row, record: { kind: 'idiom', fields: row.fields } as const })),
    ...(
      await db
        .select({
          id: contentSynonymRows.id,
          fields: contentSynonymRows.fields,
          recordVersion: contentSynonymRows.recordVersion,
        })
        .from(contentSynonymRows)
        .where(unverifiedOf(contentSynonymRows, 'synonymRow'))
    ).map((row) => ({ ...row, record: { kind: 'synonymRow', fields: row.fields } as const })),
    ...(
      await db
        .select({
          id: contentTips.id,
          fields: contentTips.fields,
          recordVersion: contentTips.recordVersion,
        })
        .from(contentTips)
        .where(unverifiedOf(contentTips, 'tip'))
    ).map((row) => ({ ...row, record: { kind: 'tip', fields: row.fields } as const })),
  ];
  return rows.flatMap(({ id, recordVersion, record }): Unverified[] => {
    const url = record.fields.sources[0]?.url;
    return url === undefined ? [] : [{ record, id, recordVersion, url }];
  });
}

/**
 * The refusal the sourcing cache keeps of the page, a 403, 429 or 5xx the
 * check is asked again a day later: its status and when it was answered;
 * none when the page answered, or was never fetched.
 */
export async function sourceRefusal(db: Db, url: string) {
  const [cached] = await db
    .select({ status: sourcingCache.httpStatus, at: sourcingCache.fetchedAt })
    .from(sourcingCache)
    .where(eq(sourcingCache.pageUrl, url));
  return cached === undefined || answered(cached.status) ? undefined : cached;
}

/** The content report's quote check counts for the Edition, from each record's id, version and url alone. */
export async function quoteCheckCounts(db: Db, editionId: string) {
  const counts = { unverified: 0, failed: 0 };
  for (const { check } of await checkStates(db, editionId)) {
    if (check !== 'verified') counts[check] += 1;
  }
  return counts;
}

export function createQuoteCheck({
  database,
  clock,
  pages,
}: {
  database: Database;
  clock: Clock;
  pages: SourcePages;
}) {
  const { db } = database;

  /**
   * The page from the sourcing cache while fresh, else from the source, cut
   * to the most the check reads. Every answer with a status is cached: a page
   * or a 404 for 30 days, a refusal for a day. A page the cache cannot keep
   * is checked all the same, so it never ends the run.
   */
  async function pageOf(url: string): Promise<SourcePage | undefined> {
    const now = clock.now();
    const [cached] = await db.select().from(sourcingCache).where(eq(sourcingCache.pageUrl, url));
    if (
      cached !== undefined &&
      now.getTime() - cached.fetchedAt.getTime() <
        (answered(cached.httpStatus) ? QUOTE_CHECK_FRESHNESS_MS : QUOTE_CHECK_FAILURE_FRESHNESS_MS)
    ) {
      return { status: cached.httpStatus, body: cached.body };
    }
    let fetched: SourcePage;
    try {
      fetched = await pages.get(url);
    } catch {
      return undefined;
    }
    const page = {
      status: fetched.status,
      // Postgres keeps no NUL character in a text.
      body: fetched.body.replaceAll('\u0000', '').slice(0, QUOTE_CHECK_PAGE_MAX_CHARS),
    };
    const row = { pageUrl: url, httpStatus: page.status, body: page.body, fetchedAt: now };
    try {
      await db
        .insert(sourcingCache)
        .values(row)
        .onConflictDoUpdate({ target: sourcingCache.pageUrl, set: row });
    } catch (error) {
      const { cause } = error instanceof Error ? error : {};
      console.error(
        `quote-check: a page of ${new URL(url).host} was not cached: ${cause instanceof Error ? cause.message : 'the write failed'}`,
      );
    }
    return page;
  }

  /**
   * Checks every unverified record of every imported Edition once. A quote not
   * on its page is flagged for the Content queue with the finding; the record
   * stays live. A page that could not be fetched leaves the record unverified
   * for the next run.
   */
  async function run() {
    const counts = { verified: 0, failed: 0, unfetched: 0 };
    const imported = await db
      .select({ editionId: contentVersions.editionId })
      .from(contentVersions);
    // A page many records quote is read once a run.
    const pagesOfRun = new Map<string, Promise<SourcePage | undefined>>();
    const pageOnce = (url: string) => {
      const page = pagesOfRun.get(url) ?? pageOf(url);
      pagesOfRun.set(url, page);
      return page;
    };
    for (const { editionId } of imported) {
      for (const { record, id, recordVersion, url } of await unverifiedRecords(db, editionId)) {
        const page = await pageOnce(url);
        const found = page === undefined ? undefined : quoteOnPage(quotedTextOf(record), url, page);
        if (found === undefined || found.outcome === 'fetch-failed') {
          counts.unfetched += 1;
          continue;
        }
        const finding =
          found.outcome === 'ok'
            ? null
            : found.outcome === 'llm'
              ? `quote not found: on ${url} only a language model's block holds it`
              : `quote not found: «${found.quote}» is not on ${url}`;
        const now = clock.now();
        await db.transaction(async (tx) => {
          const check = {
            recordVersion,
            outcome: finding === null ? ('verified' as const) : ('not-found' as const),
            finding,
            checkedAt: now,
          };
          await tx
            .insert(quoteChecks)
            .values({ editionId, kind: record.kind, id, ...check })
            .onConflictDoUpdate({
              target: [quoteChecks.editionId, quoteChecks.kind, quoteChecks.id],
              set: check,
            });
          if (finding === null) return;
          await tx.insert(actionLog).values({
            who: { kind: 'command', command: 'quote-check' },
            at: now,
            what: `content.${record.kind}.flag`,
            before: null,
            after: { id },
            reason: finding,
            editionId,
            batchId: null,
          });
        });
        counts[finding === null ? 'verified' : 'failed'] += 1;
      }
    }
    return counts;
  }

  return { run };
}
