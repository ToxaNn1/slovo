import {
  FreestyleRequestSchema,
  HistoryPageSchema,
  MUSIC_BYTES,
  MusicTrackSchema,
  WordHitSchema,
} from '@slovo/contracts/studio';
import { and, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { contentWords, studioFreestyles, studioRenders } from '../../database/schema';
import { RENDER_ERRORS } from '../render/render-queue';
import { libraryBackend, scenario } from './library-test-support';
import { recentRatings } from './ratings';

type Backend = Awaited<ReturnType<typeof libraryBackend>>;

const hitsOf = async (response: Response) => z.array(WordHitSchema).parse(await response.json());
const pageOf = async (response: Response) => HistoryPageSchema.parse(await response.json());

/** A live Word of the UA Edition and the records of content_words, to see nothing changed. */
async function aWord({ database }: Backend) {
  const rows = await database.db
    .select()
    .from(contentWords)
    .where(and(eq(contentWords.editionId, 'uk'), eq(contentWords.retired, false)));
  const word = rows.find((row) => row.fields.lemma.length >= 5);
  if (word === undefined) throw new Error('the UA Edition has no Word');
  return { id: word.id, lemma: word.fields.lemma, rows };
}

/** Live Words of the UA Edition with these lemmas, copied from one the import laid down. */
async function addWords(backend: Backend, lemmas: string[]) {
  const { rows } = await aWord(backend);
  const [model] = rows;
  if (model === undefined) throw new Error('the UA Edition has no Word');
  await backend.database.db.insert(contentWords).values(
    lemmas.map((lemma, at) => ({
      ...model,
      id: `test-${String(at)}`,
      fields: { ...model.fields, id: `test-${String(at)}`, lemma },
    })),
  );
}

describe('Word search', () => {
  it('finds a Word of our database by the start of its lemma, with no video yet', async () => {
    const backend = await libraryBackend();
    const word = await aWord(backend);
    const response = await backend.get(`/words?q=${encodeURIComponent(word.lemma.slice(0, 4))}`);
    expect(response.status).toBe(200);
    const hit = (await hitsOf(response)).find(({ wordId }) => wordId === word.id);
    expect(hit).toMatchObject({ lemma: word.lemma, lastVideoAt: null });
    expect(hit?.definition.length).toBeGreaterThan(0);
  });

  it('flags «вже було відео» when a Render of a Generation of the Word was made', async () => {
    const backend = await libraryBackend();
    const word = await aWord(backend);
    const generationId = await backend.seed.generation({
      subject: { kind: 'word', wordId: word.id, lemma: word.lemma },
      at: '2026-10-01T09:00:00.000Z',
    });
    await backend.seed.render({ generationId, at: '2026-10-01T09:05:00.000Z' });
    await backend.seed.render({ generationId, at: '2026-10-02T09:05:00.000Z', status: 'failed' });
    const hits = await hitsOf(await backend.get(`/words?q=${encodeURIComponent(word.lemma)}`));
    expect(hits[0]).toMatchObject({ wordId: word.id, lastVideoAt: '2026-10-01T09:05:00.000Z' });
  });

  it("flags «вже було відео» when a Scenario's free-style video was rendered", async () => {
    const backend = await libraryBackend();
    const word = await aWord(backend);
    const generationId = await backend.seed.generation({
      subject: { kind: 'word', wordId: word.id, lemma: word.lemma },
      at: '2026-10-01T09:00:00.000Z',
    });
    const { db } = backend.database;
    const [video] = await db
      .insert(studioFreestyles)
      .values({
        createdAt: new Date('2026-10-01T09:01:00.000Z'),
        request: FreestyleRequestSchema.parse({ prompt: word.lemma }),
        status: 'ready',
        generationId,
        scenario: 0,
      })
      .returning({ id: studioFreestyles.id });
    if (video === undefined) throw new Error('no free-style video');
    const render = (at: string, status: string) => ({
      freestyleId: video.id,
      size: '9:16',
      createdAt: new Date(at),
      status,
    });
    await db
      .insert(studioRenders)
      .values([
        render('2026-10-03T09:05:00.000Z', 'done'),
        render('2026-10-04T09:05:00.000Z', 'failed'),
      ]);
    const hits = await hitsOf(await backend.get(`/words?q=${encodeURIComponent(word.lemma)}`));
    expect(hits[0]).toMatchObject({ wordId: word.id, lastVideoAt: '2026-10-03T09:05:00.000Z' });
  });

  it('never writes the Word database', async () => {
    const backend = await libraryBackend();
    const word = await aWord(backend);
    await backend.get(`/words?q=${encodeURIComponent(word.lemma)}`);
    await backend.get('/words?q=%25');
    expect(await aWord(backend)).toEqual(word);
  });

  it('takes % and _ as letters, and refuses a long query', async () => {
    const backend = await libraryBackend();
    expect(await hitsOf(await backend.get('/words?q=%25'))).toEqual([]);
    expect(await hitsOf(await backend.get('/words?q=_'))).toEqual([]);
    const response = await backend.get(`/words?q=${'я'.repeat(61)}`);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ code: 'BAD_REQUEST' });
  });

  it('finds Words like the query: its own letters first, then the closest, typos too', async () => {
    const backend = await libraryBackend();
    await addWords(backend, ['сонце', 'сонячний', 'безсоння']);
    const lemmas = async (q: string) =>
      (await hitsOf(await backend.get(`/words?q=${encodeURIComponent(q)}`))).map(
        ({ lemma }) => lemma,
      );
    expect((await lemmas('сонний')).slice(0, 2)).toEqual(['сонячний', 'сонце']);
    expect(await lemmas('акведюк')).toContain('акведук');
    expect(await lemmas('АКВЕДУК')).toEqual(['акведук']);
    const sona = await lemmas('сон');
    expect(sona.slice(0, 2)).toEqual(['сонце', 'сонячний']);
    expect(sona.indexOf('безсоння')).toBeGreaterThan(1);
    expect(await lemmas('а')).toHaveLength(20);
  });

  it('suggests 8 Words with no video yet for an empty query', async () => {
    const backend = await libraryBackend();
    for (const path of ['/words', '/words?q=', '/words?q=%20%20']) {
      const hits = await hitsOf(await backend.get(path));
      expect(hits, path).toHaveLength(8);
      expect(hits.every(({ lastVideoAt }) => lastVideoAt === null)).toBe(true);
    }
    const [first] = await hitsOf(await backend.get('/words'));
    if (first === undefined) throw new Error('no suggestion');
    const done = await backend.seed.generation({
      subject: { kind: 'word', wordId: first.wordId, lemma: first.lemma },
      at: '2026-10-02T09:00:00.000Z',
    });
    await backend.seed.render({ generationId: done, at: '2026-10-02T09:05:00.000Z' });
    const after = await hitsOf(await backend.get('/words'));
    expect(after).toHaveLength(8);
    expect(after.map(({ wordId }) => wordId)).not.toContain(first.wordId);
  });
});

describe('the shared history', () => {
  it('lists every Generation newest first, with its Renders and ratings', async () => {
    const backend = await libraryBackend();
    const older = await backend.seed.generation({
      subject: { kind: 'idea', text: 'чому кава гірка' },
      at: '2026-10-01T09:00:00.000Z',
    });
    const newer = await backend.seed.generation({
      subject: { kind: 'word', wordId: 'w-1', lemma: 'лабардан' },
      at: '2026-10-02T09:00:00.000Z',
    });
    await backend.seed.render({ generationId: newer, scenario: 1, at: '2026-10-02T09:10:00.000Z' });
    await backend.seed.render({
      generationId: newer,
      scenario: 2,
      at: '2026-10-02T09:11:00.000Z',
      status: 'failed',
    });
    await backend.put(`/generations/${newer}/ratings/1`, { verdict: 'good', reason: 'смішно' });

    const page = await pageOf(await backend.get('/history'));
    expect(page.next).toBeNull();
    expect(page.items.map(({ generation }) => generation.id)).toEqual([newer, older]);
    const [first] = page.items;
    expect(first?.generation).toMatchObject({ status: 'ready', costUsd: 0.12 });
    expect(first?.ratings).toEqual([null, { verdict: 'good', reason: 'смішно' }, null]);
    expect(first?.renders.map(({ scenario: index, state }) => [index, state])).toEqual([
      [
        1,
        {
          status: 'done',
          by: 'server',
          url: `https://r2.studio.test/get/studio/videos/${newer}-1.mp4`,
          seconds: 12,
          group: 'off',
        },
      ],
      [2, { status: 'failed', error: 'the render broke' }],
    ]);
  });

  it('searches by word, in the lemma or in the free idea', async () => {
    const backend = await libraryBackend();
    const word = await backend.seed.generation({
      subject: { kind: 'word', wordId: 'w-1', lemma: 'лабардан' },
      at: '2026-10-01T09:00:00.000Z',
    });
    const idea = await backend.seed.generation({
      subject: { kind: 'idea', text: 'Слово «лабардан» у Гоголя' },
      at: '2026-10-02T09:00:00.000Z',
    });
    await backend.seed.generation({
      subject: { kind: 'idea', text: 'кава' },
      at: '2026-10-03T09:00:00.000Z',
    });
    const page = await pageOf(await backend.get(`/history?q=${encodeURIComponent('ЛАБАР')}`));
    expect(page.items.map(({ generation }) => generation.id)).toEqual([idea, word]);
  });

  it('pages back in time by its cursor', async () => {
    const backend = await libraryBackend();
    const ids: string[] = [];
    for (let day = 1; day <= 25; day += 1) {
      ids.push(
        await backend.seed.generation({
          subject: { kind: 'idea', text: `ідея ${String(day)}` },
          at: `2026-10-${String(day).padStart(2, '0')}T09:00:00.000Z`,
        }),
      );
    }
    const first = await pageOf(await backend.get('/history'));
    expect(first.items).toHaveLength(20);
    expect(first.next).not.toBeNull();
    const second = await pageOf(
      await backend.get(`/history?cursor=${encodeURIComponent(first.next ?? '')}`),
    );
    expect(second.next).toBeNull();
    expect([...first.items, ...second.items].map(({ generation }) => generation.id)).toEqual(
      ids.reverse(),
    );
    expect((await backend.get('/history?cursor=nonsense')).status).toBe(400);
  });

  it("draws a Render's state as the render queue does, and a Scenario's left queued fails", async () => {
    const backend = await libraryBackend();
    const generationId = await backend.seed.generation({
      subject: { kind: 'idea', text: 'кава' },
      at: '2026-10-01T09:00:00.000Z',
    });
    await backend.seed.render({ generationId, at: '2026-10-01T09:05:00.000Z', status: 'queued' });
    const failed = await backend.seed.render({
      generationId,
      scenario: 1,
      at: '2026-10-01T09:06:00.000Z',
      status: 'failed',
    });
    await backend.database.db
      .update(studioRenders)
      .set({ error: null })
      .where(eq(studioRenders.id, failed));

    const page = await pageOf(await backend.get('/history'));

    expect(page.items[0]?.renders.map(({ state }) => state)).toEqual([
      { status: 'failed', error: RENDER_ERRORS.scenario },
      { status: 'failed', error: RENDER_ERRORS.off },
    ]);
  });

  it('keeps a Render whose video the cleanup deleted out of the list', async () => {
    const backend = await libraryBackend();
    const generationId = await backend.seed.generation({
      subject: { kind: 'idea', text: 'кава' },
      at: '2026-10-01T09:00:00.000Z',
    });
    await backend.seed.render({ generationId, at: '2026-10-01T09:05:00.000Z', videoKey: null });
    const page = await pageOf(await backend.get('/history'));
    expect(page.items[0]?.renders).toEqual([]);
  });
});

describe('ratings', () => {
  it('rates a Scenario вдале or невдале with a reason, and a second rating replaces the first', async () => {
    const backend = await libraryBackend();
    const generationId = await backend.seed.generation({
      subject: { kind: 'word', wordId: 'uk-kava', lemma: 'кава' },
      at: '2026-10-01T09:00:00.000Z',
    });
    const first = await backend.put(`/generations/${generationId}/ratings/0`, { verdict: 'good' });
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ verdict: 'good', reason: '' });
    await backend.put(`/generations/${generationId}/ratings/0`, {
      verdict: 'bad',
      reason: ' нудно ',
    });
    const page = await pageOf(await backend.get('/history'));
    expect(page.items[0]?.ratings).toEqual([{ verdict: 'bad', reason: 'нудно' }, null, null]);
  });

  it('refuses a Generation or a Scenario that is not there, and a wrong verdict', async () => {
    const backend = await libraryBackend();
    const generationId = await backend.seed.generation({
      subject: { kind: 'idea', text: 'кава' },
      at: '2026-10-01T09:00:00.000Z',
      scenarios: [scenario('одна')],
    });
    const missing = [
      `/generations/${generationId}/ratings/1`,
      `/generations/${generationId}/ratings/x`,
      '/generations/0b9d5a4e-0000-4000-8000-000000000000/ratings/0',
      '/generations/not-a-uuid/ratings/0',
    ];
    for (const path of missing) {
      expect((await backend.put(path, { verdict: 'good' })).status, path).toBe(404);
    }
    const wrong = await backend.put(`/generations/${generationId}/ratings/0`, { verdict: 'meh' });
    expect(wrong.status).toBe(400);
  });

  it('gives the prompt the last 20 ratings, newest first, with their Scenarios', async () => {
    const backend = await libraryBackend();
    const generationId = await backend.seed.generation({
      subject: { kind: 'word', wordId: 'w-1', lemma: 'лабардан' },
      at: '2026-10-01T09:00:00.000Z',
    });
    for (let index = 0; index < 3; index += 1) {
      backend.clock.set(`2026-10-0${String(index + 2)}T09:00:00.000Z`);
      await backend.put(`/generations/${generationId}/ratings/${String(index)}`, {
        verdict: index === 1 ? 'bad' : 'good',
        reason: `причина ${String(index)}`,
      });
    }
    const ratings = await recentRatings(backend.database);
    expect(
      ratings.map(({ scenario: { title }, verdict, reason }) => [title, verdict, reason]),
    ).toEqual([
      ['c', 'good', 'причина 2'],
      ['b', 'bad', 'причина 1'],
      ['a', 'good', 'причина 0'],
    ]);
    expect(ratings[0]?.subject).toEqual({ kind: 'word', wordId: 'w-1', lemma: 'лабардан' });
    expect(await recentRatings(backend.database, 2)).toHaveLength(2);
  });

  it('reads no more than 20', async () => {
    const backend = await libraryBackend();
    for (let day = 1; day <= 8; day += 1) {
      const generationId = await backend.seed.generation({
        subject: { kind: 'idea', text: `ідея ${String(day)}` },
        at: `2026-10-0${String(Math.min(day, 9))}T09:00:00.000Z`,
      });
      for (let index = 0; index < 3; index += 1) {
        await backend.put(`/generations/${generationId}/ratings/${String(index)}`, {
          verdict: 'good',
        });
      }
    }
    expect(await recentRatings(backend.database)).toHaveLength(20);
  });
});

const MP3 = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0, 1, 2, 3]);
const WAV = new TextEncoder().encode('RIFF\0\0\0\0WAVEfmt ');
const M4A = new Uint8Array([0, 0, 0, 0x20, ...new TextEncoder().encode('ftypM4A ')]);

function upload(backend: Backend, file: File, seconds = '31.5') {
  const form = new FormData();
  form.set('file', file);
  form.set('seconds', seconds);
  return backend.request('/music', { method: 'POST', body: form });
}

describe('the music library', () => {
  it('takes mp3, m4a, wav and mp4 into R2 under studio/music/, and lists them newest first', async () => {
    const backend = await libraryBackend();
    const mp3 = await upload(backend, new File([MP3], 'Тема.mp3', { type: 'audio/mpeg' }));
    expect(mp3.status).toBe(201);
    const track = MusicTrackSchema.parse(await mp3.json());
    expect(track).toMatchObject({
      name: 'Тема.mp3',
      mime: 'audio/mpeg',
      bytes: MP3.length,
      seconds: 31.5,
    });
    expect(backend.files.keys()).toEqual([`studio/music/${track.id}.mp3`]);

    backend.clock.set('2026-11-01T11:00:00.000Z');
    expect((await upload(backend, new File([WAV], 'a.wav', { type: 'audio/x-wav' }))).status).toBe(
      201,
    );
    backend.clock.set('2026-11-01T12:00:00.000Z');
    expect((await upload(backend, new File([M4A], 'b.m4a', { type: '' }))).status).toBe(201);
    backend.clock.set('2026-11-01T13:00:00.000Z');
    expect((await upload(backend, new File([M4A], 'c.mp4', { type: 'video/mp4' }))).status).toBe(
      201,
    );

    const list = z.array(MusicTrackSchema).parse(await (await backend.get('/music')).json());
    expect(list.map(({ name, mime }) => [name, mime])).toEqual([
      ['c.mp4', 'video/mp4'],
      ['b.m4a', 'audio/x-m4a'],
      ['a.wav', 'audio/wav'],
      ['Тема.mp3', 'audio/mpeg'],
    ]);
  });

  it('rejects a file over 20 MB', async () => {
    const backend = await libraryBackend();
    const big = new Uint8Array(MUSIC_BYTES + 1);
    big.set(MP3);
    const response = await upload(backend, new File([big], 'big.mp3', { type: 'audio/mpeg' }));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ code: 'PAYLOAD_TOO_LARGE' });
    expect(backend.files.keys()).toEqual([]);
  });

  it('rejects a wrong type, and a file whose bytes are not what it says', async () => {
    const backend = await libraryBackend();
    const wrong = [
      new File([MP3], 'a.ogg', { type: 'audio/ogg' }),
      new File([new TextEncoder().encode('hello there')], 'a.mp3', { type: 'audio/mpeg' }),
      new File([WAV], 'a.mp3', { type: 'audio/mpeg' }),
      new File([MP3], 'a.txt', { type: '' }),
    ];
    for (const file of wrong) {
      const response = await upload(backend, file);
      expect(response.status, file.name).toBe(415);
      expect(await response.json()).toEqual({ code: 'UNSUPPORTED_MEDIA_TYPE' });
    }
    expect(backend.files.keys()).toEqual([]);
    expect(await (await backend.get('/music')).json()).toEqual([]);
  });

  it('asks for the file and its length', async () => {
    const backend = await libraryBackend();
    const noFile = new FormData();
    noFile.set('seconds', '3');
    expect((await backend.request('/music', { method: 'POST', body: noFile })).status).toBe(400);
    const file = new File([MP3], 'a.mp3', { type: 'audio/mpeg' });
    for (const seconds of ['', '-1', 'abc', 'Infinity']) {
      expect((await upload(backend, file, seconds)).status, seconds).toBe(400);
    }
  });

  it('deletes a track from the list and from R2', async () => {
    const backend = await libraryBackend();
    const track = MusicTrackSchema.parse(
      await (await upload(backend, new File([MP3], 'a.mp3', { type: 'audio/mpeg' }))).json(),
    );
    const deleted = await backend.request(`/music/${track.id}`, { method: 'DELETE' });
    expect(deleted.status).toBe(204);
    expect(backend.files.keys()).toEqual([]);
    expect(await (await backend.get('/music')).json()).toEqual([]);
    expect((await backend.request(`/music/${track.id}`, { method: 'DELETE' })).status).toBe(404);
    expect((await backend.request('/music/nope', { method: 'DELETE' })).status).toBe(404);
  });
});
