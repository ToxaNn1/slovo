import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { STUDIO_WRITE_HEADER, type Generation, type Spend } from '@slovo/contracts/studio';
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
import { studio as studioOf } from '../auth/studio-test-support';
import type { TokenUsage } from '../studio-ports';
import { referenceFrameKey } from './generation-routes';
import { costUsd } from './pricing';
import { STYLE_PROMPT, VIDEO_SCRIPT_RULE, VOICE_RULES } from './style-prompt';

const STUDIO = 'https://studio.slovoapp.org';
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
  // Every route after the studio's door needs a signed-in device.
  const cookie = await studioOf(backend).device();
  const call = (path: string, body?: unknown) =>
    backend.send(
      new Request(`${STUDIO}/api${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { 'content-type': 'application/json', [STUDIO_WRITE_HEADER]: '1', cookie },
        body: body === undefined ? null : JSON.stringify(body),
      }),
    );
  const generate = (text = 'слово про осінь') =>
    call('/generations', { subject: { kind: 'idea', text } });
  const spend = async () => (await (await call('/spend')).json()) as Spend;
  const caps = (values: { dailyGenerations?: number; monthlyUsd?: number }) =>
    backend.database.db.insert(studioSettings).values({ id: 1, ...values });
  return { backend, writer, messenger, call, generate, spend, caps };
}

describe('a Generation', () => {
  it('stores 3 Scenarios from the model and logs what they cost', async () => {
    const { writer, generate, spend } = await studio();
    writer.answer(three());

    const response = await generate('слово про осінь');

    expect(response.status).toBe(201);
    const generation = (await response.json()) as Generation;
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
    expect(writer.asks[0]?.prompt).toContain('слово про осінь');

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
      subject: { kind: 'idea', text: 'осінь' },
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
    const generation = (await response.json()) as Generation;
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
});
