import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { readWhileWriting } from './sqlite-journal';

// The Language Pack and the user state are each read on the app's connection while a write,
// such as a Patch, commits on a connection of its own (expo-sqlite's exclusive transaction).
// The first launch after the app's data is cleared ran both at once: the Daily Crossword's
// read failed with «database is locked».

let dir: string;
let file: string;
const connections: DatabaseSync[] = [];

function connect(): DatabaseSync {
  const db = new DatabaseSync(file);
  connections.push(db);
  return db;
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'slovo-journal-'));
  file = join(dir, 'pack.db');
  const setup = new DatabaseSync(file);
  setup.exec(
    "CREATE TABLE words (id TEXT PRIMARY KEY, lemma TEXT); INSERT INTO words VALUES ('1', 'верболіз')",
  );
  setup.close();
});

afterEach(() => {
  for (const db of connections.splice(0)) db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('a database the app reads while another connection writes', () => {
  it('commits a write made while a read is under way, and the read goes on', async () => {
    const app = connect();
    await readWhileWriting({
      execAsync: (sql) => {
        app.exec(sql);
        return Promise.resolve();
      },
    });
    // The app's read is under way, as a screen reads the pack.
    app.exec('BEGIN');
    expect(app.prepare('SELECT lemma FROM words WHERE id = ?').get('1')).toEqual({
      lemma: 'верболіз',
    });

    const patch = connect();
    patch.exec('BEGIN');
    patch.prepare('UPDATE words SET lemma = ? WHERE id = ?').run('гуральня', '1');
    expect(() => {
      patch.exec('COMMIT');
    }).not.toThrow();

    // The read under way still sees the pack as it began; the next one sees the write.
    expect(app.prepare('SELECT lemma FROM words WHERE id = ?').get('1')).toEqual({
      lemma: 'верболіз',
    });
    app.exec('COMMIT');
    expect(app.prepare('SELECT lemma FROM words WHERE id = ?').get('1')).toEqual({
      lemma: 'гуральня',
    });
  });
});
