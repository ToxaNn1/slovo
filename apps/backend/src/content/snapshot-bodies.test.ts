import { brotliDecompressSync, gunzipSync } from 'node:zlib';

import { createAdminAccess, systemClock } from '@slovo/server-core';
import { describe, expect, it, onTestFinished } from 'vitest';

import { runAdminCommand } from '../admin/admin-command';
import { createAdminStore, hashToken } from '../admin/admin-store';
import { createDatabase } from '../database/database';
import { systemRandom } from '../random';
import {
  adminCommandDeps,
  countingProxy,
  importedDatabases,
  keptMessages,
  newIp,
  publishedAtOnce,
  silentLogger,
  testApp,
} from '../test-support';

const importedDatabase = importedDatabases();

const SNAPSHOT = '/v1/editions/uk/content/snapshot';
const WORD_ID = 'w_009orq';

/**
 * The backend on an imported database of the test's own, read through a
 * proxy that counts what the database sends, with an Агент's client whose
 * Batch publishes at once.
 */
async function snapshotBackend() {
  const own = await importedDatabase();
  onTestFinished(() => own.drop());
  const proxy = await countingProxy(own.url);
  onTestFinished(() => {
    proxy.close();
  });
  const database = createDatabase(proxy.url, silentLogger);
  onTestFinished(() => database.close());
  const { messages, logger } = keptMessages();
  const backend = testApp({ database, logger });
  const admin = createAdminAccess({
    store: createAdminStore(database),
    clock: systemClock,
    random: systemRandom,
    hash: hashToken,
  });
  const out: string[] = [];
  const io = { out: (line: string) => out.push(line), err: () => undefined };
  const commandDeps = adminCommandDeps(admin, database);
  await runAdminCommand(['owner', 'add', 'owner@example.com'], commandDeps, io);
  await runAdminCommand(['agent', 'add', 'claude-content'], commandDeps, io);
  const token = out.find((line) => line.startsWith('slovo_agent_'));
  if (token === undefined) throw new Error('no Агент token');
  const agent = backend.clientOf(token);
  const { batchId } = await publishedAtOnce(
    database,
    agent.admin.content.openBatch({ editionId: 'uk' }),
  );
  /** Retires the Word, a write that publishes at once. */
  const retireWord = () =>
    agent.admin.content.retire({
      editionId: 'uk',
      kind: 'word',
      id: WORD_ID,
      batchId,
      recordVersion: 1,
    });
  /** How many times the backend built the bytes of a snapshot. */
  const builds = () => messages.filter((message) => message === 'content snapshot built').length;
  return { ...backend, read: proxy.read, retireWord, builds };
}

const get = (
  backend: { request: (path: string, init?: RequestInit) => Promise<Response> },
  headers: Record<string, string> = {},
) => backend.request(SNAPSHOT, { headers });

const bytesOf = async (response: Response) => Buffer.from(await response.arrayBuffer());

describe('the content snapshot over HTTP', () => {
  it('answers the JSON the contract client reads, compressed as the reader accepts', async () => {
    const backend = await snapshotBackend();
    const expected = await backend.client.content.snapshot({ editionId: 'uk' });

    const plain = await get(backend);
    const gzip = await get(backend, { 'accept-encoding': 'gzip, deflate' });
    const brotli = await get(backend, { 'accept-encoding': 'gzip, deflate, br' });

    expect(plain.status).toBe(200);
    expect(plain.headers.get('content-type')).toMatch(/^application\/json/);
    expect(plain.headers.get('content-encoding')).toBeNull();
    expect(JSON.parse((await bytesOf(plain)).toString('utf8'))).toEqual(expected);
    expect(gzip.headers.get('content-encoding')).toBe('gzip');
    expect(JSON.parse(gunzipSync(await bytesOf(gzip)).toString('utf8'))).toEqual(expected);
    expect(brotli.headers.get('content-encoding')).toBe('br');
    expect(brotli.headers.get('vary')).toMatch(/accept-encoding/i);
    const brotliBytes = await bytesOf(brotli);
    expect(Number(brotli.headers.get('content-length'))).toBe(brotliBytes.length);
    expect(JSON.parse(brotliDecompressSync(brotliBytes).toString('utf8'))).toEqual(expected);
  });

  it('answers 304 with no body to an If-None-Match that names its ETag', async () => {
    const backend = await snapshotBackend();
    const first = await get(backend, { 'accept-encoding': 'br' });
    const etag = first.headers.get('etag');
    if (etag === null) throw new Error('no ETag');

    const again = await get(backend, { 'accept-encoding': 'br', 'if-none-match': etag });

    expect(again.status).toBe(304);
    expect(again.headers.get('etag')).toBe(etag);
    expect(await again.text()).toBe('');
  });

  // Review 18.12: a version is built once; a request reads the content version alone.
  it('serves an unchanged content version from the body it built, reading no content table', async () => {
    const backend = await snapshotBackend();
    const built = await backend.read(() => get(backend, { 'accept-encoding': 'gzip' }));

    const kept = await backend.read(async () => {
      for (const encoding of ['gzip', 'br', 'identity']) {
        await bytesOf(await get(backend, { 'accept-encoding': encoding }));
      }
    });

    expect(built).toBeGreaterThan(100_000);
    // Three requests read three content versions: a few hundred bytes each.
    expect(kept).toBeLessThan(5_000);
  });

  it('answers the next content version at once after a write, never the body it kept', async () => {
    const backend = await snapshotBackend();
    const before = await get(backend, { 'accept-encoding': 'gzip' });
    const etag = before.headers.get('etag');
    if (etag === null) throw new Error('no ETag');
    const kept = JSON.parse(gunzipSync(await bytesOf(before)).toString('utf8')) as {
      contentVersion: number;
    };

    await backend.retireWord();
    const after = await get(backend, { 'accept-encoding': 'gzip', 'if-none-match': etag });

    expect(after.status).toBe(200);
    expect(after.headers.get('etag')).not.toBe(etag);
    const next = JSON.parse(gunzipSync(await bytesOf(after)).toString('utf8')) as {
      contentVersion: number;
      words: { id: string; retired: boolean }[];
    };
    expect(next.contentVersion).toBe(kept.contentVersion + 1);
    expect(next.words.find(({ id }) => id === WORD_ID)).toMatchObject({ retired: true });
  });

  // Bug hunt 25.12, finding 8.
  it('reads no content table for a reader over its limit, even after a write', async () => {
    const backend = await snapshotBackend();
    const ip = newIp();
    for (let read = 0; read < 60; read += 1) {
      await bytesOf(await backend.request(SNAPSHOT, undefined, ip));
    }
    await backend.retireWord();

    const refused = await backend.read(async () => {
      expect((await backend.request(SNAPSHOT, undefined, ip)).status).toBe(429);
    });

    expect(refused).toBeLessThan(5_000);
  });

  it('reads the tables once for the requests that come together after a write', async () => {
    const backend = await snapshotBackend();
    const one = await backend.read(() => get(backend, { 'accept-encoding': 'gzip' }));
    await backend.retireWord();

    const together = await backend.read(async () => {
      const answers = await Promise.all([1, 2, 3].map(() => get(backend, {})));
      for (const answer of answers) expect(answer.status).toBe(200);
    });

    expect(together).toBeLessThan(one * 1.5);
  });

  it('gives every address of the snapshot the contract takes the same built bytes', async () => {
    const backend = await snapshotBackend();
    const gzip = { headers: { 'accept-encoding': 'gzip' } };
    const plain = await backend.request(SNAPSHOT, gzip);
    const bytes = await bytesOf(plain);
    const etag = plain.headers.get('etag') ?? '';

    for (const address of [
      `${SNAPSHOT}?editionId=uk`,
      `${SNAPSHOT}?editionId[]=x`,
      `${SNAPSHOT}/`,
    ]) {
      const answer = await backend.request(address, gzip);
      expect(answer.status).toBe(200);
      expect(answer.headers.get('content-encoding')).toBe('gzip');
      expect(answer.headers.get('etag')).toBe(etag);
      expect((await bytesOf(answer)).equals(bytes)).toBe(true);
      const unchanged = await backend.request(address, { headers: { 'if-none-match': etag } });
      expect(unchanged.status).toBe(304);
    }

    expect(backend.builds()).toBe(1);
  });

  it('answers a HEAD with the headers of the GET and no body', async () => {
    const backend = await snapshotBackend();
    const headers = { 'accept-encoding': 'gzip' };
    const read = await get(backend, headers);

    const head = await backend.request(SNAPSHOT, { method: 'HEAD', headers });

    expect(head.status).toBe(200);
    for (const name of ['etag', 'content-length', 'content-encoding']) {
      expect(head.headers.get(name)).toBe(read.headers.get(name));
    }
    expect((await bytesOf(head)).length).toBe(0);
  });

  it('refuses a query the contract does not name', async () => {
    const backend = await snapshotBackend();

    expect((await backend.request(`${SNAPSHOT}?fresh=1`)).status).toBe(400);
    expect(backend.builds()).toBe(0);
  });

  it('builds the bytes once for the requests that come together', async () => {
    const backend = await snapshotBackend();

    const answers = await Promise.all(
      ['gzip', 'br', 'identity', 'gzip'].map((encoding) =>
        get(backend, { 'accept-encoding': encoding }),
      ),
    );

    for (const answer of answers) expect(answer.status).toBe(200);
    expect(backend.builds()).toBe(1);
  });

  it('leaves an Edition the backend does not serve to the contract: NOT_FOUND', async () => {
    const backend = testApp();

    const response = await backend.request('/v1/editions/xx/content/snapshot', {
      headers: { 'accept-encoding': 'br' },
    });

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: 'NOT_FOUND', defined: true });
  });
});
