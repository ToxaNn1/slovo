import { gunzipSync } from 'node:zlib';

import { PATCH_FORMAT } from '@slovo/contracts/api';
import { sql } from 'drizzle-orm';
import { describe, expect, it, onTestFinished } from 'vitest';

import { createDatabase, type Database } from '../database/database';
import {
  countingProxy,
  importedDatabases,
  keptMessages,
  newIp,
  silentLogger,
  testApp,
} from '../test-support';

const importedDatabase = importedDatabases();

const patchPath = (since: number, patchFormat = PATCH_FORMAT) =>
  `/v1/editions/uk/content/patch?since=${String(since)}&patchFormat=${String(patchFormat)}`;

/** The Recordings `addRecordings` writes: enough to make every Patch before them a large one. */
const RECORDINGS = 3000;

/** Writes many Recordings at the next content version, as a run of the Recordings job does. */
async function addRecordings({ db }: Database) {
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`update content_versions set content_version = content_version + 1 where edition_id = 'uk'`,
    );
    await tx.execute(sql`
      insert into media_recordings
        (edition_id, word_id, narrator_voice, recording_kind, hash, size, duration_ms, created_at, content_version)
      select 'uk', 'w_009orq', 'voice' || n, 'plain', repeat('a', 64), 7000, 900, now(),
        (select content_version from content_versions where edition_id = 'uk')
      from generate_series(1, ${RECORDINGS}) as n`);
  });
}

/** The backend on an imported database of the test's own, read through a proxy that counts what the database sends. */
async function patchBackend() {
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
  const { contentVersion } = await backend.client.content.snapshot({ editionId: 'uk' });
  const get = async (path: string, headers: Record<string, string> = {}, ip = newIp()) => {
    const response = await backend.request(path, { headers }, ip);
    const body = Buffer.from(await response.arrayBuffer());
    const isGzip = response.headers.get('content-encoding') === 'gzip';
    return { response, body, text: (isGzip ? gunzipSync(body) : body).toString('utf8') };
  };
  /** How many times the backend built the bytes of a large Patch. */
  const builds = () => messages.filter((message) => message === 'large Patch built').length;
  return { database, read: proxy.read, contentVersion, get, builds };
}

/** Leaves every window running with one request to go under the limit. */
const leaveOne = ({ db }: Database, limit: number) =>
  db.execute(sql`update rate_limits set count = ${limit - 1}`);

describe('the Patch reads', () => {
  it('give every Patch format from the current one up the same answer, from one read of the tables', async () => {
    const { database, read, get } = await patchBackend();
    await addRecordings(database);
    let first = '';
    const built = await read(async () => {
      first = (await get(patchPath(0))).text;
    });
    const texts: string[] = [];
    const kept = await read(async () => {
      for (const above of [1, 2, 1_000_000]) {
        texts.push((await get(patchPath(0, PATCH_FORMAT + above))).text);
      }
    });

    expect(texts).toEqual([first, first, first]);
    expect(built).toBeGreaterThan(100_000);
    expect(kept).toBeLessThan(10_000);
  });

  it('keep the Patch of a device far behind until the content version moves', async () => {
    const { database, read, contentVersion, get } = await patchBackend();
    await addRecordings(database);
    const first = await get(patchPath(contentVersion));
    let again = first;
    const kept = await read(async () => {
      again = await get(patchPath(contentVersion));
    });

    expect(kept).toBeLessThan(5_000);
    expect(again.text).toBe(first.text);
    expect(again.response.headers.get('etag')).toBe(first.response.headers.get('etag'));

    await database.db.execute(sql`delete from media_recordings where narrator_voice <> 'voice1'`);
    await database.db.execute(
      sql`update content_versions set content_version = content_version + 1 where edition_id = 'uk'`,
    );
    const next = JSON.parse((await get(patchPath(contentVersion))).text) as {
      patch: { contentVersion: number; recordings: unknown[] };
    };
    expect(next.patch.contentVersion).toBe(contentVersion + 2);
    expect(next.patch.recordings).toHaveLength(1);
  });

  it('that come together for one content version read the tables once', async () => {
    const { database, read, contentVersion, get } = await patchBackend();
    await addRecordings(database);
    const answers: string[] = [];
    const together = await read(async () => {
      const all = await Promise.all([1, 2, 3, 4].map(() => get(patchPath(contentVersion))));
      answers.push(...all.map(({ text }) => text));
    });
    // A version nobody asked for yet, so this one reads the tables by itself.
    await database.db.execute(
      sql`update content_versions set content_version = content_version + 1 where edition_id = 'uk'`,
    );
    const one = await read(() => get(patchPath(contentVersion)));

    expect(new Set(answers).size).toBe(1);
    expect(together).toBeLessThan(one * 1.5);
  });

  it('serve a large Patch from the bytes built once, whatever Patch format the app reads', async () => {
    const { database, contentVersion, get, builds } = await patchBackend();
    await addRecordings(database);
    for (const since of [0, contentVersion]) {
      const plain = await get(patchPath(since));
      const gzip = await get(patchPath(since), { 'accept-encoding': 'gzip, br' });
      const above = await get(patchPath(since, PATCH_FORMAT + 7), { 'accept-encoding': 'gzip' });

      expect(plain.response.headers.get('content-encoding')).toBeNull();
      expect(Number(plain.response.headers.get('content-length'))).toBe(plain.body.length);
      expect(JSON.parse(plain.text)).toMatchObject({
        status: 'patch',
        patch: { since, contentVersion: contentVersion + 1, patchFormat: PATCH_FORMAT },
      });
      for (const { response, body, text } of [gzip, above]) {
        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toBe('application/json');
        expect(response.headers.get('content-encoding')).toBe('gzip');
        expect(response.headers.get('vary')).toMatch(/accept-encoding/i);
        expect(response.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=60');
        expect(response.headers.get('etag')).toBe(plain.response.headers.get('etag'));
        expect(Number(response.headers.get('content-length'))).toBe(body.length);
        expect(body.length).toBeLessThan(plain.body.length / 2);
        expect(text).toBe(plain.text);
      }
    }

    expect(builds()).toBe(2);
  });

  it('keep the large Patches of several versions, and build one once for the requests that come together', async () => {
    const { database, read, contentVersion, get, builds } = await patchBackend();
    await addRecordings(database);
    // The Recordings change once more, so both versions before are far behind.
    await database.db.execute(
      sql`update content_versions set content_version = content_version + 1 where edition_id = 'uk'`,
    );
    await database.db.execute(
      sql`update media_recordings set content_version = content_version + 1`,
    );
    const versions = [0, contentVersion, contentVersion + 1];
    await Promise.all([...versions, ...versions].map((since) => get(patchPath(since))));
    expect(builds()).toBe(3);

    const kept = await read(async () => {
      for (const since of versions) await get(patchPath(since));
    });

    expect(builds()).toBe(3);
    expect(kept).toBeLessThan(10_000);
  });

  it('answer 304 from the content version, reading no content table', async () => {
    const { read, get } = await patchBackend();
    const etag = (await get(patchPath(0))).response.headers.get('etag') ?? '';

    const bytes = await read(async () => {
      const { response, text } = await get(patchPath(1), { 'if-none-match': etag });
      expect(response.status).toBe(304);
      expect(response.headers.get('etag')).toBe(etag);
      expect(text).toBe('');
    });

    expect(bytes).toBeLessThan(5_000);
  });

  it('are at most 3000 an hour from one IP address, then 429 with Retry-After that no cache keeps', async () => {
    const { database, contentVersion, get } = await patchBackend();
    const path = patchPath(contentVersion);
    const ip = '2001:db8:62:1::1';
    expect((await get(path, {}, ip)).response.status).toBe(200);
    await leaveOne(database, 3000);
    expect((await get(path, {}, ip)).response.status).toBe(200);

    // Another address of the same /64.
    const { response, text } = await get(path, {}, '2001:db8:62:1::2');
    expect(response.status).toBe(429);
    expect(JSON.parse(text)).toMatchObject({ code: 'TOO_MANY_REQUESTS', defined: true });
    expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(response.headers.get('cache-control')).toBe('no-store');

    expect((await get(path)).response.status).toBe(200);
  });

  it('are at most 120 large ones an hour from one IP address, which still gets the small ones', async () => {
    const { database, contentVersion, get } = await patchBackend();
    await addRecordings(database);
    const ip = newIp();
    const far = await get(patchPath(contentVersion), {}, ip);
    expect(far.response.status).toBe(200);
    await leaveOne(database, 120);
    expect((await get(patchPath(contentVersion), {}, ip)).response.status).toBe(200);

    const { response } = await get(patchPath(contentVersion), {}, ip);
    expect(response.status).toBe(429);
    expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(response.headers.get('cache-control')).toBe('no-store');

    expect((await get(patchPath(contentVersion + 1), {}, ip)).response.status).toBe(200);
    const etag = far.response.headers.get('etag') ?? '';
    const unchanged = await get(patchPath(contentVersion), { 'if-none-match': etag }, ip);
    expect(unchanged.response.status).toBe(304);
  });
});
