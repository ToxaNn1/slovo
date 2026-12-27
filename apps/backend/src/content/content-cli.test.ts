import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PATCH_FORMAT } from '@slovo/contracts/api';
import { EDITIONS_DIR } from '@slovo/language-pack/edition';
import { ukrainianFolder, ukrainianSnapshot } from '@slovo/language-pack/test-support';
import { createAdminAccess, systemClock } from '@slovo/server-core';
import { afterAll, describe, expect, it, onTestFinished } from 'vitest';

import { runAdminCommand } from '../admin/admin-command';
import { createAdminStore, hashToken } from '../admin/admin-store';
import { createDatabase } from '../database/database';
import { systemRandom } from '../random';
import { startServer } from '../server';
import {
  adminCommandDeps,
  createTestDatabase,
  silentLogger,
  testApp,
  testDatabaseUrl,
  publishedAtOnce,
  signedInAdmin,
} from '../test-support';
import { publishSeen } from './seen-drafts.test-support';

/** A scratch folder of the file's own: a copy of the UA Edition folder and the CLI's input files. */
const scratch = (() => {
  const dir = mkdtempSync(join(tmpdir(), 'slovo-content-cli-'));
  cpSync(ukrainianFolder.dir, join(dir, 'editions', 'uk'), { recursive: true });
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  return dir;
})();
const editionsDir = join(scratch, 'editions');

/** One hash over every file of the copied Edition folder, its path and its bytes. */
function folderHash(): string {
  const hash = createHash('sha256');
  const files = readdirSync(join(editionsDir, 'uk'), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
  for (const file of files) hash.update(file).update(readFileSync(file));
  return hash.digest('hex');
}

/** The backend over HTTP on a database of the test's own, the UA Edition imported, an Агент token and a signed-in Власник. */
async function servedBackend() {
  const own = await createTestDatabase(testDatabaseUrl());
  onTestFinished(() => own.drop());
  const database = createDatabase(own.url, silentLogger);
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
  const imported = await backend.importSnapshot('uk', join(editionsDir, 'uk'), ukrainianSnapshot());
  if (!imported.ok) throw new Error('the UA Edition did not import');
  const server = await startServer({ app: backend.app, database, port: 0 });
  onTestFinished(() => server.stop());
  const url = `http://localhost:${String(server.port)}/v1`;
  const owner = (await signedInAdmin(backend, 'owner')).client;
  return {
    ...backend,
    database,
    admin,
    commandDeps,
    token,
    url,
    owner,
    agent: backend.clientOf(token),
  };
}

/** The batch a held write's line names: `<id> v<n> held batch <batch>: …`. */
const heldBatchOf = (stdout: string) => /held batch (\S+):/.exec(stdout)?.[1] ?? '';

/** The owner publishes every Draft of the held batch (ADR 0220). */
async function publishAll(backend: Backend, batchId: string) {
  const { records } = await backend.owner.admin.contentQueue.batchRecords({ batchId });
  return publishSeen(backend.owner, {
    batchId,
    records: records.map(({ kind, id }) => ({ kind, id })),
    reason: 'Опубліковано',
  });
}

/** The Content CLI's folder, beside the editions folder at the repo root. */
const contentTool = join(EDITIONS_DIR, '..', 'tools', 'content');

/**
 * Runs the Content CLI from the repo root against the API at `url`, as
 * `pnpm content` does, through the script's own `tsx` without the two pnpm
 * processes around it: a test here runs it up to six times.
 */
function content(
  { url, token }: { url: string; token: string | undefined },
  ...args: readonly string[]
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  const { SLOVO_AGENT_TOKEN: _token, ...inherited } = process.env;
  const env = {
    ...inherited,
    SLOVO_API_URL: url,
    SLOVO_EDITIONS_DIR: editionsDir,
    ...(token === undefined ? {} : { SLOVO_AGENT_TOKEN: token }),
  };
  const child = spawn(
    join(contentTool, 'node_modules', '.bin', 'tsx'),
    ['--disable-warning=ExperimentalWarning', join(contentTool, 'src', 'cli.ts'), ...args],
    { cwd: join(EDITIONS_DIR, '..'), env },
  );
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) => {
      resolve({ code, stdout, stderr });
    });
  });
}

/** Writes a CLI input file into the scratch folder and answers its path. */
function input(name: string, value: unknown): string {
  const path = join(scratch, name);
  writeFileSync(path, JSON.stringify(value, null, 2));
  return path;
}

const WORD_ID = 'w_009orq';

type Backend = Awaited<ReturnType<typeof servedBackend>>;

const snapshotOf = (backend: Backend) => backend.client.content.snapshot({ editionId: 'uk' });

/** A live Word of the snapshot without its id, for a draft. */
async function draftOf(backend: Backend, changes: Record<string, unknown>) {
  const word = (await snapshotOf(backend)).words.find(({ id }) => id === WORD_ID);
  if (word === undefined) throw new Error(`no Word ${WORD_ID}`);
  const { id: _id, ...fields } = word;
  return { ...fields, ...changes };
}

describe('pnpm content against the content write API', () => {
  it('adds the drafts as Drafts of one held batch with its description, which the owner then publishes (ADR 0220)', async () => {
    const backend = await servedBackend();
    const before = await snapshotOf(backend);
    const hash = folderHash();
    // «обру́чик» and «обру́чок».
    const drafts = input('drafts.json', [
      await draftOf(backend, { lemma: 'обручик', stress: [3] }),
      await draftOf(backend, { lemma: 'обручок', stress: [3] }),
    ]);

    const { code, stdout, stderr } = await content(
      backend,
      'add',
      'word',
      drafts,
      '--edition',
      'uk',
      '--description',
      'Слова про бондарство',
    );

    expect(stderr).not.toMatch(/REFUSED|UNAUTHORIZED/);
    expect(code).toBe(0);
    const lines = stdout.trim().split('\n');
    const held = /^w_[a-z0-9]{6} v1 held batch \S+: waits for the owner in the Content queue$/;
    expect(lines).toEqual([expect.stringMatching(held), expect.stringMatching(held)]);
    const batchId = heldBatchOf(stdout);
    expect(new Set(lines.map(heldBatchOf))).toEqual(new Set([batchId]));
    // Nothing reaches the app before the owner publishes.
    expect(await snapshotOf(backend)).toEqual(before);
    const { batches } = await backend.owner.admin.contentQueue.batches({ editionId: 'uk' });
    expect(batches).toEqual([
      expect.objectContaining({
        id: batchId,
        description: 'Слова про бондарство',
        added: 2,
        changed: 0,
      }),
    ]);

    await publishAll(backend, batchId);

    const ids = lines.map((line) => line.split(' ')[0]);
    const after = await snapshotOf(backend);
    expect(after.contentVersion).toBe(before.contentVersion + 1);
    expect(after.words.filter(({ id }) => ids.includes(id)).map(({ lemma }) => lemma)).toEqual(
      expect.arrayContaining(['обручик', 'обручок']),
    );
    const actions = (await backend.admin.actions('uk')).filter(({ what }) =>
      what.startsWith('content.word.'),
    );
    expect(actions.map(({ batchId: of }) => of)).toEqual([batchId, batchId]);
    expect(folderHash()).toBe(hash);
  });

  it("carries a Word's Short Definition through `add`, `edit` and `check`, into the snapshot and the Patch", async () => {
    const backend = await servedBackend();
    const before = await snapshotOf(backend);
    // 96 characters: over the 80 a Short Definition is written for.
    const long =
      'Невелике кільце з металу чи дерева, яке надягають на діжку або колесо, щоб воно не розпалося.';
    const short = 'Кільце, що стягує діжку.';
    const drafts = input('short.json', [
      await draftOf(backend, { lemma: 'обручик', primaryDefinition: long, shortDefinition: short }),
    ]);
    const tooLong = input('short-too-long.json', [
      await draftOf(backend, {
        lemma: 'обручок',
        primaryDefinition: long,
        shortDefinition: long.slice(0, 81),
      }),
    ]);

    const checked = await content(backend, 'check', 'word', tooLong, '--edition', 'uk');
    expect(checked.code).toBe(1);
    expect(checked.stderr).toContain('a Short Definition holds 80 or fewer');
    expect((await content(backend, 'add', 'word', tooLong, '--edition', 'uk')).code).toBe(1);
    expect(await snapshotOf(backend)).toEqual(before);

    const added = await content(backend, 'add', 'word', drafts, '--edition', 'uk');
    expect(added.stderr).not.toMatch(/REFUSED|UNAUTHORIZED/);
    expect(added.code).toBe(0);
    await publishAll(backend, heldBatchOf(added.stdout));
    const [addedId] = added.stdout.trim().split(' ');
    const edit = input('short-edit.json', {
      ...(await draftOf(backend, {})),
      primaryDefinition: long,
      shortDefinition: short,
    });
    const edited = await content(backend, 'edit', 'word', WORD_ID, edit, '--edition', 'uk');
    expect(edited.code).toBe(0);
    await publishAll(backend, heldBatchOf(edited.stdout));

    const shortOf = (words: readonly { id: string; shortDefinition?: string | undefined }[]) =>
      words
        .filter(({ id }) => id === addedId || id === WORD_ID)
        .map(({ shortDefinition }) => shortDefinition);
    expect(shortOf((await snapshotOf(backend)).words)).toEqual([short, short]);
    const patch = await backend.client.content.patch({
      params: { editionId: 'uk' },
      query: { since: before.contentVersion, patchFormat: PATCH_FORMAT },
    });
    if (patch.status !== 200 || patch.body.status !== 'patch') throw new Error('no Patch');
    expect(shortOf(patch.body.patch.words)).toEqual([short, short]);

    // An edit file without the field takes it off the Word.
    const { shortDefinition: _short, ...withoutShort } = await draftOf(backend, {});
    const off = input('short-off.json', withoutShort);
    const offEdited = await content(backend, 'edit', 'word', WORD_ID, off, '--edition', 'uk');
    expect(offEdited.code).toBe(0);
    await publishAll(backend, heldBatchOf(offEdited.stdout));
    const after = (await snapshotOf(backend)).words.find(({ id }) => id === WORD_ID);
    expect(after).toMatchObject({ primaryDefinition: long });
    expect(after).not.toHaveProperty('shortDefinition');
  });

  it('prints the refusal with the current version when an edit saw a stale one', async () => {
    const backend = await servedBackend();
    const { batchId } = await publishedAtOnce(
      backend.database,
      backend.agent.admin.content.openBatch({ editionId: 'uk' }),
    );
    const fields = await draftOf(backend, {});
    await backend.agent.admin.content.edit({
      editionId: 'uk',
      kind: 'word',
      id: WORD_ID,
      batchId,
      recordVersion: 1,
      fields: { ...fields, primaryDefinition: 'Кільце з металу чи дерева.' },
    });
    const before = await snapshotOf(backend);
    const hash = folderHash();
    const edit = input('edit.json', { recordVersion: 1, ...fields });

    const { code, stdout, stderr } = await content(
      backend,
      'edit',
      'word',
      WORD_ID,
      edit,
      '--edition',
      'uk',
    );

    expect(code).toBe(1);
    expect(stdout).toBe('');
    expect(stderr).toContain(`${WORD_ID}: STALE, the current record version is 2`);
    expect(await snapshotOf(backend)).toEqual(before);
    expect(folderHash()).toBe(hash);
  });

  it('edits from the current record version when the edit file names none', async () => {
    const backend = await servedBackend();
    const edit = input('edit-current.json', {
      ...(await draftOf(backend, {})),
      primaryDefinition: 'Кільце з металу чи дерева.',
    });

    const { code, stdout } = await content(
      backend,
      'edit',
      'word',
      WORD_ID,
      edit,
      '--edition',
      'uk',
    );

    expect(code).toBe(0);
    expect(stdout).toMatch(new RegExp(`^${WORD_ID} v2 held batch \\S+: waits for the owner`));
  });

  it('flags a record with its explanation, which the Action log keeps', async () => {
    const backend = await servedBackend();
    const before = await snapshotOf(backend);

    const { code, stdout } = await content(
      backend,
      'flag',
      'word',
      WORD_ID,
      '--reason',
      'сумнівне джерело',
      '--edition',
      'uk',
    );

    expect(code).toBe(0);
    expect(stdout).toMatch(new RegExp(`^${WORD_ID} flagged batch \\S+\\n$`));
    expect(await backend.admin.actions('uk')).toContainEqual(
      expect.objectContaining({
        who: { kind: 'agent', name: 'claude-content' },
        what: 'content.word.flag',
        reason: 'сумнівне джерело',
      }),
    );
    expect(await snapshotOf(backend)).toEqual(before);
  });

  it('prints UNAUTHORIZED and exits non-zero without a token or with a revoked one', async () => {
    const backend = await servedBackend();
    const before = await snapshotOf(backend);
    const hash = folderHash();
    const drafts = input('unauthorized.json', [
      await draftOf(backend, { lemma: 'обручик', stress: [3] }),
    ]);

    const missing = await content(
      { url: backend.url, token: undefined },
      'add',
      'word',
      drafts,
      '--edition',
      'uk',
    );
    await runAdminCommand(['agent', 'revoke', 'claude-content'], backend.commandDeps, {
      out: () => undefined,
      err: () => undefined,
    });
    const revoked = await content(backend, 'add', 'word', drafts, '--edition', 'uk');

    for (const run of [missing, revoked]) {
      expect(run.code).not.toBe(0);
      expect(run.stdout).toBe('');
      expect(run.stderr).toContain('UNAUTHORIZED');
    }
    expect(await snapshotOf(backend)).toEqual(before);
    expect(folderHash()).toBe(hash);
  });

  it('prints the live ids `have` reads from the snapshot and the counts of the content report', async () => {
    const backend = await servedBackend();
    const snapshot = await snapshotOf(backend);
    const { report, missed } = await backend.agent.admin.content.report({ editionId: 'uk' });

    const have = await content(backend, 'have', '--kind', 'word', '--edition', 'uk');
    const counts = await content(backend, 'counts', '--edition', 'uk');

    expect(have.code).toBe(0);
    expect(
      have.stdout
        .trim()
        .split('\n')
        .map((line) => line.split('\t')[0]),
    ).toEqual(snapshot.words.filter((word) => !word.retired).map(({ id }) => id));
    expect(counts.code).toBe(0);
    expect(counts.stdout).toContain(`Words: ${String(report.words)}`);
    expect(counts.stdout).toContain(`Corrections: ${String(report.corrections)}`);
    expect(counts.stdout).toContain(`Idioms: ${String(report.idioms)}`);
    for (const { message } of missed) expect(counts.stdout).toContain(message);
  });

  it('checks the drafts against the content rules locally and sends nothing', async () => {
    const backend = await servedBackend();
    const before = await snapshotOf(backend);
    const drafts = input('bad.json', [await draftOf(backend, { lemma: 'обручик', stress: [99] })]);

    const { code, stderr } = await content(backend, 'check', 'word', drafts, '--edition', 'uk');

    expect(code).toBe(1);
    expect(stderr).toMatch(/\S/);
    expect(await snapshotOf(backend)).toEqual(before);
    expect(await backend.admin.actions('uk')).toEqual([]);
  });

  it('refuses in `check` exactly the drafts the write API refuses, by the same rules', async () => {
    const backend = await servedBackend();
    const collection = (await snapshotOf(backend)).curatedCollections[0];
    if (collection === undefined) throw new Error('no Curated Collection');
    const { id: _id, publishedOn: _publishedOn, ...collectionFields } = collection;
    // Two drafts of one Word in one file: the second repeats the first's Lemma and definition.
    const words = input('twice.json', [
      await draftOf(backend, { lemma: 'обручик', stress: [3] }),
      await draftOf(backend, { lemma: 'обручик', stress: [3] }),
      await draftOf(backend, { lemma: 'обручок', stress: [99] }),
    ]);
    // A collection with no publish date appears on the Edition's day.
    const collections = input('collections.json', [{ ...collectionFields, name: 'Нова добірка' }]);
    /** Each `<item>: REFUSED <rule>` the run printed, in order. */
    const refusedOf = (stderr: string) =>
      [...stderr.matchAll(/^(\S+): REFUSED ([a-z-]+)/gm)].map(
        ([, at, rule]) => `${String(at)} ${String(rule)}`,
      );

    const runs = [];
    for (const [kind, path] of [
      ['word', words],
      ['curatedCollection', collections],
    ] as const) {
      const checked = await content(backend, 'check', kind, path, '--edition', 'uk');
      const added = await content(backend, 'add', kind, path, '--edition', 'uk');
      runs.push({
        checked: refusedOf(checked.stderr),
        added: refusedOf(added.stderr),
        codes: [checked.code, added.code],
      });
    }

    expect(runs).toEqual([
      {
        checked: [`${words}[1] unique-lemma`, `${words}[2] stress`],
        added: [`${words}[1] unique-lemma`, `${words}[2] stress`],
        codes: [1, 1],
      },
      { checked: [], added: [], codes: [0, 0] },
    ]);
  });
});
