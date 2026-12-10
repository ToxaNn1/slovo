import { join } from 'node:path';

import { readSnapshotFile } from '@slovo/language-pack';
import { EDITIONS_DIR } from '@slovo/language-pack/edition';
import { systemClock } from '@slovo/server-core';
import { describe, expect, it, onTestFinished } from 'vitest';

import { createDatabase } from '../database/database';
import { readEditions } from '../edition/edition-folders';
import { createEditions } from '../edition/editions';
import { silentLogger, TEST_MEDIA_BASE, testApp, testDatabaseUrl } from '../test-support';
import { createContentStore } from './content-store';
import { createMediaRows } from './media-rows';

const editionDir = join(EDITIONS_DIR, 'uk');
// The committed seed of an empty database: a slice of the UA Edition's content.
const seed = readSnapshotFile(join(editionDir, 'seed-snapshot.json'));

/** The seed with the Word `w_009orq` changed as `change` says. */
function seedWithWord(change: (word: (typeof seed.words)[number]) => (typeof seed.words)[number]) {
  return {
    ...seed,
    words: seed.words.map((word) => (word.id === 'w_009orq' ? change(word) : word)),
  };
}

// The file's tests share its database, so the ones that find nothing imported come first.
describe('importing a content snapshot into the database', () => {
  it('refuses a snapshot that breaks a content rule by the rule name and writes nothing', async () => {
    const broken = seedWithWord((word) => ({ ...word, categoryId: 'no-such-category' }));
    const { client, importSnapshot } = testApp();

    const imported = await importSnapshot('uk', editionDir, broken);

    expect(imported).toMatchObject({
      ok: false,
      reason: 'refused',
      refusals: [expect.objectContaining({ rule: 'word-category', entryId: 'w_009orq' })],
    });
    await expect(client.content.snapshot({ editionId: 'uk' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('answers no snapshot of an Edition not imported, so it takes no content writes yet', async () => {
    const { client } = testApp();

    await expect(client.content.snapshot({ editionId: 'uk' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
  });

  it('refuses the snapshot of another Edition than the one named', async () => {
    const { importSnapshot } = testApp();

    expect(await importSnapshot('xx', editionDir, seed)).toEqual({
      ok: false,
      reason: 'unknown-edition',
    });
  });

  it('answers the snapshot it imported, every record, id and retired flag kept, at its content version', async () => {
    const { client, importSnapshot } = testApp();

    const imported = await importSnapshot('uk', editionDir, seed);
    const snapshot = await client.content.snapshot({ editionId: 'uk' });

    expect(imported).toEqual({
      ok: true,
      contentVersion: seed.contentVersion,
      counts: {
        words: seed.words.length,
        idioms: seed.idioms.length,
        corrections: seed.corrections.length,
        tips: seed.tips.length,
        synonymRows: seed.synonymRows.length,
        curatedCollections: seed.curatedCollections.length,
        crosswordDays: seed.crosswordDays.length,
      },
    });
    expect(snapshot).toEqual({ ...seed, mediaBase: TEST_MEDIA_BASE });
    expect(snapshot.corrections.some((correction) => correction.retired)).toBe(true);
  });

  it('leaves an imported Edition as it is without the override and imports over it with it, one version on', async () => {
    const { client, importSnapshot } = testApp();
    const before = await client.content.snapshot({ editionId: 'uk' });

    const refused = await importSnapshot('uk', editionDir, seed);
    const kept = await client.content.snapshot({ editionId: 'uk' });
    const overridden = await importSnapshot('uk', editionDir, seed, { override: true });

    expect(refused).toEqual({ ok: false, reason: 'already-imported' });
    expect(kept).toEqual(before);
    expect(overridden).toMatchObject({ ok: true, contentVersion: before.contentVersion + 1 });
    expect(await client.content.snapshot({ editionId: 'uk' })).toMatchObject({
      contentVersion: before.contentVersion + 1,
      words: seed.words,
    });
  });

  // Review 10.12: the site, the videos and the tools read the whole snapshot; a version is read from the tables once.
  it('keeps the snapshot it read while the content version stands, and reads the next version anew', async () => {
    const database = createDatabase(testDatabaseUrl(), silentLogger);
    onTestFinished(() => database.close());
    const { importSnapshot } = testApp({ database });
    const store = createContentStore({
      database,
      clock: systemClock,
      editions: createEditions({
        database,
        clock: systemClock,
        editions: readEditions(EDITIONS_DIR),
        alerts: { send: () => Promise.resolve() },
      }),
    });

    const first = await store.snapshot('uk');
    const again = await store.snapshot('uk');
    await importSnapshot('uk', editionDir, seed, { override: true });
    const next = await store.snapshot('uk');

    expect(first).toBeDefined();
    expect(again).toBe(first);
    expect(next).not.toBe(first);
    expect(next?.contentVersion).toBe((first?.contentVersion ?? 0) + 1);
  });

  it('retires a record the snapshot of an override no longer holds, keeping it', async () => {
    // The database holds a Word the snapshot of the override never had.
    const [word] = seed.words;
    if (word === undefined) throw new Error('the seed holds no Word');
    // «обру́чик».
    const extra = { ...word, id: 'w_zzzzzz', lemma: 'обручик' };
    const { client, importSnapshot } = testApp();
    await importSnapshot(
      'uk',
      editionDir,
      { ...seed, words: [...seed.words, extra] },
      {
        override: true,
      },
    );

    const again = await importSnapshot('uk', editionDir, seed, { override: true });

    expect(again).toMatchObject({ ok: true });
    const snapshot = await client.content.snapshot({ editionId: 'uk' });
    expect(snapshot.words.find(({ id }) => id === 'w_zzzzzz')).toMatchObject({ retired: true });
    expect(snapshot.words).toHaveLength(seed.words.length + 1);
  });

  it('retires the Recordings of a Word an override changes the Lemma of, and asks for new ones', async () => {
    const changed = seedWithWord((word) => ({ ...word, lemma: 'обручик' }));
    const { client, importSnapshot, database } = testApp();
    await importSnapshot('uk', editionDir, seed, { override: true });
    await createMediaRows({ database, clock: systemClock }).saveRecording('uk', {
      wordId: 'w_009orq',
      narratorVoice: 'oksana',
      recordingKind: 'plain',
      hash: 'c'.repeat(64),
      size: 7000,
      durationMs: 900,
    });

    await importSnapshot('uk', editionDir, changed, { override: true });

    const snapshot = await client.content.snapshot({ editionId: 'uk' });
    expect(snapshot.recordings.filter(({ wordId }) => wordId === 'w_009orq')).toMatchObject([
      { retired: true },
    ]);
    expect(snapshot.needsNewRecording).toEqual(['w_009orq']);
  });

  // Review 10.12: the flag is content of the snapshot, so clearing it alone is a write of a new version.
  it('raises the content version when saved Recordings only clear «needs new Recordings», so the snapshot kept drops the Word', async () => {
    const { client, importSnapshot, database } = testApp();
    const rows = createMediaRows({ database, clock: systemClock });
    const file = {
      wordId: 'w_009orq',
      narratorVoice: 'oksana',
      recordingKind: 'plain',
      hash: 'd'.repeat(64),
      size: 7000,
      durationMs: 900,
    } as const;
    await importSnapshot('uk', editionDir, seed, { override: true });
    await rows.saveRecording('uk', file);
    await importSnapshot(
      'uk',
      editionDir,
      { ...seed, needsNewRecording: ['w_009orq'] },
      { override: true },
    );
    const waiting = await client.content.snapshot({ editionId: 'uk' });
    const word = seed.words.find(({ id }) => id === 'w_009orq');

    // The files the Word has already: no media row changes.
    const saved = await rows.saveRecordings(
      'uk',
      [
        {
          wordId: 'w_009orq',
          read: { lemma: word?.lemma ?? '', stress: word?.stress ?? [] },
          files: [file],
        },
      ],
      systemClock.now(),
    );

    expect(waiting.needsNewRecording).toEqual(['w_009orq']);
    expect(waiting.recordings.filter(({ hash }) => hash === file.hash)).toMatchObject([
      { wordId: 'w_009orq', retired: false },
    ]);
    expect(saved).toMatchObject({ ok: true, contentVersion: waiting.contentVersion + 1 });
    const after = await client.content.snapshot({ editionId: 'uk' });
    expect(after.needsNewRecording).toEqual([]);
    expect(after.recordings).toEqual(waiting.recordings);

    // Saved once more, nothing is left to change: the version stands.
    const again = await rows.saveRecordings(
      'uk',
      [
        {
          wordId: 'w_009orq',
          read: { lemma: word?.lemma ?? '', stress: word?.stress ?? [] },
          files: [file],
        },
      ],
      systemClock.now(),
    );
    expect(again).toMatchObject({ ok: true, contentVersion: waiting.contentVersion + 1 });
  });
});
