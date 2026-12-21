import { WAIT_WHILE_LOCKED } from '../user-state/user-state-sqlite';

/**
 * What the connection that reads the pack runs first. The pack is kept in
 * WAL mode, as the user state is, so its reads go on while a Patch or a media
 * row is written on a connection of its own: they see the pack as it was
 * before that write until it commits. Without it a Patch that outgrows
 * SQLite's page cache, as a new install's first one does, locks every read of
 * the pack until it commits, for tens of seconds after a launch: a read then
 * fails with "database is locked" after its wait, so «Розкрий слово» opened
 * nothing and the composition could not reopen (owner, 21.12). The mode stays
 * in the file; a pack replaced by the bundled one is put in it again here.
 */
export async function preparePackConnection(db: {
  execAsync(sql: string): Promise<void>;
}): Promise<void> {
  // Turning WAL on takes the lock too.
  await db.execAsync(WAIT_WHILE_LOCKED);
  await db.execAsync('PRAGMA journal_mode = WAL');
}
