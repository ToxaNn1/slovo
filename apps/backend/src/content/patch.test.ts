import { categoryAlone } from '@slovo/contracts';
import { PATCH_FORMAT, type ApiClient } from '@slovo/contracts/api';
import { ukrainianFolder, ukrainianSnapshot } from '@slovo/language-pack/test-support';
import { createAdminAccess, systemClock } from '@slovo/server-core';
import { describe, expect, it, onTestFinished } from 'vitest';

import { runAdminCommand } from '../admin/admin-command';
import { createAdminStore, hashToken } from '../admin/admin-store';
import { createDatabase } from '../database/database';
import { systemRandom } from '../random';
import {
  adminCommandDeps,
  createTestDatabase,
  silentLogger,
  testApp,
  testDatabaseUrl,
  TEST_MEDIA_BASE,
  publishedAtOnce,
} from '../test-support';

/**
 * The backend on a database of the test's own, with a Власник, the UA
 * Edition imported unless told otherwise, and an Агент's client.
 */
async function contentBackend({ imported = true }: { imported?: boolean } = {}) {
  const own = await createTestDatabase(testDatabaseUrl());
  onTestFinished(() => own.drop());
  const database = createDatabase(own.url, silentLogger);
  onTestFinished(() => database.close());
  const backend = testApp({ database });
  const admin = createAdminAccess({
    store: createAdminStore(database),
    clock: systemClock,
    random: systemRandom,
    hash: hashToken,
  });
  const commandDeps = adminCommandDeps(admin, database);
  const out: string[] = [];
  const io = { out: (line: string) => out.push(line), err: () => undefined };
  await runAdminCommand(['owner', 'add', 'owner@example.com'], commandDeps, io);
  await runAdminCommand(['agent', 'add', 'claude-content'], commandDeps, io);
  const token = out.find((line) => line.startsWith('slovo_agent_'));
  if (token === undefined) throw new Error('no Агент token');
  if (imported) {
    const result = await backend.importSnapshot('uk', ukrainianFolder.dir, ukrainianSnapshot());
    if (!result.ok) throw new Error('the UA Edition did not import');
  }
  const agent = backend.clientOf(token);
  const { batchId } = imported
    ? await publishedAtOnce(database, agent.admin.content.openBatch({ editionId: 'uk' }))
    : { batchId: '00000000-0000-4000-8000-000000000000' };
  return { ...backend, admin, agent, batchId };
}

const snapshotOf = (client: ApiClient) => client.content.snapshot({ editionId: 'uk' });

/** «Changed since my version», asked as the app asks it. */
const patchOf = (client: ApiClient, since: number, ifNoneMatch?: string) =>
  client.content.patch({
    params: { editionId: 'uk' },
    query: { since, patchFormat: PATCH_FORMAT },
    ...(ifNoneMatch === undefined ? {} : { headers: { 'if-none-match': ifNoneMatch } }),
  });

/** The Patch of a 200 answer. */
function patchIn(answer: Awaited<ReturnType<typeof patchOf>>) {
  if (answer.status !== 200 || answer.body.status !== 'patch') {
    throw new Error(`no Patch: ${JSON.stringify(answer)}`);
  }
  return answer.body.patch;
}

const NO_RECORDS = {
  mediaBase: TEST_MEDIA_BASE,
  recordings: [],
  illustrations: [],
  words: [],
  idioms: [],
  corrections: [],
  tips: [],
  synonymRows: [],
  curatedCollections: [],
  crosswordDays: [],
  // Every Patch carries the Edition's whole lists of Categories (#2685), each
  // without its Subcategories, which an app before them would refuse (ADR 0239).
  categories: ukrainianFolder.config.categories.map(categoryAlone),
  correctionCategories: ukrainianFolder.config.correctionCategories,
};

const WORD_ID = 'w_009orq';

/** A SHA-256 in hex made of one repeated digit, as a media file's hash. */
const hashOf = (digit: string) => digit.repeat(64);

const EDITOR = { kind: 'admin-user', email: 'editor@example.com' } as const;

describe('the Patch read API', () => {
  it('answers the one record edited since the device version, and a Retired one with its flag', async () => {
    const { client, agent, batchId } = await contentBackend();
    const before = await snapshotOf(client);
    const word = before.words.find((found) => found.id === WORD_ID);
    if (word === undefined) throw new Error(`no Word ${WORD_ID}`);
    const edited = { ...word, primaryDefinition: 'Кільце з металу чи дерева.' };
    await agent.admin.content.edit({
      editionId: 'uk',
      kind: 'word',
      id: WORD_ID,
      batchId,
      recordVersion: 1,
      fields: edited,
    });

    const afterEdit = patchIn(await patchOf(client, before.contentVersion));
    expect(afterEdit).toEqual({
      editionId: 'uk',
      since: before.contentVersion,
      contentVersion: before.contentVersion + 1,
      patchFormat: PATCH_FORMAT,
      ...NO_RECORDS,
      words: [edited],
    });

    const idiom = before.idioms[0];
    if (idiom === undefined) throw new Error('no Idiom');
    await agent.admin.content.retire({
      editionId: 'uk',
      kind: 'idiom',
      id: idiom.id,
      batchId,
      recordVersion: 1,
    });
    const afterRetire = patchIn(await patchOf(client, afterEdit.contentVersion));
    expect(afterRetire.contentVersion).toBe(afterEdit.contentVersion + 1);
    expect(afterRetire.idioms).toEqual([{ ...idiom, retired: true }]);
    expect(afterRetire.words).toEqual([]);
  });

  it('answers 304 to the current version with the kept ETag, and the new record once one more edit lands', async () => {
    const { client, agent, batchId } = await contentBackend();
    const { contentVersion, words } = await snapshotOf(client);
    const first = await patchOf(client, contentVersion);
    expect(patchIn(first)).toEqual({
      editionId: 'uk',
      since: contentVersion,
      contentVersion,
      patchFormat: PATCH_FORMAT,
      ...NO_RECORDS,
    });
    const { etag } = first.headers;

    await expect(patchOf(client, contentVersion, etag)).resolves.toMatchObject({
      status: 304,
      headers: { etag },
    });

    const word = words.find((found) => found.id === WORD_ID);
    if (word === undefined) throw new Error(`no Word ${WORD_ID}`);
    const edited = { ...word, primaryDefinition: 'Кільце з металу чи дерева.' };
    await agent.admin.content.edit({
      editionId: 'uk',
      kind: 'word',
      id: WORD_ID,
      batchId,
      recordVersion: 1,
      fields: edited,
    });
    const next = await patchOf(client, contentVersion, etag);
    expect(next.status).toBe(200);
    expect(next.headers.etag).not.toBe(etag);
    expect(patchIn(next).words).toEqual([edited]);
  });

  it('brings the Categories once to a device at the current version that holds a Patch from before them (#2685)', async () => {
    const { client } = await contentBackend();
    const { contentVersion } = await snapshotOf(client);
    // The ETag a backend before the Categories gave the same content version.
    const before = `"uk.${String(contentVersion)}.p${String(PATCH_FORMAT)}"`;

    const answer = await patchOf(client, contentVersion, before);
    expect(patchIn(answer)).toEqual({
      editionId: 'uk',
      since: contentVersion,
      contentVersion,
      patchFormat: PATCH_FORMAT,
      ...NO_RECORDS,
    });
    expect(answer.headers.etag).not.toBe(before);
    await expect(patchOf(client, contentVersion, answer.headers.etag)).resolves.toMatchObject({
      status: 304,
    });
  });

  it('lets the CDN keep a Patch for a minute while the device revalidates it, the 304 included', async () => {
    const { client } = await contentBackend();
    const { contentVersion } = await snapshotOf(client);
    const cdnCacheable = 'public, max-age=0, s-maxage=60';

    const first = await patchOf(client, contentVersion);
    expect(first.headers['cache-control']).toBe(cdnCacheable);

    await expect(patchOf(client, contentVersion, first.headers.etag)).resolves.toMatchObject({
      status: 304,
      headers: { etag: first.headers.etag, 'cache-control': cdnCacheable },
    });
  });

  it('gives a device at version 0 every record of every kind', async () => {
    const { client, media } = await contentBackend();
    // An imported Edition carries no media rows: they come from the Media Store.
    await media.saveRecording('uk', {
      wordId: WORD_ID,
      narratorVoice: 'oksana',
      recordingKind: 'plain',
      hash: hashOf('a'),
      size: 7000,
      durationMs: 900,
    });
    await media.saveIllustration(
      'uk',
      { wordId: WORD_ID, hash: hashOf('b'), size: 40_000 },
      new Date(),
      EDITOR,
    );
    const { editionId, contentVersion, mediaBase, needsNewRecording, ...kinds } =
      await snapshotOf(client);
    expect(needsNewRecording).toEqual([]);
    for (const records of Object.values(kinds)) expect(records).not.toEqual([]);

    expect(patchIn(await patchOf(client, 0))).toEqual({
      editionId,
      since: 0,
      contentVersion,
      patchFormat: PATCH_FORMAT,
      mediaBase,
      ...kinds,
      categories: NO_RECORDS.categories,
      correctionCategories: NO_RECORDS.correctionCategories,
    });
  });

  it('keeps a device ahead of the backend at its own content version, with no record', async () => {
    const { client } = await contentBackend();
    const { contentVersion } = await snapshotOf(client);

    expect(patchIn(await patchOf(client, contentVersion + 5))).toEqual({
      editionId: 'uk',
      since: contentVersion + 5,
      contentVersion: contentVersion + 5,
      patchFormat: PATCH_FORMAT,
      ...NO_RECORDS,
    });
  });

  it('carries the media rows changed since the device version, a replaced one retired, and the media base', async () => {
    const { client, media } = await contentBackend();
    const before = await snapshotOf(client);
    expect(before).toMatchObject({ mediaBase: TEST_MEDIA_BASE, recordings: [], illustrations: [] });

    const recording = {
      wordId: WORD_ID,
      narratorVoice: 'oksana',
      recordingKind: 'plain' as const,
      hash: hashOf('a'),
      size: 7000,
      durationMs: 900,
    };
    await media.saveRecording('uk', recording);
    await media.saveIllustration(
      'uk',
      { wordId: WORD_ID, hash: hashOf('b'), size: 40_000 },
      new Date(),
      EDITOR,
    );
    const added = patchIn(await patchOf(client, before.contentVersion));
    expect(added).toEqual({
      editionId: 'uk',
      since: before.contentVersion,
      contentVersion: before.contentVersion + 2,
      patchFormat: PATCH_FORMAT,
      ...NO_RECORDS,
      recordings: [{ ...recording, retired: false }],
      illustrations: [{ wordId: WORD_ID, hash: hashOf('b'), size: 40_000, retired: false }],
    });

    const replacement = { ...recording, hash: hashOf('c'), size: 7100, durationMs: 950 };
    await media.saveRecording('uk', replacement);
    const replaced = patchIn(await patchOf(client, added.contentVersion));
    expect(replaced).toEqual({
      editionId: 'uk',
      since: added.contentVersion,
      contentVersion: added.contentVersion + 1,
      patchFormat: PATCH_FORMAT,
      ...NO_RECORDS,
      recordings: [
        { ...recording, retired: true },
        { ...replacement, retired: false },
      ],
    });

    await expect(snapshotOf(client)).resolves.toMatchObject({
      contentVersion: replaced.contentVersion,
      recordings: [
        { ...recording, retired: true },
        { ...replacement, retired: false },
      ],
      illustrations: [{ wordId: WORD_ID, hash: hashOf('b'), size: 40_000, retired: false }],
    });
  });

  it('writes nothing for a media file the Word already has live', async () => {
    const { client, media } = await contentBackend();
    const illustration = { wordId: WORD_ID, hash: hashOf('b'), size: 40_000 };
    await media.saveIllustration('uk', illustration, new Date(), EDITOR);
    const { contentVersion } = await snapshotOf(client);

    await media.saveIllustration('uk', illustration, new Date(), EDITOR);
    expect(patchIn(await patchOf(client, contentVersion))).toMatchObject({
      contentVersion,
      illustrations: [],
    });
  });

  it('refuses an app that reads only a lower Patch format than the one it writes', async () => {
    const { client } = await contentBackend();
    // The format before marks and Tip exceptions: an app of it keeps its content.
    expect(PATCH_FORMAT).toBe(3);
    await expect(
      client.content.patch({ params: { editionId: 'uk' }, query: { since: 0, patchFormat: 2 } }),
    ).resolves.toMatchObject({
      status: 200,
      body: { status: 'unsupported-format', patchFormat: 3 },
    });
  });

  it('serves the Patch format it writes to an app that reads that format or a higher one', async () => {
    const { client } = await contentBackend();
    // `patchFormat` is the highest format the app reads, so an app released
    // ahead of the backend still gets its content, in the backend's format.
    for (const patchFormat of [PATCH_FORMAT, PATCH_FORMAT + 1]) {
      const answer = await client.content.patch({
        params: { editionId: 'uk' },
        query: { since: 0, patchFormat },
      });
      expect(answer).toMatchObject({
        status: 200,
        body: { status: 'patch', patch: { patchFormat: PATCH_FORMAT, since: 0 } },
      });
    }
  });

  it('answers NOT_FOUND while content updates are off, the content is not imported or the Edition is unknown', async () => {
    const off = await contentBackend();
    await off.kill('uk', 'contentUpdates');
    await expect(patchOf(off.client, 0)).rejects.toMatchObject({ code: 'NOT_FOUND' });

    const notImported = await contentBackend({ imported: false });
    await expect(patchOf(notImported.client, 0)).rejects.toMatchObject({ code: 'NOT_FOUND' });

    await expect(
      off.client.content.patch({
        params: { editionId: 'xx' },
        query: { since: 0, patchFormat: PATCH_FORMAT },
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
