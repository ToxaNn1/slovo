import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { describe, expect, it } from 'vitest';

import { preparePackConnection } from './pack-connection';

const words = 'SELECT id FROM words ORDER BY id';

describe("a pack's connection", () => {
  it('reads the pack while a Patch holds its transaction open, and the Patch once it commits', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'slovo-pack-')), 'language-pack.db');
    const reader = new DatabaseSync(file);
    await preparePackConnection({
      execAsync: (sql) => {
        reader.exec(sql);
        return Promise.resolve();
      },
    });
    reader.exec("CREATE TABLE words (id TEXT); INSERT INTO words VALUES ('w_one')");
    // The lock a Patch holds once its changes outgrow SQLite's page cache, as a new install's first one does.
    const patch = new DatabaseSync(file);
    patch.exec("BEGIN EXCLUSIVE; INSERT INTO words VALUES ('w_two')");

    expect(reader.prepare(words).all()).toEqual([{ id: 'w_one' }]);

    patch.exec('COMMIT');
    expect(reader.prepare(words).all()).toEqual([{ id: 'w_one' }, { id: 'w_two' }]);
    patch.close();
    reader.close();
  }, 15_000);
});
