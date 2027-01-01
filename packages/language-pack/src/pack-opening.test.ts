import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { afterEach, describe, expect, it } from 'vitest';

import type { PackMetadata } from '@slovo/contracts';

import { buildFromSnapshot, openLanguagePack } from './index';
import {
  PACK_FORMAT,
  createPackReader,
  openPack,
  type AppEditions,
  type PackDatabase,
} from './pack-reader';
import { nodePackDatabase } from './read-pack';
import { fixtureDir, validSnapshot } from './test-support';

// Opening a compiled pack the way the mobile shell does, over the Node driver.

const workDirs: string[] = [];
const openDatabases: DatabaseSync[] = [];

afterEach(() => {
  for (const db of openDatabases.splice(0)) db.close();
  for (const dir of workDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Builds the fixture Edition, whose id is `fixture`, from its snapshot into a fresh pack file. */
function buildPack(): { file: string; metadata: PackMetadata } {
  const dir = mkdtempSync(join(tmpdir(), 'slovo-pack-opening-'));
  workDirs.push(dir);
  const file = join(dir, 'language-pack.db');
  const built = buildFromSnapshot({
    editionDir: fixtureDir('valid'),
    snapshot: validSnapshot(),
    outFile: file,
  });
  if (!built.ok) throw new Error('No fixture pack');
  return { file, metadata: built.metadata };
}

const builtPack = (): string => buildPack().file;

function open(file: string, editions: AppEditions) {
  const db = new DatabaseSync(file, { readOnly: true });
  openDatabases.push(db);
  return openPack(nodePackDatabase(db), editions);
}

/** Changes the pack's metadata table in place, as a broken or foreign pack would have it. */
function editMetadata(file: string, sql: string): void {
  const db = new DatabaseSync(file);
  try {
    db.exec(sql);
  } finally {
    db.close();
  }
}

describe('openPack', () => {
  it('opens a pack of the app’s Edition, and its reader reads the pack', async () => {
    const built = buildPack();
    const opening = await open(built.file, { bundle: 'fixture', native: 'fixture' });

    if (!opening.ok) throw new Error(opening.reason);
    const metadata = {
      editionId: 'fixture',
      contentVersion: 9,
      contentChecksum: built.metadata.contentChecksum,
      packFormat: 14,
    };
    expect(metadata.contentChecksum).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(opening.metadata).toEqual(metadata);
    expect(await opening.reader.metadata()).toEqual(metadata);
    expect(await opening.reader.listIds('word')).toEqual(['w_fx0002', 'w_fx0003']);
  });

  it('gives the app its turn while it reads every Word, and reads them all in their order', async () => {
    const db = new DatabaseSync(builtPack(), { readOnly: true });
    openDatabases.push(db);
    const driver = nodePackDatabase(db);
    /** The pack with each of its two live Words five hundred times over. */
    const long: PackDatabase = {
      async getAllAsync<T>(sql: string, params: (string | number)[]) {
        const rows = await driver.getAllAsync<T>(sql, params);
        const areWords = Object.hasOwn(rows[0] ?? {}, 'part_of_speech');
        return areWords ? rows.flatMap((row) => Array.from({ length: 500 }, () => row)) : rows;
      },
    };
    let pauses = 0;
    const pause = () => {
      pauses += 1;
      return Promise.resolve();
    };

    const sliced = await createPackReader(long, { pause }).listWords();

    expect(sliced).toHaveLength(1000);
    expect(sliced).toEqual(await createPackReader(long).listWords());
    expect(pauses).toBe(3);
  });

  it('reads the Words of a Category through the index words_by_category', async () => {
    const db = new DatabaseSync(builtPack(), { readOnly: true });
    openDatabases.push(db);
    const pack = nodePackDatabase(db);
    const run: string[] = [];
    const recording: PackDatabase = {
      getAllAsync(sql, params) {
        run.push(sql);
        return pack.getAllAsync(sql, params);
      },
    };
    const opening = await openPack(recording, { bundle: 'fixture', native: 'fixture' });
    if (!opening.ok) throw new Error(opening.reason);
    run.length = 0;

    expect(await opening.reader.listIds('word', 'speech')).toEqual(['w_fx0002', 'w_fx0003']);

    const [sql] = run;
    if (sql === undefined) throw new Error('The reader ran no query');
    const plan = db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all('speech') as { detail: string }[];
    expect(plan.map((step) => step.detail).join('\n')).toContain(
      'USING COVERING INDEX words_by_category',
    );
  });

  it('opens it when the native app does not report its Edition', async () => {
    const opening = await open(builtPack(), { bundle: 'fixture', native: undefined });

    expect(opening.ok).toBe(true);
  });

  it('refuses a pack of another Edition, naming the Edition of each part', async () => {
    const opening = await open(builtPack(), { bundle: 'pl', native: 'pl' });

    expect(opening).toEqual({
      ok: false,
      reason:
        'The app mixes Editions (native app: "pl", JavaScript bundle: "pl", Language Pack: "fixture"). Rebuild the Language Pack and the native app for one Edition.',
    });
  });

  it('refuses a pack of another Edition when the native app does not report one', async () => {
    const opening = await open(builtPack(), { bundle: 'pl', native: undefined });

    expect(opening).toMatchObject({
      ok: false,
      reason: expect.stringContaining(
        'native app: not reported, JavaScript bundle: "pl", Language Pack: "fixture"',
      ) as string,
    });
  });

  it('refuses a native app of another Edition than the bundle and the pack', async () => {
    const opening = await open(builtPack(), { bundle: 'fixture', native: 'pl' });

    expect(opening).toMatchObject({
      ok: false,
      reason: expect.stringContaining('native app: "pl"') as string,
    });
  });

  it('refuses a pack of another pack format, which the app cannot read', async () => {
    const file = builtPack();
    editMetadata(
      file,
      `UPDATE metadata SET value = '${String(PACK_FORMAT - 1)}' WHERE key = 'pack_format'`,
    );

    expect(await open(file, { bundle: 'fixture', native: 'fixture' })).toEqual({
      ok: false,
      reason: `The Language Pack has pack format ${String(PACK_FORMAT - 1)}; this app reads pack format ${String(PACK_FORMAT)}. Rebuild the Language Pack.`,
    });
  });

  it('refuses a pack built before the Short Definition, whose Words have no column for it', async () => {
    const file = builtPack();
    editMetadata(file, 'ALTER TABLE words DROP COLUMN short_definition');

    expect(await open(file, { bundle: 'fixture', native: 'fixture' })).toEqual({
      ok: false,
      reason:
        'The Language Pack was built before the Short Definition: its Words have no short_definition column. Rebuild the Language Pack.',
    });
  });

  it('refuses a pack built before a Retired Word named the Word replacing it, whose Words have no column for it', async () => {
    const file = builtPack();
    editMetadata(file, 'ALTER TABLE words DROP COLUMN replaced_by');

    expect(await open(file, { bundle: 'fixture', native: 'fixture' })).toEqual({
      ok: false,
      reason:
        'The Language Pack was built before a Retired Word named the Word that replaces it: its Words have no replaced_by column. Rebuild the Language Pack.',
    });
  });

  it("refuses a pack built before a verb's aspect, whose Words have no column for it", async () => {
    const file = builtPack();
    editMetadata(file, 'ALTER TABLE words DROP COLUMN aspect');

    expect(await open(file, { bundle: 'fixture', native: 'fixture' })).toEqual({
      ok: false,
      reason:
        "The Language Pack was built before a verb's aspect: its Words have no aspect column. Rebuild the Language Pack.",
    });
  });

  it("refuses a pack built before a Word's Subcategory, whose Words have no column for it", async () => {
    const file = builtPack();
    editMetadata(file, 'ALTER TABLE words DROP COLUMN subcategory_id');

    expect(await open(file, { bundle: 'fixture', native: 'fixture' })).toEqual({
      ok: false,
      reason:
        "The Language Pack was built before a Word's Subcategory: its Words have no subcategory_id column. Rebuild the Language Pack.",
    });
  });

  it.each(['words', 'idioms'])(
    'refuses a pack built before an Entry could be kept out of the games, whose %s have no column for it',
    async (table) => {
      const file = builtPack();
      editMetadata(file, `ALTER TABLE ${table} DROP COLUMN out_of_game`);

      expect(await open(file, { bundle: 'fixture', native: 'fixture' })).toEqual({
        ok: false,
        reason: `The Language Pack was built before an Entry could be kept out of the games: its ${table} have no out_of_game column. Rebuild the Language Pack.`,
      });
    },
  );

  it("refuses a pack built before a Correction's own Distractors, which has no table for them", async () => {
    const file = builtPack();
    editMetadata(file, 'DROP TABLE correction_distractors');

    expect(await open(file, { bundle: 'fixture', native: 'fixture' })).toEqual({
      ok: false,
      reason:
        "The Language Pack was built before a Correction's own Distractors: it has no correction_distractors table. Rebuild the Language Pack.",
    });
  });

  it('refuses a pack built before Distractor pools, which has no table for them', async () => {
    const file = builtPack();
    editMetadata(file, 'DROP TABLE entry_distractors');

    expect(await open(file, { bundle: 'fixture', native: 'fixture' })).toEqual({
      ok: false,
      reason:
        'The Language Pack was built before Distractor pools: it has no entry_distractors table. Rebuild the Language Pack.',
    });
  });

  it.each(['corrections', 'idioms', 'synonym_rows', 'tips'])(
    'refuses a pack built before every kind had a rarity, whose %s have no column for it',
    async (table) => {
      const file = builtPack();
      editMetadata(file, `ALTER TABLE ${table} DROP COLUMN rarity`);

      expect(await open(file, { bundle: 'fixture', native: 'fixture' })).toEqual({
        ok: false,
        reason: `The Language Pack was built before every kind of Entry had a rarity: its ${table} have no rarity column. Rebuild the Language Pack.`,
      });
    },
  );

  it.each(['edition_id', 'content_version', 'pack_format'])(
    'fails on a pack whose metadata has no %s',
    async (key) => {
      const file = builtPack();
      editMetadata(file, `DELETE FROM metadata WHERE key = '${key}'`);

      await expect(open(file, { bundle: 'fixture', native: undefined })).rejects.toThrow();
      const pack = openLanguagePack(file);
      try {
        await expect(pack.metadata()).rejects.toThrow();
      } finally {
        pack.close();
      }
    },
  );

  it('opens a pack whose metadata has no checksum, as a Patch leaves it', async () => {
    const file = builtPack();
    editMetadata(file, "DELETE FROM metadata WHERE key = 'checksum'");

    const pack = openLanguagePack(file);
    try {
      expect((await pack.metadata()).contentChecksum).toBeUndefined();
    } finally {
      pack.close();
    }
  });

  it.each([
    ['content_version', 'three'],
    ['content_version', '0'],
    ['pack_format', 'one'],
    ['pack_format', '0'],
    ['checksum', 'sha256:abc'],
    ['edition_id', ''],
  ])('fails on a pack whose metadata has %s "%s"', async (key, value) => {
    const file = builtPack();
    editMetadata(file, `UPDATE metadata SET value = '${value}' WHERE key = '${key}'`);

    await expect(open(file, { bundle: 'fixture', native: undefined })).rejects.toThrow();
  });
});
