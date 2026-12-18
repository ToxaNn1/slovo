import { FreestyleRequestSchema } from '@slovo/contracts/studio';
import { systemClock } from '@slovo/server-core';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest';

import { createDatabase } from '../../database/database';
import {
  studioFreestyles,
  studioModelCalls,
  studioRenders,
  studioSettings,
} from '../../database/schema';
import { silentLogger, testDatabaseUrl } from '../../test-support';
import { createStudioLimits } from '../limits/studio-limits';
import { createModelSteps } from '../model-step';
import { createFakeStudioPorts } from '../studio-fakes';
import { freestyleCaption } from './caption';

const PROMPT = 'коло котиться';
const USAGE = { input: 1500, output: 500, cacheRead: 0, cacheWrite: 0 };
const ANSWER = {
  hook: 'Що таке «пра́щур» і чому він тут ні до чого?',
  words: [
    { word: 'пращур', meaning: 'далекий предок' },
    { word: 'нащадок', meaning: 'той, хто походить від когось' },
  ],
  question: 'Хто з ваших пращурів жив найдалі звідси?',
  action: 'Збережи, щоб не забути.',
  tags: ['#Пращур', 'предки', 'родовід', "пам'ять", 'історія', '#FYP', 'рек', 'сімя', 'рід'],
  instagram: ['пращур', 'родовід'],
  telegram: 'предки',
};
const CAPTION = [
  'Що таке «пращур» і чому він тут ні до чого?',
  'пращур — далекий предок\nнащадок — той, хто походить від когось',
  'Хто з ваших пращурів жив найдалі звідси?\nЗбережи, щоб не забути.',
  'SLOVO — безкоштовний застосунок рідкісних українських слів. Скоро в App Store.',
  'TikTok / YouTube:\n#українськамова #рідкісніслова #slovoapp #пращур #предки #родовід #память #історія #сімя #рід',
  'Instagram (5):\n#українськамова #рідкісніслова #slovoapp #пращур #родовід',
  'Telegram-канал:\n#слово #предки',
].join('\n\n');

/** The caption over a database and a fake model, with one free-style video to caption. */
async function captioning() {
  const database = createDatabase(testDatabaseUrl(), silentLogger);
  onTestFinished(() => database.close());
  const fakes = createFakeStudioPorts();
  const limits = createStudioLimits({
    database,
    clock: systemClock,
    messenger: fakes.messenger,
  });
  const steps = createModelSteps({ database, clock: systemClock, writer: fakes.writer, limits });
  const [row] = await database.db
    .insert(studioFreestyles)
    .values({
      createdAt: new Date(),
      request: FreestyleRequestSchema.parse({ prompt: PROMPT, seconds: 8 }),
      status: 'ready',
      module: 'function Video({ h }) { return h("svg", {}); }',
      version: 1,
    })
    .returning();
  if (row === undefined) throw new Error('no free-style video');

  const caption = async () => {
    const [found] = await database.db
      .select({ caption: studioFreestyles.caption })
      .from(studioFreestyles)
      .where(eq(studioFreestyles.id, row.id));
    return freestyleCaption(
      { database, steps },
      { id: row.id, prompt: PROMPT, caption: found?.caption ?? null },
    );
  };
  const videoCost = async () => {
    const [found] = await database.db
      .select({ costUsd: studioFreestyles.costUsd })
      .from(studioFreestyles)
      .where(eq(studioFreestyles.id, row.id));
    return found?.costUsd;
  };
  return { database, writer: fakes.writer, messenger: fakes.messenger, limits, caption, videoCost };
}

beforeEach(async () => {
  const database = createDatabase(testDatabaseUrl(), silentLogger);
  await database.db.delete(studioRenders);
  await database.db.delete(studioModelCalls);
  await database.db.delete(studioFreestyles);
  await database.db.delete(studioSettings);
  await database.close();
});

describe("the caption of a free-style video's group post", () => {
  it('is written by the model from the prompt, ready to copy', async () => {
    const s = await captioning();
    s.writer.answer({ text: JSON.stringify(ANSWER), usage: USAGE });

    expect(await s.caption()).toBe(CAPTION);
    expect(s.writer.asks).toHaveLength(1);
    expect(s.writer.asks[0]?.prompt).toContain(PROMPT);
  });

  it('counts the call toward the month, not toward the day of generations', async () => {
    const s = await captioning();
    s.writer.answer({ text: JSON.stringify(ANSWER), usage: USAGE });
    await s.caption();

    const calls = await s.database.db.select().from(studioModelCalls);
    expect(calls).toMatchObject([{ kind: 'caption', inputTokens: 1500, outputTokens: 500 }]);
    const spend = await s.limits.spend();
    expect(spend.monthUsd).toBeGreaterThan(0);
    expect(spend.generationsToday).toBe(0);
    expect(await s.videoCost()).toBe(spend.monthUsd);
  });

  it('is written past the day cap of generations: only the month guards it', async () => {
    const s = await captioning();
    await s.database.db.insert(studioSettings).values({ id: 1, dailyGenerations: 0 });
    s.writer.answer({ text: JSON.stringify(ANSWER), usage: USAGE });

    expect(await s.caption()).toBe(CAPTION);
  });

  it('is written once and kept on the video', async () => {
    const s = await captioning();
    s.writer.answer({ text: JSON.stringify(ANSWER), usage: USAGE });
    await s.caption();

    expect(await s.caption()).toBe(CAPTION);
    expect(s.writer.asks).toHaveLength(1);
  });

  it('asks once more for an answer it cannot take, then gives none', async () => {
    const s = await captioning();
    s.writer.answer({ text: JSON.stringify({ ...ANSWER, hook: 'д'.repeat(81) }), usage: USAGE });
    s.writer.answer({ text: 'not json', usage: USAGE });

    expect(await s.caption()).toBeUndefined();
    expect(s.writer.asks).toHaveLength(2);
    expect(s.writer.asks[1]?.prompt).toContain('80');
    const calls = await s.database.db.select().from(studioModelCalls);
    expect(calls).toMatchObject([{ kind: 'caption', inputTokens: 3000, outputTokens: 1000 }]);
    expect(await s.videoCost()).toBe((await s.limits.spend()).monthUsd);
  });

  it('gives none when the model call fails', async () => {
    const s = await captioning();
    s.writer.answer(new Error('Anthropic is down'));

    expect(await s.caption()).toBeUndefined();
  });

  it('asks nothing once the month budget is spent', async () => {
    const s = await captioning();
    await s.database.db.insert(studioSettings).values({ id: 1, monthlyUsd: 0 });
    s.writer.answer({ text: JSON.stringify(ANSWER), usage: USAGE });

    expect(await s.caption()).toBeUndefined();
    expect(s.writer.asks).toEqual([]);
    expect(s.messenger.ownerMessages).toHaveLength(1);
  });
});
