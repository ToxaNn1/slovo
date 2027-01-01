import { randomInt } from 'node:crypto';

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
  testAppConfig,
  testDatabaseUrl,
  testEditions,
  publishedAtOnce,
} from '../test-support';

const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const PLAY_LINE = 'Завантажити SLOVO з Google Play';
const TESTFLIGHT_LINE =
  'SLOVO поки що в бета-тестуванні: застосунок можна встановити через TestFlight.';

const HTML = { accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' };

/** A Collection name no other test shares, since the tests of the file share its database. */
const newName = () => `Осінь <${String(randomInt(1_000_000_000))}>`;

/** The page's text with its tags left out, as a reader sees it, one line per element. */
const textOf = (page: string) =>
  page
    .replace(/<style>[^<]*<\/style>/, '')
    .replace(/<[^>]+>/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .map((line) => line.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"'));

describe('the web page of a Collection Link', () => {
  /**
   * A backend serving a copy of the UA Edition under the id with its
   * content imported, and a link shared on it.
   */
  async function shared(entryIds: string[], edition = 'uk', app = testAppConfig) {
    // The UA Edition is always there, so a link of another Edition can be asked for under its path.
    const folder = testEditions([...new Set(['uk', edition])]);
    const { editionDir, snapshot } = folder.content(edition);
    const backend = testApp({ editions: folder.read(), app });
    // The tests of the file share the database, so each import takes the place of the last.
    const imported = await backend.importSnapshot(edition, editionDir, snapshot, {
      override: true,
    });
    if (!imported.ok) throw new Error(`${edition} did not import`);
    const name = newName();
    const { id } = await backend.client.collectionLinks.create({ edition, name, entryIds });
    return { ...backend, id, name, edition };
  }

  it('shows a browser the Collection: its name and its Entries by kind, with Stress and the first Definition', async () => {
    const { request, id, name } = await shared([
      'r_2yrcze',
      'w_00g2ap',
      'i_25u9l7',
      'c_0ci49m',
      't_18wszq',
    ]);

    const response = await request(`/uk/c/${id}`, { headers: HTML });

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toMatch(/^text\/html; charset=utf-8/i);
    const page = await response.text();
    expect(page).toContain('<html lang="uk-UA">');
    expect(page).not.toContain('<script');
    expect(textOf(page)).toEqual([
      `Колекція «${name}» у SLOVO`,
      name,
      'Колекція така, якою була, коли нею поділилися.',
      'Слова',
      'кракелю́р',
      'Тріщинки, які з часом утворюються на витворах мистецтва, перев. в олійному живописі, а також на кераміці.',
      'Виправлення',
      'чергови́й',
      'У слові «чергови́й» наголос падає на закінчення в усіх формах: чергова́, чергове́, чергово́го. Форма «черго́вий» — помилка.',
      'Фразеологізми',
      'Київ',
      'Столиця України, на Дніпрі.',
      'Синонімічні ряди',
      'боло́то',
      'Грузьке місце, просякнуте застояною водою.',
      'Поради',
      'Два, три, чотири студенти',
      'Після числівників «два», «три», «чотири» та «обидва» іменник стоїть у називному відмінку множини: два студенти, три брати, чотири олівці, обидва береги. Форма «два студента» — вплив російської мови.',
      'Відкрити в SLOVO',
      'SLOVO поки що в бета-тестуванні: застосунок можна встановити через TestFlight.',
    ]);
    expect(page).toContain(
      `<a class="open" href="slovo://c/${id}?edition=uk">Відкрити в SLOVO</a>`,
    );
  });

  /**
   * A backend on a database of the test's own with the UA Edition imported,
   * a Власник, an Агент's client with a batch open, and a link shared on it.
   */
  async function editable(entryIds: string[]) {
    const own = await createTestDatabase(testDatabaseUrl());
    onTestFinished(() => own.drop());
    const database = createDatabase(own.url, silentLogger);
    onTestFinished(() => database.close());
    const folder = testEditions(['uk']);
    const { editionDir, snapshot } = folder.content('uk');
    const backend = testApp({ database, editions: folder.read() });
    const imported = await backend.importSnapshot('uk', editionDir, snapshot);
    if (!imported.ok) throw new Error('uk did not import');
    const admin = createAdminAccess({
      store: createAdminStore(database),
      clock: systemClock,
      random: systemRandom,
      hash: hashToken,
    });
    const commandDeps = adminCommandDeps(admin, database);
    const out: string[] = [];
    const io = { out: (line: string) => out.push(line), err: () => undefined };
    // The admin API is on once it has a Власник.
    await runAdminCommand(['owner', 'add', 'owner@example.com'], commandDeps, io);
    await runAdminCommand(['agent', 'add', 'claude-content'], commandDeps, io);
    const token = out.find((line) => line.startsWith('slovo_agent_'));
    if (token === undefined) throw new Error('no Агент token');
    const agent = backend.clientOf(token);
    const { batchId } = await publishedAtOnce(
      database,
      agent.admin.content.openBatch({ editionId: 'uk' }),
    );
    const { id } = await backend.client.collectionLinks.create({
      edition: 'uk',
      name: newName(),
      entryIds,
    });
    return { ...backend, agent, batchId, id };
  }

  describe('the store it offers', () => {
    const onPlay = { ...testAppConfig, bundleId: 'app.slovo.uk', onGooglePlay: true };

    it("offers an Android visitor the app's Google Play page once the app is on Google Play", async () => {
      const { request, id } = await shared(['w_00g2ap'], 'uk', onPlay);

      const page = await (
        await request(`/uk/c/${id}`, { headers: { ...HTML, 'user-agent': ANDROID } })
      ).text();

      expect(page).toContain(
        '<a href="https://play.google.com/store/apps/details?id=app.slovo.uk">',
      );
      expect(textOf(page)).toContain(PLAY_LINE);
      expect(textOf(page)).not.toContain(TESTFLIGHT_LINE);
    });

    it('keeps the TestFlight line for an Android visitor while the app is not on Google Play', async () => {
      const app = { ...testAppConfig, onGooglePlay: false };
      const { request, id } = await shared(['w_00g2ap'], 'uk', app);

      const page = await (
        await request(`/uk/c/${id}`, { headers: { ...HTML, 'user-agent': ANDROID } })
      ).text();

      expect(textOf(page)).toContain(TESTFLIGHT_LINE);
      expect(textOf(page)).not.toContain(PLAY_LINE);
    });

    it("tells a cache the page depends on the visitor's User-Agent", async () => {
      const { request, id } = await shared(['w_00g2ap'], 'uk', onPlay);

      const response = await request(`/uk/c/${id}`, { headers: { ...HTML, 'user-agent': IPHONE } });

      expect(response.status).toBe(200);
      expect(response.headers.get('vary')).toMatch(/\bUser-Agent\b/i);
    });

    it('keeps the TestFlight line for an iPhone visitor', async () => {
      const { request, id } = await shared(['w_00g2ap'], 'uk', onPlay);

      const page = await (
        await request(`/uk/c/${id}`, { headers: { ...HTML, 'user-agent': IPHONE } })
      ).text();

      expect(textOf(page)).toContain(TESTFLIGHT_LINE);
      expect(textOf(page)).not.toContain(PLAY_LINE);
    });
  });

  it("dresses the page in the Edition's look: its colours and its fonts, served next to the page", async () => {
    const { request, id } = await shared(['w_00g2ap']);

    const page = await (await request(`/uk/c/${id}`, { headers: HTML })).text();

    // The UA Edition's tokens.json: cream background, coal ink, red accent, Unbounded and Onest.
    expect(page).toContain('--background: #FFF4E6');
    expect(page).toContain('--ink: #140C0A');
    expect(page).toContain('--accent: #FF3B2F');
    expect(page).toContain('--background: #140C0A');
    expect(page).toContain("font-family: 'Unbounded'");
    expect(page).toContain("font-family: 'Onest'");
    expect(page).toContain('url("fonts/Unbounded-Black.ttf")');
    const font = await request('/uk/c/fonts/Unbounded-Black.ttf');
    expect(font.status).toBe(200);
    expect(font.headers.get('content-type')).toBe('font/ttf');
    expect((await font.arrayBuffer()).byteLength).toBeGreaterThan(10_000);
  });

  it('answers a font the Edition does not have, or of an Edition it does not know, as not found', async () => {
    const { request } = await shared(['w_00g2ap']);

    expect((await request('/uk/c/fonts/Missing-Black.ttf')).status).toBe(404);
    expect((await request('/uk/c/fonts/..%2Fedition.json')).status).toBe(404);
    expect((await request('/xx/c/fonts/Unbounded-Black.ttf')).status).toBe(404);
  });

  it('shows a Word as it is after an edit, with no pack published', async () => {
    const { request, client, agent, batchId, id } = await editable(['w_00g2ap']);
    const { words } = await client.content.snapshot({ editionId: 'uk' });
    const word = words.find((found) => found.id === 'w_00g2ap');
    if (word === undefined) throw new Error('no Word w_00g2ap');

    await agent.admin.content.edit({
      editionId: 'uk',
      kind: 'word',
      id: 'w_00g2ap',
      batchId,
      recordVersion: 1,
      fields: { ...word, primaryDefinition: 'Сітка тріщинок на старій олійній картині.' },
    });

    const page = textOf(await (await request(`/uk/c/${id}`, { headers: HTML })).text());
    expect(page).toContain('кракелю́р');
    expect(page).toContain('Сітка тріщинок на старій олійній картині.');
  });

  it('lists only the Entries the Edition has and has not retired', async () => {
    const { request, agent, batchId, id } = await editable(['w_00g2ap', 'i_25u9l7', 'w_zzzzzz']);

    await agent.admin.content.retire({
      editionId: 'uk',
      kind: 'idiom',
      id: 'i_25u9l7',
      batchId,
      recordVersion: 1,
    });

    const page = await (await request(`/uk/c/${id}`, { headers: HTML })).text();
    expect(textOf(page)).toContain('кракелю́р');
    expect(textOf(page)).not.toContain('Фразеологізми');
    expect(page).not.toContain('w_zzzzzz');
  });

  it('answers an unknown link with a page that says it is not available, 404', async () => {
    const { request } = testApp();

    const response = await request('/uk/c/Unknown123', { headers: HTML });

    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toMatch(/^text\/html/);
    const page = await response.text();
    expect(page).toContain('<html lang="uk-UA">');
    expect(textOf(page)).toContain('Цього посилання більше немає.');
  });

  it('answers a malformed id with the same page, 400', async () => {
    const { request } = testApp();

    const response = await request('/uk/c/short', { headers: HTML });

    expect(response.status).toBe(400);
    expect(textOf(await response.text())).toContain('Цього посилання більше немає.');
  });

  it('answers a link of an Edition with Collection Links switched off as not available', async () => {
    // The remote switch stays in the database the tests of the file share.
    const { request, id, kill } = await shared(['w_00g2ap'], 'switched');
    await kill('switched', 'collectionLinks');

    const response = await request(`/switched/c/${id}`, { headers: HTML });

    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain('кракелю́р');
  });

  it('answers a link under the path of another Edition as not available there, 404', async () => {
    const { request, id } = await shared(['w_00g2ap'], 'other');

    const response = await request(`/uk/c/${id}`, { headers: HTML });

    expect(response.status).toBe(404);
    const page = await response.text();
    expect(page).not.toContain('кракелю́р');
    expect(textOf(page)).toContain('Цього посилання більше немає.');
  });

  it('answers a JSON client asking for a link under the path of another Edition as not found', async () => {
    const { request, id } = await shared(['w_00g2ap'], 'other');

    const response = await request(`/uk/c/${id}`, { headers: { accept: 'application/json' } });

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('serves no link under a path that names no Edition', async () => {
    const { request, id } = await shared(['w_00g2ap']);

    const response = await request(`/xx/c/${id}`, { headers: HTML });

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('keeps the JSON answer for a client that asks for JSON', async () => {
    const { request, id, name } = await shared(['w_00g2ap']);

    const response = await request(`/uk/c/${id}`, { headers: { accept: 'application/json' } });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ edition: 'uk', name, entryIds: ['w_00g2ap'] });
    const unknown = await request('/uk/c/Unknown123', { headers: { accept: 'application/json' } });
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toMatchObject({ code: 'NOT_FOUND' });
  });
});
