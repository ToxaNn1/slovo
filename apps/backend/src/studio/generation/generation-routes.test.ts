import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  GenerationSchema,
  MAX_VIDEO_FRAMES,
  REFERENCE_BYTES,
  ReferenceSchema,
  normScenario,
  type Generation,
  type IdeaGeneration,
  type Spend,
  type WordGeneration,
} from '@slovo/contracts/studio';
import { describe, expect, it, vi } from 'vitest';

import {
  studioGenerations,
  studioModelCalls,
  studioOwnerAlerts,
  studioRatings,
  studioReferences,
  studioSettings,
} from '../../database/schema';
import { testApp } from '../../test-support';
import { settleCutOffWork } from '../studio-app';
import { studio as signedInStudio } from '../auth/studio-test-support';
import type { TokenUsage } from '../studio-ports';
import { referenceFrameKey } from './generation-routes';
import { StoppedAnswer } from '../studio-ports';
import { costUsd } from './pricing';
import { IDEA_PROMPT, STYLE_PROMPT, VIDEO_SCRIPT_RULE, VOICE_RULES } from './style-prompt';

const USAGE: TokenUsage = { input: 3000, output: 4000, cacheRead: 2000, cacheWrite: 0 };
/** Noon in Kyiv, 29 November 2026. */
const NOON = new Date('2026-11-29T10:00:00Z');

function scenario(title: string) {
  return {
    title,
    format: 'quiz',
    why: 'Гачок у першу секунду.',
    check: 'Наголос.',
    theme: 'light',
    bed: 'pad',
    scenes: [
      {
        type: 'hook',
        text: 'ДЗИНЬ!',
        sub: '',
        options: [],
        correct: 0,
        dur: 2,
        mascot: 'shout',
        sounds: [],
      },
      {
        type: 'end',
        text: 'SLOVO',
        sub: '',
        options: [],
        correct: 0,
        dur: 2,
        mascot: '',
        sounds: [],
      },
    ],
    caption: 'А ти знав це слово?',
    hashtags: ['#слово'],
    emoji: ['📣'],
    music: null,
  };
}

const answerOf = (...titles: string[]) => ({
  text: JSON.stringify({ scenarios: titles.map(scenario) }),
  usage: USAGE,
});
const three = (prefix = 'Варіант') => answerOf(`${prefix} 1`, `${prefix} 2`, `${prefix} 3`);

async function studio() {
  vi.setSystemTime(NOON);
  const backend = testApp({ studio: {} });
  // The test file's database is shared: each test starts the studio's spend afresh.
  const { db } = backend.database;
  await db.delete(studioRatings);
  await db.delete(studioReferences);
  await db.delete(studioModelCalls);
  await db.delete(studioGenerations);
  await db.delete(studioOwnerAlerts);
  await db.delete(studioSettings);
  const { writer, messenger } = backend.studioPorts;
  // Every Generation route is behind the studio's door: the test signs a device in first.
  const door = signedInStudio(backend);
  const cookie = await door.device();
  const call = (path: string, body?: unknown) =>
    door.call(`/api${path}`, body === undefined ? { cookie } : { method: 'POST', body, cookie });
  const generate = (lemma = 'листопад') =>
    call('/generations', { subject: { kind: 'word', wordId: 'uk-missing', lemma } });
  const imagine = (text = 'кіт вчить сусіда грати на гітарі') =>
    call('/generations', { subject: { kind: 'idea', text } });
  const spend = async () => (await (await call('/spend')).json()) as Spend;
  const caps = (values: { dailyGenerations?: number; monthlyUsd?: number }) =>
    backend.database.db.insert(studioSettings).values({ id: 1, ...values });
  const put = (path: string, body: unknown) =>
    door.call(`/api${path}`, { method: 'PUT', body, cookie });
  const upload = (form: FormData) =>
    backend.send(
      new Request('https://studio.slovoapp.org/api/references', {
        method: 'POST',
        headers: { cookie, 'x-studio': '1' },
        body: form,
      }),
    );
  return { backend, writer, messenger, call, generate, imagine, spend, caps, put, upload };
}

describe('a Generation', () => {
  it('stores 3 Scenarios from the model and logs what they cost', async () => {
    const { writer, generate, spend } = await studio();
    writer.answer(three());

    const response = await generate('листопад');

    expect(response.status).toBe(201);
    const generation = (await response.json()) as WordGeneration;
    expect(generation.kind).toBe('word');
    expect(generation.status).toBe('ready');
    expect(generation.scenarios.map((s) => s.title)).toEqual([
      'Варіант 1',
      'Варіант 2',
      'Варіант 3',
    ]);
    expect(generation.scenarios[0]?.caption).toBe('А ти знав це слово?');
    expect(generation.costUsd).toBeCloseTo(costUsd(USAGE), 6);
    expect(writer.asks).toHaveLength(1);
    expect(writer.asks[0]?.system).toBe(STYLE_PROMPT);
    expect(writer.asks[0]?.prompt).toContain('листопад');

    const spent = await spend();
    expect(spent.generationsToday).toBe(1);
    expect(spent.monthUsd).toBeCloseTo(costUsd(USAGE), 4);
    expect(spent.monthCapUsd).toBe(30);
    expect(spent.dailyCap).toBe(30);
  });

  it('puts the last ratings, the reference images and video frames in the ask', async () => {
    const { backend, writer, generate, call } = await studio();
    const { db } = backend.database;
    writer.answer(three('Перший'));
    const first = (await (await generate()).json()) as Generation;
    await db.insert(studioRatings).values({
      generationId: first.id,
      scenario: 1,
      verdict: 'bad',
      reason: 'задовгий гачок',
      ratedAt: NOON,
    });
    const [image, video] = await db
      .insert(studioReferences)
      .values([
        { kind: 'image', name: 'кадр.png', bytes: 3, key: 'studio/references/a', createdAt: NOON },
        {
          kind: 'video',
          name: 'ролик.mp4',
          bytes: 9,
          frames: 2,
          key: 'studio/references/b',
          createdAt: NOON,
        },
      ])
      .returning();
    if (image === undefined || video === undefined) throw new Error('no references stored');
    const { files } = backend.studioPorts;
    const png = { bytes: new Uint8Array([1, 2, 3]), mime: 'image/png' };
    const jpeg = { bytes: new Uint8Array([4, 5]), mime: 'image/jpeg' };
    await files.put(image.key, png);
    await files.put(referenceFrameKey(video.key, 0), jpeg);
    await files.put(referenceFrameKey(video.key, 1), jpeg);
    writer.answer(three());

    const response = await call('/generations', {
      subject: { kind: 'word', wordId: 'uk-missing', lemma: 'осінь' },
      references: [
        { kind: 'image', id: image.id, name: image.name },
        { kind: 'video', id: video.id, name: video.name, frames: 2 },
        { kind: 'link', url: 'https://example.com/reel', note: 'темп як тут' },
      ],
    });

    expect(response.status).toBe(201);
    const ask = writer.asks[1];
    expect(ask?.images.map((i) => i.mime)).toEqual(['image/png', 'image/jpeg', 'image/jpeg']);
    expect(ask?.prompt).toContain('Перший 2');
    expect(ask?.prompt).toContain('задовгий гачок');
    expect(ask?.prompt).toContain('темп як тут');
  });

  it('refuses a request that is not one', async () => {
    const { call, writer } = await studio();
    const response = await call('/generations', { subject: { kind: 'idea', text: '' } });
    expect(response.status).toBe(400);
    expect(writer.asks).toHaveLength(0);
  });
});

function reading(title: string, look = 'clean') {
  return {
    title,
    story: 'Кіт сідає біля сусіда. Сусід бере гітару, кіт показує лапою акорд.',
    seconds: 14,
    caption: 'А твій кіт чомусь тебе вчив?',
    hashtags: ['#кіт'],
    emoji: ['🎸'],
    look,
  };
}

const readingsOf = (...titles: string[]) => ({
  text: JSON.stringify({ readings: titles.map((title) => reading(title)) }),
  usage: USAGE,
});

describe('a Generation about a free idea', () => {
  it('stores 3 Readings of the idea, no word Scenarios, from the free prompt', async () => {
    const { writer, imagine, call } = await studio();
    writer.answer(readingsOf('Перше', 'Друге', 'Третє'));

    const response = await imagine('кіт вчить сусіда грати на гітарі');

    expect(response.status).toBe(201);
    const generation = GenerationSchema.parse(await response.json());
    if (generation.kind !== 'idea') throw new Error('an idea gave word Scenarios');
    expect(generation.readings.map((r) => r.title)).toEqual(['Перше', 'Друге', 'Третє']);
    expect(generation.readings[0]).toMatchObject({ seconds: 14, look: 'clean' });
    expect(generation.readings[0]?.caption).toBe('А твій кіт чомусь тебе вчив?');
    const ask = writer.asks[0];
    expect(ask?.system).toBe(IDEA_PROMPT);
    expect(ask?.prompt).toContain('кіт вчить сусіда грати на гітарі');
    expect(ask?.prompt).toContain('12-15 seconds');
    expect(
      GenerationSchema.parse(await (await call(`/generations/${generation.id}`)).json()),
    ).toEqual(generation);
  });

  it('keeps the idea free: no Рупор, no SLOVO voice, no word formats, unless asked', () => {
    for (const rule of VOICE_RULES) expect(IDEA_PROMPT).not.toContain(rule);
    expect(IDEA_PROMPT).not.toContain('rare Ukrainian words');
    expect(IDEA_PROMPT).not.toContain('`end`');
    expect(IDEA_PROMPT).toContain('"slovo" only when the idea asks for Рупор or SLOVO\'s style');
  });

  it('takes the length from the request', async () => {
    const { writer, call } = await studio();
    writer.answer(readingsOf('Одне', 'Два', 'Три'));
    await call('/generations', { subject: { kind: 'idea', text: 'дощ' }, length: 'long' });
    expect(writer.asks[0]?.prompt).toContain('about 20-25 seconds');
  });

  it('asks once more for Readings when the answer held none', async () => {
    const { writer, imagine } = await studio();
    writer.answer({ text: 'Ось три ідеї.', usage: USAGE });
    writer.answer(readingsOf('А', 'Б', 'В'));

    const response = await imagine();

    expect(response.status).toBe(201);
    expect(writer.asks[1]?.prompt).toContain('{"readings": [3 Reading objects]}');
  });

  it('has no Scenario to rewrite or edit', async () => {
    const { writer, imagine, call, put } = await studio();
    writer.answer(readingsOf('А', 'Б', 'В'));
    const { id } = (await (await imagine()).json()) as IdeaGeneration;
    expect(
      (await call(`/generations/${id}/scenarios/0/rewrite`, { instruction: 'Ще' })).status,
    ).toBe(404);
    expect(
      (await put(`/generations/${id}/scenarios/0`, normScenario(scenario('Моє')))).status,
    ).toBe(404);
    expect(writer.asks).toHaveLength(1);
  });

  it('shows an idea Generation stored before Readings as Readings', async () => {
    const { backend, call } = await studio();
    const [row] = await backend.database.db
      .insert(studioGenerations)
      .values({
        createdAt: NOON,
        request: {
          subject: { kind: 'idea', text: 'осінь' },
          tone: 'auto',
          length: 'medium',
          format: 'auto',
          mascot: 'auto',
          notes: '',
          references: [],
        },
        status: 'ready',
        scenarios: [normScenario(scenario('Старий'))],
      })
      .returning();
    if (row === undefined) throw new Error('no Generation stored');

    const read = GenerationSchema.parse(await (await call(`/generations/${row.id}`)).json());

    expect(read.kind === 'idea' ? read.readings : []).toEqual([
      {
        title: 'Старий',
        story: 'Гачок у першу секунду.',
        seconds: 5,
        caption: 'А ти знав це слово?',
        hashtags: ['#слово'],
        emoji: ['📣'],
        look: 'slovo',
      },
    ]);
  });
});

describe('a malformed answer', () => {
  it('gets one repair retry, which may save the Generation', async () => {
    const { writer, generate, spend } = await studio();
    writer.answer({ text: 'Ось ідеї: перша, друга.', usage: USAGE });
    writer.answer(three());

    const response = await generate();

    expect(response.status).toBe(201);
    expect(writer.asks).toHaveLength(2);
    expect(writer.asks[1]?.prompt).toContain('Ось ідеї: перша, друга.');
    expect((await spend()).monthUsd).toBeCloseTo(2 * costUsd(USAGE), 4);
  });

  it('ends in a clear error after the retry fails too', async () => {
    const { writer, generate } = await studio();
    writer.answer({ text: 'не JSON', usage: USAGE });
    writer.answer({ text: 'знову не JSON', usage: USAGE });

    const response = await generate();

    expect(response.status).toBe(502);
    const body = (await response.json()) as {
      code: string;
      message: string;
      generation: Generation;
    };
    expect(body.code).toBe('MODEL_MALFORMED');
    expect(body.message).toContain('не за форматом');
    expect(body.generation.status).toBe('failed');
    expect(body.generation.costUsd).toBeCloseTo(2 * costUsd(USAGE), 6);
    expect(writer.asks).toHaveLength(2);
  });

  it('counts the tokens of an answer the model cut off, which are paid for', async () => {
    const { writer, generate, spend } = await studio();
    writer.answer(new StoppedAnswer('max_tokens', USAGE));

    const response = await generate();

    expect(response.status).toBe(502);
    const body = (await response.json()) as { code: string; generation: Generation };
    expect(body.code).toBe('MODEL_FAILED');
    expect(body.generation.costUsd).toBeCloseTo(costUsd(USAGE), 6);
    expect((await spend()).monthUsd).toBeCloseTo(costUsd(USAGE), 4);
  });

  it('says the model did not answer when the call fails', async () => {
    const { writer, generate } = await studio();
    writer.answer(new Error('overloaded'));
    const response = await generate();
    expect(response.status).toBe(502);
    expect(((await response.json()) as { code: string }).code).toBe('MODEL_FAILED');
  });
});

describe('«Попросити Claude»', () => {
  it('rewrites one Scenario and counts as a Generation', async () => {
    const { writer, generate, call, spend } = await studio();
    writer.answer(three());
    const { id } = (await (await generate()).json()) as Generation;
    writer.answer(answerOf('Коротше'));

    const response = await call(`/generations/${id}/scenarios/1/rewrite`, {
      instruction: 'Зроби коротше',
    });

    expect(response.status).toBe(200);
    const generation = (await response.json()) as WordGeneration;
    expect(generation.scenarios.map((s) => s.title)).toEqual(['Варіант 1', 'Коротше', 'Варіант 3']);
    expect(generation.costUsd).toBeCloseTo(2 * costUsd(USAGE), 6);
    expect(writer.asks[1]?.prompt).toContain('Зроби коротше');
    expect(writer.asks[1]?.prompt).toContain('Варіант 2');
    expect((await spend()).generationsToday).toBe(2);
  });

  it('answers 404 for a Scenario there is not', async () => {
    const { writer, generate, call } = await studio();
    writer.answer(three());
    const { id } = (await (await generate()).json()) as Generation;
    const response = await call(`/generations/${id}/scenarios/7/rewrite`, { instruction: 'Ще' });
    expect(response.status).toBe(404);
  });
});

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 3, 4]);

function imageForm(file: File, name = file.name) {
  const form = new FormData();
  form.set('kind', 'image');
  form.set('name', name);
  form.set('file', file);
  return form;
}

function videoForm(name: string, frames: number, bytes = JPEG) {
  const form = new FormData();
  form.set('kind', 'video');
  form.set('name', name);
  for (let at = 0; at < frames; at += 1) {
    form.append('frame', new File([bytes], `${String(at)}.jpg`, { type: 'image/jpeg' }));
  }
  return form;
}

describe('a reference upload', () => {
  it('keeps an image and a video’s frames in R2, and the next Generation sends them to the model', async () => {
    const { backend, writer, upload, call } = await studio();
    const image = await upload(imageForm(new File([PNG], 'кадр.png', { type: 'image/png' })));
    expect(image.status).toBe(201);
    const imageRef = ReferenceSchema.parse(await image.json());
    expect(imageRef).toMatchObject({ kind: 'image', name: 'кадр.png' });

    const video = await upload(videoForm('ролик.mp4', 3));
    expect(video.status).toBe(201);
    const videoRef = ReferenceSchema.parse(await video.json());
    expect(videoRef).toMatchObject({ kind: 'video', name: 'ролик.mp4', frames: 3 });

    const keys = backend.studioPorts.files.keys();
    expect(keys).toHaveLength(4);
    expect(keys.every((key) => key.startsWith('studio/references/'))).toBe(true);

    writer.answer(three());
    const response = await call('/generations', {
      subject: { kind: 'word', wordId: 'uk-missing', lemma: 'осінь' },
      references: [imageRef, videoRef],
    });
    expect(response.status).toBe(201);
    expect(writer.asks[0]?.images.map((i) => i.mime)).toEqual([
      'image/png',
      'image/jpeg',
      'image/jpeg',
      'image/jpeg',
    ]);
    expect([...(writer.asks[0]?.images[0]?.data ?? [])]).toEqual([...PNG]);
  });

  it('refuses a file that is not an image, too many frames, and a missing file', async () => {
    const { backend, upload } = await studio();
    const text = new File([new TextEncoder().encode('hello')], 'a.png', { type: 'image/png' });
    expect((await upload(imageForm(text))).status).toBe(415);
    expect((await upload(videoForm('довгий.mp4', MAX_VIDEO_FRAMES + 1))).status).toBe(400);
    expect((await upload(videoForm('нуль.mp4', 0))).status).toBe(400);
    const noFile = new FormData();
    noFile.set('kind', 'image');
    noFile.set('name', 'x.png');
    expect((await upload(noFile)).status).toBe(400);
    expect(backend.studioPorts.files.keys()).toEqual([]);
  });

  it('refuses an image over the size limit', async () => {
    const { upload } = await studio();
    const big = new Uint8Array(REFERENCE_BYTES + 1);
    big.set(PNG);
    const response = await upload(imageForm(new File([big], 'big.png', { type: 'image/png' })));
    expect(response.status).toBe(413);
  });
});

describe('reading and editing a Generation', () => {
  it('reads a stored Generation by its id, and 404 for one there is not', async () => {
    const { writer, generate, call } = await studio();
    writer.answer(three());
    const created = (await (await generate()).json()) as Generation;

    const response = await call(`/generations/${created.id}`);
    expect(response.status).toBe(200);
    expect(GenerationSchema.parse(await response.json())).toEqual(created);

    expect((await call(`/generations/${crypto.randomUUID()}`)).status).toBe(404);
    expect((await call('/generations/not-an-id')).status).toBe(404);
  });

  it('stores the owner’s edit of one Scenario, calls no model and keeps the others', async () => {
    const { writer, generate, call, put } = await studio();
    writer.answer(three());
    const created = (await (await generate()).json()) as WordGeneration;
    const edited = { ...created.scenarios[1], title: 'Мій варіант', caption: 'Свій підпис' };

    const response = await put(`/generations/${created.id}/scenarios/1`, edited);

    expect(response.status).toBe(200);
    const saved = GenerationSchema.parse(await response.json());
    if (saved.kind !== 'word') throw new Error('a word Generation became an idea');
    expect(saved.scenarios.map((s) => s.title)).toEqual(['Варіант 1', 'Мій варіант', 'Варіант 3']);
    expect(saved.scenarios[1]?.caption).toBe('Свій підпис');
    expect(writer.asks).toHaveLength(1);
    const read = GenerationSchema.parse(await (await call(`/generations/${created.id}`)).json());
    expect(read).toEqual(saved);
  });

  it('refuses an edit that is not a Scenario, and 404 for a Scenario there is not', async () => {
    const { writer, generate, put } = await studio();
    writer.answer(three());
    const { id, scenarios } = (await (await generate()).json()) as WordGeneration;
    const edit = scenarios[0];
    expect((await put(`/generations/${id}/scenarios/0`, { ...edit, title: '' })).status).toBe(400);
    expect((await put(`/generations/${id}/scenarios/3`, edit)).status).toBe(404);
    const other = crypto.randomUUID();
    expect((await put(`/generations/${other}/scenarios/0`, edit)).status).toBe(404);
  });
});

describe('a Generation a restart cut off', () => {
  it('fails at boot with the studio’s wording and leaves a finished one as it was', async () => {
    const { backend, writer, generate, call } = await studio();
    writer.answer(three());
    const kept = GenerationSchema.parse(await (await generate()).json());
    // The deploy stops the process mid-call: the row stays as POST /generations wrote it.
    const [cut] = await backend.database.db
      .insert(studioGenerations)
      .values({
        createdAt: NOON,
        request: kept.request,
        wordId: 'uk-missing',
        status: 'generating',
      })
      .returning();
    if (cut === undefined) throw new Error('the row was not stored');

    await settleCutOffWork(backend.database);

    const failed = GenerationSchema.parse(await (await call(`/generations/${cut.id}`)).json());
    expect(failed.status).toBe('failed');
    expect(failed.error).toBe('Claude не відповів. Спробуй ще раз за хвилину.');
    const untouched = GenerationSchema.parse(await (await call(`/generations/${kept.id}`)).json());
    expect(untouched).toEqual(kept);
  });
});

describe('the spend guards', () => {
  it('refuse past the day cap, tell the owner once, and open the next Kyiv day', async () => {
    const { writer, messenger, generate, caps } = await studio();
    await caps({ dailyGenerations: 1 });
    writer.answer(three());
    expect((await generate()).status).toBe(201);

    const refused = await generate();
    expect(refused.status).toBe(429);
    expect(((await refused.json()) as { code: string }).code).toBe('DAILY_LIMIT');
    expect((await generate()).status).toBe(429);
    expect(messenger.ownerMessages).toHaveLength(1);
    expect(messenger.ownerMessages[0]).toContain('ліміт дня');
    expect(writer.asks).toHaveLength(1);

    // 00:30 in Kyiv the next day.
    vi.setSystemTime(new Date('2026-11-29T22:30:00Z'));
    writer.answer(three());
    expect((await generate()).status).toBe(201);
  });

  it('refuse past the month budget, tell the owner once, and open the next month', async () => {
    const { writer, messenger, generate, call, caps, spend } = await studio();
    await caps({ monthlyUsd: 0.05 });
    writer.answer(three());
    const { id } = (await (await generate()).json()) as Generation;
    expect((await spend()).monthUsd).toBeGreaterThanOrEqual(0.05);

    const refused = await generate();
    expect(refused.status).toBe(429);
    expect(((await refused.json()) as { code: string }).code).toBe('MONTHLY_BUDGET');
    const rewrite = await call(`/generations/${id}/scenarios/0/rewrite`, { instruction: 'Ще' });
    expect(rewrite.status).toBe(429);
    expect(messenger.ownerMessages).toHaveLength(1);
    expect(messenger.ownerMessages[0]).toContain('бюджет місяця');

    vi.setSystemTime(new Date('2026-12-01T08:00:00Z'));
    expect((await spend()).monthUsd).toBe(0);
    writer.answer(three());
    expect((await generate()).status).toBe(201);
  });
});

describe('the style prompt', () => {
  it('holds the copywriter agent’s voice word for word', () => {
    const agent = readFileSync(
      fileURLToPath(new URL('../../../../../.claude/agents/copywriter.md', import.meta.url)),
      'utf8',
    );
    const voice = agent.split('## The voice')[1]?.split('\n## ')[0] ?? '';
    const rules = [...voice.matchAll(/^\d+\. (.+)$/gm)].map((match) => match[1]);
    expect(rules).toEqual([...VOICE_RULES]);
    expect(agent).toContain(VIDEO_SCRIPT_RULE);
  });

  it('tells the model the render never shows owner media and where such a video is made', () => {
    const limits = STYLE_PROMPT.split('## What the render cannot do')[1]?.split('\n## ')[0] ?? '';
    expect(limits).toContain('No owner photo or video ever appears in a Scenario');
    expect(limits).toContain('no split screen');
    expect(limits).toContain('«Логотип»');
    expect(limits).toContain('«AI-відео»');
    expect(limits).toMatch(/start `check` by saying so/);
  });
});
