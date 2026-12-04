import {
  PostItemSchema,
  PostListSchema,
  PostPickSchema,
  PostWordDraftSchema,
  type PostWord,
  type WordPostCarousel,
} from '@slovo/contracts/studio';
import { onTestFinished, describe, expect, it, vi } from 'vitest';

import { createDatabase } from '../../database/database';
import { studioModelCalls, studioOwnerAlerts, studioSettings } from '../../database/schema';
import { importedDatabases, silentLogger, testApp } from '../../test-support';
import { studio as signedInStudio } from '../auth/studio-test-support';
import { costUsd } from '../generation/pricing';
import { fakeSlide } from '../studio-fakes';
import { StoppedAnswer, type TokenUsage } from '../studio-ports';

const ownDatabase = importedDatabases();
const USAGE: TokenUsage = { input: 9000, output: 800, cacheRead: 0, cacheWrite: 0 };
/** Noon in Kyiv, 4 December 2026. */
const NOON = new Date('2026-12-04T10:00:00Z');

/** The studio over a database of its own with the UA Edition imported, signed in. */
async function postStudio() {
  vi.setSystemTime(NOON);
  const own = await ownDatabase();
  onTestFinished(() => own.drop());
  const database = createDatabase(own.url, silentLogger);
  const backend = testApp({ database, studio: {} });
  const door = signedInStudio(backend);
  const cookie = await door.device();
  const call = (path: string, body?: unknown) =>
    door.call(`/api${path}`, body === undefined ? { cookie } : { method: 'POST', body, cookie });
  return { backend, ports: backend.studioPorts, call, database };
}

const word = (lemma: string, band: string, stress = 0): PostWord => ({
  word: lemma,
  stress,
  pos: 'іменник',
  meaning: 'Значення.',
  example: '',
  author: '',
  band,
});

const carousel: WordPostCarousel = {
  cover: 'Птахи, яких ти не знаєш.',
  words: [word('вивільга', 'РІДКІСТЬ 3 · 1 / 2', 1), word('гайворон', 'Мій птах', 1)],
  slogan: 'Тримай слово.',
  date: '15.12.2026',
};

describe('a Word slide drafted from the Entry', () => {
  it('fills the Lemma, Stress, part of speech, meaning, a short authored example and the Rarity', async () => {
    const { call } = await postStudio();

    const response = await call('/posts/words/w_0ntr85');

    expect(response.status).toBe(200);
    expect(PostWordDraftSchema.parse(await response.json())).toEqual({
      wordId: 'w_0ntr85',
      rarity: 3,
      word: {
        word: 'пузань',
        stress: 3,
        pos: 'іменник, чоловічий рід',
        meaning: 'Чоловік з великим животом.',
        example: '«Виходить до мене пузань у шлафроці з люлькою в зубах.»',
        author: 'І. Нечуй-Левицький',
      },
    });
  });

  it('names no gender a Word has none of, leaves an unnamed author empty, and 404s an unknown Word', async () => {
    const { call } = await postStudio();

    const draft = PostWordDraftSchema.parse(await (await call('/posts/words/w_08970t')).json());
    expect(draft.word).toMatchObject({
      word: 'гамаликуватий',
      pos: 'прикметник',
      example: '«Народ показний, гамаликуватий.»',
      author: '',
    });
    expect(draft.rarity).toBe(5);

    expect((await call('/posts/words/w_missing')).status).toBe(404);
  });
});

describe('«Згенерувати підбірку»', () => {
  const pick = (cover: string, wordIds: string[]) => ({
    text: `Ось вибір:\n${JSON.stringify({ cover, wordIds })}`,
    usage: USAGE,
  });

  it('asks the writer to pick from live Words of the theme first and drafts the picked ones', async () => {
    const { call, ports, database } = await postStudio();
    ports.writer.answer(pick('Птахи, яких ти не знаєш.', ['w_1gdxcp', 'w_01aack']));

    const response = await call('/posts/pick', { theme: 'птахи', count: 2 });

    expect(response.status).toBe(200);
    const picked = PostPickSchema.parse(await response.json());
    expect(picked.cover).toBe('Птахи, яких ти не знаєш.');
    expect(picked.words.map((draft) => [draft.wordId, draft.word.word, draft.rarity])).toEqual([
      ['w_1gdxcp', 'вивільга', 3],
      ['w_01aack', 'гайворон', 3],
    ]);

    const [ask] = ports.writer.asks;
    expect(ask?.prompt).toContain('птахи');
    expect(ask?.prompt).toContain('Pick 2');
    // The Words whose definition names the theme come first; then the rest of the base, each by its id.
    const ids = (ask?.prompt ?? '')
      .split('\n')
      .flatMap((line) => (line.startsWith('w_') ? [line.split(' ')[0]] : []));
    const birds = ['w_01aack', 'w_1gdxcp', 'w_1vw581', 'w_c3hin9', 'w_dtxhiz', 'w_elth93'];
    expect(birds.every((id) => ids.slice(0, 15).includes(id))).toBe(true);
    expect(ids.indexOf('w_01m2ud')).toBeGreaterThanOrEqual(15);
    expect(ids).toHaveLength(300);

    const calls = await database.db.select().from(studioModelCalls);
    expect(calls.map((row) => [row.kind, row.costUsd])).toEqual([['post-pick', costUsd(USAGE)]]);
  });

  it('asks once more when the writer names a Word that is not a candidate or picks too few', async () => {
    const { call, ports } = await postStudio();
    ports.writer.answer(pick('Птахи', ['w_1gdxcp', 'w_invented']));
    ports.writer.answer(pick('Птахи', ['w_1gdxcp', 'w_1gdxcp']));
    ports.writer.answer(pick('Птахи', ['w_1gdxcp', 'w_dtxhiz']));

    const first = await call('/posts/pick', { theme: 'птахи', count: 2 });
    expect(first.status).toBe(502);
    expect(ports.writer.asks).toHaveLength(2);
    expect(ports.writer.asks[1]?.prompt).toContain('w_invented');

    const second = await call('/posts/pick', { theme: 'птахи', count: 2 });
    expect(second.status).toBe(200);
    const picked = PostPickSchema.parse(await second.json());
    expect(picked.words.map((draft) => draft.wordId)).toEqual(['w_1gdxcp', 'w_dtxhiz']);
  });

  it('stays under the studio’s spend guard and logs a stopped answer’s tokens', async () => {
    const { call, ports, database } = await postStudio();
    await database.db.delete(studioOwnerAlerts);
    await database.db.insert(studioSettings).values({ id: 1, dailyGenerations: 1 });
    ports.writer.answer(new StoppedAnswer('max_tokens', USAGE));

    expect((await call('/posts/pick', { theme: 'птахи', count: 2 })).status).toBe(502);
    expect(await database.db.select().from(studioModelCalls)).toHaveLength(1);

    const refused = await call('/posts/pick', { theme: 'птахи', count: 2 });
    expect(refused.status).toBe(429);
    expect(await refused.json()).toMatchObject({ code: 'DAILY_LIMIT' });
    expect(ports.writer.asks).toHaveLength(1);
    expect(ports.messenger.ownerMessages).toHaveLength(1);
  });

  it('refuses a theme it cannot read', async () => {
    const { call, ports } = await postStudio();
    expect((await call('/posts/pick', { theme: 'п', count: 2 })).status).toBe(400);
    expect((await call('/posts/pick', { theme: 'птахи', count: 11 })).status).toBe(400);
    expect(ports.writer.asks).toEqual([]);
  });
});

describe('a made carousel', () => {
  it('draws the slides, keeps them, posts them to the group as one album and lists the post', async () => {
    const { call, ports } = await postStudio();

    const response = await call('/posts', carousel);

    expect(response.status).toBe(201);
    const post = PostItemSchema.parse(await response.json());
    expect(post.carousel).toEqual(carousel);
    expect(post.group).toBe('sent');
    expect(post.slides).toEqual(
      [1, 2, 3, 4].map((n) => `/api/posts/${post.id}/slides/${String(n)}.png`),
    );
    expect(post.zip).toBe(`/api/posts/${post.id}/slovo-post.zip`);
    expect(ports.renderer.postAsks).toEqual([carousel]);

    expect(ports.messenger.albums).toHaveLength(1);
    const [album] = ports.messenger.albums;
    expect(album?.slides.map((slide) => slide.fileName)).toEqual([
      'slovo-post-1.png',
      'slovo-post-2.png',
      'slovo-post-3.png',
      'slovo-post-4.png',
    ]);
    expect(album?.slides[2]?.file).toEqual({ bytes: fakeSlide(2), mime: 'image/png' });
    expect(album?.caption).toContain('вивільга, гайворон');

    const slide = await call(`/posts/${post.id}/slides/2.png`);
    expect(slide.status).toBe(200);
    expect(slide.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await slide.arrayBuffer())).toEqual(fakeSlide(1));
    expect((await call(`/posts/${post.id}/slides/5.png`)).status).toBe(404);

    const list = PostListSchema.parse(await (await call('/posts')).json());
    expect(list.items).toEqual([post]);
  });

  it('answers every slide in one stored ZIP, in order', async () => {
    const { call } = await postStudio();
    const post = PostItemSchema.parse(await (await call('/posts', carousel)).json());

    const zip = await call(`/posts/${post.id}/slovo-post.zip`);

    expect(zip.status).toBe(200);
    expect(zip.headers.get('content-type')).toBe('application/zip');
    expect(zip.headers.get('content-disposition')).toContain('slovo-post.zip');
    expect(readStoredZip(new Uint8Array(await zip.arrayBuffer()))).toEqual(
      [0, 1, 2, 3].map((at) => ({
        name: `slovo-post-${String(at + 1)}.png`,
        bytes: [...fakeSlide(at)],
      })),
    );
  });

  it('keeps a post the group refused and sends it again on ask', async () => {
    const { call, ports } = await postStudio();
    ports.messenger.groupAnswers('failed');
    const post = PostItemSchema.parse(await (await call('/posts', carousel)).json());
    expect(post.group).toBe('failed');

    ports.messenger.groupAnswers('sent');
    const again = await call(`/posts/${post.id}/group`, {});
    expect(again.status).toBe(200);
    expect(PostItemSchema.parse(await again.json()).group).toBe('sent');
    expect(ports.messenger.albums).toHaveLength(2);
  });

  it('refuses a carousel it cannot read, and answers 502 when no slide was drawn', async () => {
    const { call, ports } = await postStudio();
    expect((await call('/posts', { ...carousel, words: [] })).status).toBe(400);
    expect(
      (await call('/posts', { ...carousel, words: [{ ...word('а', ''), band: '' }] })).status,
    ).toBe(400);

    ports.renderer.failPostStills();
    expect((await call('/posts', carousel)).status).toBe(502);
    expect(PostListSchema.parse(await (await call('/posts')).json()).items).toEqual([]);
    expect(ports.messenger.albums).toEqual([]);
  });
});

/** The files of a ZIP whose entries are stored, not compressed: what a test needs to read ours. */
function readStoredZip(zip: Uint8Array) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const files: { name: string; bytes: number[] }[] = [];
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    expect(view.getUint16(at + 8, true)).toBe(0);
    const size = view.getUint32(at + 18, true);
    const nameLength = view.getUint16(at + 26, true);
    const extra = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(zip.slice(at + 30, at + 30 + nameLength));
    const start = at + 30 + nameLength + extra;
    files.push({ name, bytes: Array.from(zip.slice(start, start + size)) });
    at = start + size;
  }
  expect(view.getUint32(zip.byteLength - 22, true)).toBe(0x06054b50);
  return files;
}
