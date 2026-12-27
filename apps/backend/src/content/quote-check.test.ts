import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';

import { quoteOf } from '@slovo/content-rules';
import type { ApiClient } from '@slovo/contracts/api';
import { ukrainianFolder, ukrainianSnapshot } from '@slovo/language-pack/test-support';
import { createAdminAccess, systemClock } from '@slovo/server-core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { runAdminCommand } from '../admin/admin-command';
import { createAdminStore, hashToken } from '../admin/admin-store';
import { createDatabase } from '../database/database';
import { systemRandom } from '../random';
import {
  adminCommandDeps,
  createTestDatabase,
  passTime,
  silentLogger,
  testApp,
  testDatabaseUrl,
  publishedAtOnce,
} from '../test-support';
import { sourcingCache } from '../database/schema';
import {
  createQuoteCheck,
  QUOTE_CHECK_FAILURE_FRESHNESS_MS,
  QUOTE_CHECK_FRESHNESS_MS,
  QUOTE_CHECK_PAGE_MAX_CHARS,
  type SourcePages,
} from './quote-check';
import { connectTo, networkSourcePages } from './source-pages';

/** A source that holds the given pages and counts every fetch; it answers `missing` for any other page. */
function fakePages(
  pages: Record<string, string>,
  missing = 404,
): SourcePages & { readonly fetched: string[] } {
  const fetched: string[] = [];
  return {
    fetched,
    get: (url) => {
      fetched.push(url);
      const body = pages[url];
      return Promise.resolve(
        body === undefined ? { status: missing, body: '' } : { status: 200, body },
      );
    },
  };
}

/** A goroh page with one dictionary article holding the text. */
const pageWith = (text: string) =>
  `<div class="article-block"><h2><span class="uppercase">слово</span></h2>` +
  `<p>${text}</p><div class="source-info">Тлумачний словник української мови</div></div>`;

/** The backend on a database of its own, the UA Edition imported, and an Агент's client. */
async function quoteCheckBackend() {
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
  const imported = await backend.importSnapshot('uk', ukrainianFolder.dir, ukrainianSnapshot());
  if (!imported.ok) throw new Error('the UA Edition did not import');
  const agent = backend.clientOf(token);
  const { batchId } = await publishedAtOnce(
    database,
    agent.admin.content.openBatch({ editionId: 'uk' }),
  );
  const job = (pages: SourcePages) =>
    createQuoteCheck({ database, clock: systemClock, pages }).run();
  return { ...backend, admin, agent, batchId, job, database };
}

const QUOTE = 'Невеличке кільце з металу чи дерева.';

/** Creates a Word quoting QUOTE from the first source of an imported Word; its id and source. */
async function createQuoted(client: ApiClient, agent: ApiClient, batchId: string) {
  const [word] = (await client.content.snapshot({ editionId: 'uk' })).words;
  if (word === undefined) throw new Error('no Word');
  const url = word.sources[0]?.url;
  if (url === undefined) throw new Error('the Word has no source page');
  const { id: _id, ...fields } = word;
  const created = await agent.admin.content.create({
    editionId: 'uk',
    kind: 'word',
    batchId,
    fields: { ...fields, lemma: 'обручичок', stress: [3], primaryDefinition: QUOTE },
  });
  return { id: created.id, url };
}

const quoteCheckOf = async (agent: ApiClient) =>
  (await agent.admin.content.report({ editionId: 'uk' })).quoteCheck;

describe('the quote check job', () => {
  it('counts no imported record unverified and fetches no page for them', async () => {
    const { agent, job } = await quoteCheckBackend();
    const pages = fakePages({});

    expect(await quoteCheckOf(agent)).toEqual({ unverified: 0, failed: 0 });
    await job(pages);

    expect(pages.fetched).toEqual([]);
  });

  it('marks a created record unverified, then verified once its quote is on the page', async () => {
    const { client, agent, batchId, job } = await quoteCheckBackend();
    const { url } = await createQuoted(client, agent, batchId);

    expect(await quoteCheckOf(agent)).toEqual({ unverified: 1, failed: 0 });
    await job(fakePages({ [url]: pageWith(QUOTE) }));

    expect(await quoteCheckOf(agent)).toEqual({ unverified: 0, failed: 0 });
  });

  it('marks a quote the page does not hold with the finding; the record stays live and the save fetched nothing', async () => {
    const { client, agent, batchId, admin, job } = await quoteCheckBackend();
    const word = (await client.content.snapshot({ editionId: 'uk' })).words[0];
    const pages = fakePages({ [word?.sources[0]?.url ?? '']: pageWith('Зовсім інший текст.') });
    const { id, url } = await createQuoted(client, agent, batchId);

    expect(pages.fetched).toEqual([]);
    await job(pages);

    expect(await quoteCheckOf(agent)).toEqual({ unverified: 0, failed: 1 });
    const words = (await client.content.snapshot({ editionId: 'uk' })).words;
    expect(words.find((word) => word.id === id)).toMatchObject({ primaryDefinition: QUOTE });
    expect((await admin.actions('uk')).filter(({ what }) => what === 'content.word.flag')).toEqual([
      expect.objectContaining({
        who: { kind: 'command', command: 'quote-check' },
        reason: `quote not found: «${quoteOf(QUOTE)}» is not on ${url}`,
      }),
    ]);
  });

  it('reuses a cached page on the next run, and fetches it again once the cache is stale', async () => {
    const { client, agent, batchId, job } = await quoteCheckBackend();
    const { id, url } = await createQuoted(client, agent, batchId);
    const pages = fakePages({ [url]: pageWith(QUOTE) });
    await job(pages);
    const word = (await client.content.snapshot({ editionId: 'uk' })).words.find(
      (found) => found.id === id,
    );
    if (word === undefined) throw new Error('no Word');
    const edit = (recordVersion: number) =>
      agent.admin.content.edit({
        editionId: 'uk',
        kind: 'word',
        id,
        batchId,
        recordVersion,
        fields: { ...word, primaryDefinition: recordVersion === 1 ? QUOTE.slice(0, -1) : QUOTE },
      });

    await edit(1);
    expect(await quoteCheckOf(agent)).toEqual({ unverified: 1, failed: 0 });
    await job(pages);
    expect(pages.fetched).toEqual([url]);
    expect(await quoteCheckOf(agent)).toEqual({ unverified: 0, failed: 0 });

    passTime(QUOTE_CHECK_FRESHNESS_MS + 1);
    await edit(2);
    await job(pages);
    expect(pages.fetched).toEqual([url, url]);
  });

  it('asks a source that refused the page again only a day later', async () => {
    const { client, agent, batchId, job } = await quoteCheckBackend();
    const { url } = await createQuoted(client, agent, batchId);
    const pages = fakePages({}, 429);
    await job(pages);
    await job(pages);
    expect(pages.fetched).toEqual([url]);
    expect(await quoteCheckOf(agent)).toEqual({ unverified: 1, failed: 0 });

    passTime(QUOTE_CHECK_FAILURE_FRESHNESS_MS + 1);
    await job(pages);
    expect(pages.fetched).toEqual([url, url]);
  });

  it("shows a source's refusal on its record until the source answers", async () => {
    const { client, agent, batchId, job } = await quoteCheckBackend();
    const { id } = await createQuoted(client, agent, batchId);
    const open = () => agent.admin.content.record({ editionId: 'uk', kind: 'word', id });
    expect((await open()).sourceRefused).toBeUndefined();
    const before = Date.now();

    await job(fakePages({}, 403));

    const { sourceRefused } = await open();
    expect(sourceRefused?.status).toBe(403);
    expect(Date.parse(sourceRefused?.at ?? '')).toBeGreaterThanOrEqual(before);

    passTime(QUOTE_CHECK_FAILURE_FRESHNESS_MS + 1);
    await job(fakePages({}, 404));
    expect((await open()).sourceRefused).toBeUndefined();
  });

  it('keeps no more of a page than the check reads', async () => {
    const { client, agent, batchId, job, database } = await quoteCheckBackend();
    const { url } = await createQuoted(client, agent, batchId);
    const huge = pageWith(QUOTE) + 'ї'.repeat(QUOTE_CHECK_PAGE_MAX_CHARS * 2);
    await job(fakePages({ [url]: huge }));
    const cached = await database.db.select().from(sourcingCache);
    expect(cached.map(({ pageUrl }) => pageUrl)).toEqual([url]);
    expect(cached[0]?.body.length).toBe(QUOTE_CHECK_PAGE_MAX_CHARS);
    expect(await quoteCheckOf(agent)).toEqual({ unverified: 0, failed: 0 });
  });

  it('checks a page that holds a NUL character, and caches it without one', async () => {
    const { client, agent, batchId, job, database } = await quoteCheckBackend();
    const { url } = await createQuoted(client, agent, batchId);

    expect(await job(fakePages({ [url]: `\u0000${pageWith(QUOTE)}\u0000` }))).toEqual({
      verified: 1,
      failed: 0,
      unfetched: 0,
    });

    const cached = await database.db.select().from(sourcingCache);
    expect(cached.map(({ body }) => body)).toEqual([pageWith(QUOTE)]);
  });

  it('checks a record whose page the cache cannot keep', async () => {
    const { client, agent, batchId, job, database } = await quoteCheckBackend();
    // Random, so Postgres cannot compress it under the size its key index takes.
    const url = `https://public.example/${randomBytes(6000).toString('hex')}`;
    await createSourcedAt(client, agent, batchId, url);
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    onTestFinished(() => {
      logged.mockRestore();
    });

    expect(await job(fakePages({ [url]: pageWith(QUOTE) }))).toEqual({
      verified: 1,
      failed: 0,
      unfetched: 0,
    });
    expect(await database.db.select().from(sourcingCache)).toEqual([]);
    expect(logged).toHaveBeenCalledOnce();
  });
});

/**
 * The network's source pages over a fake web: `public.example` resolves to a
 * public address and answers `answers[url]`, or a page holding QUOTE; every
 * request is recorded and nothing waits.
 */
function fakeWeb(answers: Record<string, Response> = {}) {
  const requested: string[] = [];
  const connected: string[] = [];
  let rebindings = 0;
  const addresses: Record<string, () => readonly string[]> = {
    'public.example': () => ['93.184.215.14'],
    'rebound.example': () => ['93.184.215.14', '10.1.2.3'],
    'teredo.example': () => ['2001:0:4136:e378:8000:63bf:3fff:fdd2'],
    'six-to-four.example': () => ['2002:a00:1::1'],
    // A public address when checked, the cloud metadata address on any later look.
    'rebinding.example': () => (rebindings++ === 0 ? ['93.184.215.14'] : ['169.254.169.254']),
  };
  const pages = networkSourcePages({
    fetch: (url, address) => {
      requested.push(url);
      connected.push(address);
      return Promise.resolve(answers[url] ?? new Response(pageWith(QUOTE), { status: 200 }));
    },
    resolve: (hostname) => Promise.resolve(addresses[hostname]?.() ?? []),
    clock: systemClock,
    wait: () => Promise.resolve(),
  });
  return { pages, requested, connected };
}

const redirectTo = (location: string) => new Response(null, { status: 302, headers: { location } });

/** Creates a Word quoting QUOTE from the given source page. */
async function createSourcedAt(client: ApiClient, agent: ApiClient, batchId: string, url: string) {
  const [word] = (await client.content.snapshot({ editionId: 'uk' })).words;
  const [source] = word?.sources ?? [];
  if (word === undefined || source === undefined) throw new Error('no Word with a source');
  const { id: _id, ...fields } = word;
  await agent.admin.content.create({
    editionId: 'uk',
    kind: 'word',
    batchId,
    fields: {
      ...fields,
      lemma: 'обручичок',
      stress: [3],
      primaryDefinition: QUOTE,
      sources: [{ ...source, url }],
    },
  });
}

describe('the quote check over the network', () => {
  it.each([
    'http://127.0.0.1:1/',
    'http://x.railway.internal/',
    'http://[::1]/',
    'http://169.254.169.254/latest',
    'http://100.64.0.1/',
    'http://192.168.0.1/',
    'http://rebound.example/',
    'http://teredo.example/',
    'http://six-to-four.example/',
  ])('counts the source %s unfetched and makes no request', async (url) => {
    const { client, agent, batchId, job } = await quoteCheckBackend();
    await createSourcedAt(client, agent, batchId, url);
    const { pages, requested } = fakeWeb();

    expect(await job(pages)).toEqual({ verified: 0, failed: 0, unfetched: 1 });
    expect(requested).toEqual([]);
  });

  it('verifies a quote on a public page', async () => {
    const { client, agent, batchId, job } = await quoteCheckBackend();
    await createSourcedAt(client, agent, batchId, 'https://public.example/word');
    const { pages, requested } = fakeWeb();

    expect(await job(pages)).toEqual({ verified: 1, failed: 0, unfetched: 0 });
    expect(requested).toEqual(['https://public.example/word']);
  });

  it('connects to the very address it checked, so a host cannot rebind to an inside one', async () => {
    const { client, agent, batchId, job } = await quoteCheckBackend();
    await createSourcedAt(client, agent, batchId, 'https://rebinding.example/word');
    const { pages, requested, connected } = fakeWeb();

    expect(await job(pages)).toEqual({ verified: 1, failed: 0, unfetched: 0 });
    expect(requested).toEqual(['https://rebinding.example/word']);
    expect(connected).toEqual(['93.184.215.14']);
  });

  it('follows a redirect to a public page', async () => {
    const { client, agent, batchId, job } = await quoteCheckBackend();
    await createSourcedAt(client, agent, batchId, 'https://public.example/old');
    const { pages, requested } = fakeWeb({
      'https://public.example/old': redirectTo('/new'),
    });

    expect(await job(pages)).toEqual({ verified: 1, failed: 0, unfetched: 0 });
    expect(requested).toEqual(['https://public.example/old', 'https://public.example/new']);
  });

  it('does not follow a redirect to a private address', async () => {
    const { client, agent, batchId, job } = await quoteCheckBackend();
    await createSourcedAt(client, agent, batchId, 'https://public.example/word');
    const { pages, requested } = fakeWeb({
      'https://public.example/word': redirectTo('http://10.0.0.1/admin'),
    });

    expect(await job(pages)).toEqual({ verified: 0, failed: 0, unfetched: 1 });
    expect(requested).toEqual(['https://public.example/word']);
  });

  it('stops after five redirects', async () => {
    const { client, agent, batchId, job } = await quoteCheckBackend();
    await createSourcedAt(client, agent, batchId, 'https://public.example/0');
    const answers = Object.fromEntries(
      Array.from({ length: 10 }, (_, hop) => [
        `https://public.example/${String(hop)}`,
        redirectTo(`/${String(hop + 1)}`),
      ]),
    );
    const { pages, requested } = fakeWeb(answers);

    expect(await job(pages)).toEqual({ verified: 0, failed: 0, unfetched: 1 });
    expect(requested).toHaveLength(6);
  });
});

/** Starts an HTTP server on this machine's loopback for the test, and gives its port. */
async function localServer(handler: Parameters<typeof createServer>[1]): Promise<number> {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  onTestFinished(
    () =>
      new Promise<void>((resolve) =>
        server.close(() => {
          resolve();
        }),
      ),
  );
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('no port');
  return address.port;
}

describe('a request to a checked address', () => {
  it('reaches that address under the host of the URL, never asking its DNS again', async () => {
    const seen: { host?: string | undefined; path?: string | undefined } = {};
    const port = await localServer((request, response) => {
      seen.host = request.headers.host;
      seen.path = request.url;
      response.writeHead(200, { 'content-type': 'text/html' }).end('<p>page</p>');
    });

    // `.invalid` never resolves, so only the given address can answer.
    const response = await connectTo(
      `http://rebinding.invalid:${String(port)}/word?x=1`,
      '127.0.0.1',
      {
        headers: { 'user-agent': 'SLOVO quote check' },
        signal: AbortSignal.timeout(5000),
      },
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('<p>page</p>');
    expect(seen).toEqual({ host: `rebinding.invalid:${String(port)}`, path: '/word?x=1' });
  });

  it('answers a redirect as it is, for the caller to check its target', async () => {
    const port = await localServer((_request, response) => {
      response.writeHead(302, { location: 'http://10.0.0.1/admin' }).end();
    });

    const response = await connectTo(`http://public.invalid:${String(port)}/`, '127.0.0.1', {
      headers: {},
      signal: AbortSignal.timeout(5000),
    });

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('http://10.0.0.1/admin');
  });
});
