/** The slice of a SQLite connection that sets how the database keeps its journal. */
export interface JournaledDatabase {
  execAsync(sql: string): Promise<void>;
}

/**
 * Keeps a database the app writes on connections of their own, as expo-sqlite's exclusive
 * transaction does, in WAL mode: a read on the app's connection goes on while a write
 * commits, rather than one of them failing with «database is locked». The mode stays with the
 * file, so set it right after the open, before any other connection reaches the database.
 */
export async function readWhileWriting(db: JournaledDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL');
}
