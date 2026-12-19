import type { Clock, Edition, EditionRegistry } from '@slovo/server-core';

import type { Database } from '../database/database';
import { actionLog } from '../database/schema';
import { holdContentVersion, importContentVersion, publishContentVersion } from './content-records';

type Transaction = Parameters<Parameters<Database['db']['transaction']>[0]>[0];

/** An Action log row of a content change: who did what, and to which record. */
export type ContentLogRow = Pick<
  typeof actionLog.$inferInsert,
  'who' | 'what' | 'before' | 'after' | 'reason' | 'batchId'
>;

/** What a content change runs with, inside the Edition's write lock. */
export interface ContentChange {
  readonly tx: Transaction;
  readonly editionId: string;
  /** The content version the Edition is at when the change starts. */
  readonly contentVersion: number;
  /** The content version the change publishes, if it publishes. */
  readonly next: number;
  readonly now: Date;
  /** Publishes `next` when the change commits: every save publishes at once (ADR 0090). */
  readonly publish: () => void;
  /** Writes an Action log row of the change, at its time and for its Edition (ADR 0088). */
  readonly log: (row: ContentLogRow) => Promise<void>;
}

/** Why a content change did not run. */
export type ContentChangeRefusal =
  | { readonly ok: false; readonly reason: 'not-found' }
  | { readonly ok: false; readonly reason: 'not-imported' };

/**
 * The one way to change an Edition's imported content: the change runs in a
 * transaction under the Edition's write lock, refused while the content is
 * not imported; it publishes the next content version once if it asks to,
 * and its Action log rows carry its time and Edition.
 */
export function createContentChange({
  database: { db },
  clock,
}: {
  database: Database;
  clock: Clock;
}) {
  return function changeContent<R>(
    editionId: string,
    change: (change: ContentChange) => Promise<R>,
  ): Promise<R | { readonly ok: false; readonly reason: 'not-imported' }> {
    return db.transaction(async (tx) => {
      const contentVersion = await holdContentVersion(tx, editionId);
      if (contentVersion === undefined) return { ok: false, reason: 'not-imported' } as const;
      const now = clock.now();
      const next = contentVersion + 1;
      const asked = { publish: false };
      const result = await change({
        tx,
        editionId,
        contentVersion,
        next,
        now,
        publish: () => {
          asked.publish = true;
        },
        log: async (row) => {
          await tx
            .insert(actionLog)
            .values({ reason: null, batchId: null, ...row, at: now, editionId });
        },
      });
      if (asked.publish) await publishContentVersion(tx, editionId, next, now);
      return result;
    });
  };
}

/** What an import runs with, inside the Edition's write lock. */
export interface ContentImport {
  readonly tx: Transaction;
  readonly editionId: string;
  /** The content version the Edition is at, none before its first import. */
  readonly held: number | undefined;
  readonly now: Date;
  /** Publishes `contentVersion` as the Edition's imported content when the import commits. */
  readonly publish: (contentVersion: number) => void;
}

/**
 * The one way to import an Edition's content: under the same write lock as
 * every content change, taken whether or not the content is imported yet; it
 * publishes the content version it asks for once, as imported at `now`.
 */
export function createContentImport({ database: { db } }: { database: Database }) {
  return function importContent<R>(
    editionId: string,
    now: Date,
    change: (change: ContentImport) => Promise<R>,
  ): Promise<R> {
    return db.transaction(async (tx) => {
      const held = await holdContentVersion(tx, editionId);
      const asked: { contentVersion?: number } = {};
      const result = await change({
        tx,
        editionId,
        held,
        now,
        publish: (contentVersion) => {
          asked.contentVersion = contentVersion;
        },
      });
      if (asked.contentVersion !== undefined)
        await importContentVersion(tx, editionId, asked.contentVersion, now);
      return result;
    });
  };
}

/** A content change of an Edition the backend serves: refused with `not-found` for any other. */
export function createEditionContentChange({
  database,
  clock,
  editions,
}: {
  database: Database;
  clock: Clock;
  editions: EditionRegistry;
}) {
  const changeContent = createContentChange({ database, clock });
  return async function changeEditionContent<R>(
    editionId: string,
    change: (change: ContentChange & { readonly edition: Edition }) => Promise<R>,
  ): Promise<R | ContentChangeRefusal> {
    const edition = editions.find(editionId);
    if (edition === undefined) return { ok: false, reason: 'not-found' };
    return changeContent(editionId, (each) => change({ ...each, edition }));
  };
}
