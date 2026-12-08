import {
  BROWSER_FALLBACK_AFTER_SECONDS,
  FreestyleRequestSchema,
  GroupPostResultSchema,
  RENDER_MAX_SECONDS,
  STUDIO_RENDER_SECRET_HEADER,
  type FreestyleRender,
  type RenderCallback,
  type Size,
} from '@slovo/contracts/studio';
import { systemClock } from '@slovo/server-core';
import { Hono } from 'hono';
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest';

import { createDatabase } from '../../database/database';
import {
  studioFreestyles,
  studioGenerations,
  studioModelCalls,
  studioOwnerAlerts,
  studioRenders,
  studioSettings,
} from '../../database/schema';
import { passTime, silentLogger, testDatabaseUrl } from '../../test-support';
import { createLimitSettings, createStudioLimits } from '../limits/studio-limits';
import { createFakeStudioPorts, type FakeStudioPorts } from '../studio-fakes';
import type { StudioPorts } from '../studio-ports';
import { createRenderQueue, DEFAULT_RENDER_SECONDS, RENDER_ERRORS } from './render-queue';
import { renderCallbackRoute, renderRoutes } from './render-routes';

const SECRET = 'a-test-studio-render-secret';
const CALLBACK_URL = 'https://studio.slovo.test/api/render-callback';
const HISTORY = 'https://studio.slovo.test/history';
const MINUTE = 60_000;
const PROMPT = 'коло котиться';
const MODULE = 'function Video({ h }) { return h("svg", {}); }';

/** The studio's Render queue and routes over a database and fake ports, as the studio mounts them. */
function studio(
  change: (ports: FakeStudioPorts) => Partial<StudioPorts> = () => ({}),
  freestyleRuntime = 'runtime-a',
) {
  const database = createDatabase(testDatabaseUrl(), silentLogger);
  onTestFinished(() => database.close());
  const fakes = createFakeStudioPorts();
  const ports = { ...fakes, ...change(fakes) };
  const limits = createStudioLimits({ database, clock: systemClock, messenger: ports.messenger });
  const settings = createLimitSettings(database);
  const queue = createRenderQueue({
    database,
    clock: systemClock,
    ports,
    limits,
    callbackUrl: CALLBACK_URL,
    studioUrl: (path) => `https://studio.slovo.test${path}`,
    freestyleRuntime,
  });
  const api = new Hono()
    .route('/', renderRoutes(queue))
    .route('/', renderCallbackRoute(queue, SECRET));

  /** A ready free-style video to render. */
  async function freestyle(version = 1): Promise<string> {
    const [row] = await database.db
      .insert(studioFreestyles)
      .values({
        createdAt: new Date(),
        request: FreestyleRequestSchema.parse({ prompt: PROMPT, seconds: 8 }),
        status: 'ready',
        module: MODULE,
        version,
      })
      .returning({ id: studioFreestyles.id });
    if (row === undefined) throw new Error('no free-style video');
    return row.id;
  }

  async function ask(freestyleId: string, size: Size = '9:16') {
    const made = await queue.renders.freestyle.request({ freestyleId }, size);
    if (!made.ok) throw new Error('refused');
    return { created: made.created, render: made.render };
  }

  async function render(id: string): Promise<FreestyleRender> {
    const found = await queue.renders.freestyle.get(id);
    if (found === undefined) throw new Error(`no Render ${id}`);
    return found;
  }

  const report = (callback: RenderCallback, secret = SECRET) =>
    api.request('/render-callback', {
      method: 'POST',
      headers: { 'content-type': 'application/json', [STUDIO_RENDER_SECRET_HEADER]: secret },
      body: JSON.stringify(callback),
    });

  const done = (renderId: string, seconds = 5.5) =>
    report({ renderId, outcome: { status: 'done', seconds, bytes: 1234 } });
  const failed = (renderId: string) =>
    report({ renderId, outcome: { status: 'failed', error: 'chrome crashed' } });

  return {
    api,
    queue,
    limits,
    settings,
    fakes,
    database,
    freestyle,
    ask,
    render,
    report,
    done,
    failed,
  };
}

beforeEach(async () => {
  const database = createDatabase(testDatabaseUrl(), silentLogger);
  await database.db.delete(studioRenders);
  await database.db.delete(studioModelCalls);
  await database.db.delete(studioGenerations);
  await database.db.delete(studioFreestyles);
  await database.db.delete(studioSettings);
  await database.db.delete(studioOwnerAlerts);
  await database.close();
});

describe('asking for a Render', () => {
  it('starts it on studio-render at once when the queue is empty', async () => {
    const s = studio();
    const freestyleId = await s.freestyle();
    const { created, render } = await s.ask(freestyleId, '1:1');
    expect(created).toBe(true);
    expect(render).toMatchObject({ freestyleId, size: '1:1' });
    expect(render.state).toEqual({
      status: 'rendering',
      progress: 0,
      etaSeconds: DEFAULT_RENDER_SECONDS,
    });
    expect(s.fakes.renderer.jobs).toMatchObject([
      {
        renderId: render.id,
        freestyle: { module: MODULE, seconds: 8, size: '1:1' },
        uploadUrl: `https://r2.studio.test/put/studio/renders/${render.id}.mp4`,
        callbackUrl: CALLBACK_URL,
      },
    ]);
  });

  it('renders one at a time and tells each queued Render its place', async () => {
    const s = studio();
    const first = await s.ask(await s.freestyle());
    passTime(1);
    const second = await s.ask(await s.freestyle());
    passTime(1);
    const third = await s.ask(await s.freestyle());
    expect(s.fakes.renderer.jobs.map((job) => job.renderId)).toEqual([first.render.id]);
    expect(second.render.state).toMatchObject({ status: 'queued', position: 1 });
    expect(third.render.state).toMatchObject({ status: 'queued', position: 2 });

    expect((await s.done(first.render.id)).status).toBe(204);
    expect(s.fakes.renderer.jobs.map((job) => job.renderId)).toEqual([
      first.render.id,
      second.render.id,
    ]);
    expect((await s.render(third.render.id)).state).toMatchObject({
      status: 'queued',
      position: 1,
    });
  });

  it('counts the ETA from the logged durations', async () => {
    const s = studio();
    const first = await s.ask(await s.freestyle());
    passTime(2 * MINUTE);
    await s.done(first.render.id);

    const second = await s.ask(await s.freestyle());
    passTime(1);
    const third = await s.ask(await s.freestyle());
    passTime(30_000 - 1);
    expect((await s.render(second.render.id)).state).toEqual({
      status: 'rendering',
      progress: 0,
      etaSeconds: 90,
    });
    expect((await s.render(third.render.id)).state).toEqual({
      status: 'queued',
      position: 1,
      etaSeconds: 90 + 120,
    });
  });

  it('shows the progress studio-render reports, and the video once done', async () => {
    const s = studio();
    const { render } = await s.ask(await s.freestyle());
    await s.report({ renderId: render.id, outcome: { status: 'progress', progress: 0.4 } });
    expect((await s.render(render.id)).state).toMatchObject({ status: 'rendering', progress: 0.4 });
    passTime(MINUTE);
    await s.fakes.files.put(`studio/renders/${render.id}.mp4`, {
      bytes: new Uint8Array([1]),
      mime: 'video/mp4',
    });
    await s.done(render.id, 5.5);
    expect((await s.render(render.id)).state).toEqual({
      status: 'done',
      by: 'server',
      url: `https://r2.studio.test/get/studio/renders/${render.id}.mp4`,
      seconds: 5.5,
      group: 'sent',
    });
  });

  it('logs every Render with its duration and result', async () => {
    const s = studio();
    const { render } = await s.ask(await s.freestyle());
    passTime(3 * MINUTE);
    await s.done(render.id);
    const [row] = await s.database.db.select().from(studioRenders);
    expect(row).toMatchObject({
      status: 'done',
      renderer: 'server',
      attempts: 1,
      durationMs: 3 * MINUTE,
      videoBytes: 1234,
      videoKey: `studio/renders/${render.id}.mp4`,
    });
    expect((await s.limits.spend()).serverMinutesMonth).toBe(3);
  });
});

describe('the guards of the server render', () => {
  it('tries a render past 10 minutes once more, then fails it to the browser and tells the owner', async () => {
    const s = studio();
    const { render } = await s.ask(await s.freestyle());
    passTime(10 * MINUTE + 1);
    expect((await s.render(render.id)).state).toMatchObject({ status: 'rendering' });
    expect(s.fakes.renderer.jobs).toHaveLength(2);
    expect(s.fakes.messenger.ownerMessages).toEqual([]);

    passTime(10 * MINUTE + 1);
    const state = (await s.render(render.id)).state;
    expect(state.status).toBe('failed');
    expect(state.status === 'failed' && state.error).toContain(RENDER_ERRORS.timeout);
    expect(s.fakes.messenger.ownerMessages).toHaveLength(1);
    const [row] = await s.database.db.select().from(studioRenders);
    expect(row).toMatchObject({ attempts: 2, durationMs: 2 * (10 * MINUTE + 1) });
  });

  it('retries once when studio-render reports a failure or does not take the job', async () => {
    const s = studio();
    const { render } = await s.ask(await s.freestyle());
    await s.failed(render.id);
    expect(s.fakes.renderer.jobs).toHaveLength(2);
    await s.failed(render.id);
    expect((await s.render(render.id)).state).toMatchObject({ status: 'failed' });

    // The failure left queued is the next job's: the service does not take it, so it is tried again.
    s.fakes.renderer.failNext();
    const next = await s.ask(await s.freestyle());
    expect(next.render.state).toMatchObject({ status: 'rendering' });
    expect(s.fakes.renderer.jobs.map((job) => job.renderId)).toEqual([
      render.id,
      render.id,
      next.render.id,
    ]);
    const [, row] = await s.database.db
      .select()
      .from(studioRenders)
      .orderBy(studioRenders.createdAt);
    expect(row?.attempts).toBe(2);
  });

  it('turns the server render off after 3 failed Renders in a row, until the admin turns it on', async () => {
    const s = studio();
    const freestyleId = await s.freestyle();
    for (const size of ['9:16', '4:5', '16:9'] as const) {
      const { render } = await s.ask(freestyleId, size);
      await s.failed(render.id);
      await s.failed(render.id);
    }
    expect(await s.settings.state()).toMatchObject({ serverRender: false, failuresInRow: 3 });
    // Three failed Renders are one message a day, and the lock is its own.
    expect(s.fakes.messenger.ownerMessages).toHaveLength(2);
    expect(s.fakes.messenger.ownerMessages[0]).toContain('рендер не вдався');
    expect(s.fakes.messenger.ownerMessages[1]).toContain('вимкнено');

    const jobs = s.fakes.renderer.jobs.length;
    const refused = await s.ask(freestyleId, '1:1');
    expect(refused.render.state).toEqual({ status: 'failed', error: RENDER_ERRORS.off });
    expect(s.fakes.renderer.jobs).toHaveLength(jobs);

    await s.settings.enableServerRender();
    const again = await s.ask(freestyleId, '1:1');
    expect(again.render.state).toMatchObject({ status: 'rendering' });
  });

  it('sends every Render to the browser once 300 server minutes of the month are spent', async () => {
    const s = studio();
    const spentOn = await s.freestyle();
    const lastMonth = new Date(Date.now() - 40 * 24 * 60 * MINUTE);
    await s.database.db.insert(studioRenders).values([
      {
        freestyleId: spentOn,
        size: '1:1',
        revision: 'version 1 runtime runtime-a',
        createdAt: lastMonth,
        status: 'done',
        renderer: 'server',
        finishedAt: lastMonth,
        durationMs: 300 * MINUTE,
      },
      {
        freestyleId: spentOn,
        size: '4:5',
        revision: 'version 1 runtime runtime-a',
        createdAt: new Date(),
        status: 'done',
        renderer: 'server',
        finishedAt: new Date(),
        durationMs: 299 * MINUTE,
      },
    ]);
    const { render } = await s.ask(await s.freestyle());
    expect(render.state).toMatchObject({ status: 'rendering' });
    passTime(MINUTE);
    await s.done(render.id);
    expect(s.fakes.messenger.ownerMessages).toEqual([expect.stringContaining('300 з 300 хв')]);

    const capped = await s.ask(await s.freestyle());
    expect(capped.render.state).toEqual({ status: 'failed', error: RENDER_ERRORS.cap });
    expect(s.fakes.renderer.jobs).toHaveLength(1);
  });

  it('sends every Render to the browser while no studio-render is set', async () => {
    const s = studio(() => ({ renderer: undefined }));
    const { render } = await s.ask(await s.freestyle());
    expect(render.state).toEqual({ status: 'failed', error: RENDER_ERRORS.off });
  });

  it('takes no report without the shared secret, nor a report it cannot read', async () => {
    const s = studio();
    const { render } = await s.ask(await s.freestyle());
    const forged = await s.report(
      { renderId: render.id, outcome: { status: 'done', seconds: 1, bytes: 1 } },
      'a-wrong-secret-of-the-same-length',
    );
    expect(forged.status).toBe(401);
    const unread = await s.api.request('/render-callback', {
      method: 'POST',
      headers: { 'content-type': 'application/json', [STUDIO_RENDER_SECRET_HEADER]: SECRET },
      body: JSON.stringify({ renderId: render.id, outcome: { status: 'won' } }),
    });
    expect(unread.status).toBe(400);
    expect((await s.render(render.id)).state).toMatchObject({ status: 'rendering' });
  });

  it('drops a late report on a Render that already ended', async () => {
    const s = studio();
    const { render } = await s.ask(await s.freestyle());
    await s.done(render.id, 5.5);
    expect((await s.failed(render.id)).status).toBe(204);
    expect((await s.render(render.id)).state).toMatchObject({ status: 'done', by: 'server' });
  });
});

describe('the browser fallback', () => {
  it('offers the browser render before the server gives a render up', () => {
    expect(BROWSER_FALLBACK_AFTER_SECONDS).toBeGreaterThan(0);
    expect(BROWSER_FALLBACK_AFTER_SECONDS).toBeLessThan(RENDER_MAX_SECONDS);
  });

  const mp4 = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]);

  it('keeps the MP4 the browser made, labelled as made in the browser', async () => {
    const s = studio(() => ({ renderer: undefined }));
    const { render } = await s.ask(await s.freestyle());
    const kept = await s.queue.renders.freestyle.browserVideo(render.id, mp4);
    expect(kept?.state).toEqual({
      status: 'done',
      by: 'browser',
      url: `https://r2.studio.test/get/studio/renders/${render.id}.mp4`,
      seconds: 8,
      group: 'sent',
    });
    expect(await s.fakes.files.get(`studio/renders/${render.id}.mp4`)).toEqual({
      bytes: mp4,
      mime: 'video/mp4',
    });
    expect((await s.render(render.id)).state).toMatchObject({ by: 'browser' });
  });

  it('takes the browser video over a server render that runs too long, and moves the queue on', async () => {
    const s = studio();
    const slow = await s.ask(await s.freestyle());
    const next = await s.ask(await s.freestyle());
    passTime(5 * MINUTE);
    await s.queue.renders.freestyle.browserVideo(slow.render.id, mp4);
    expect((await s.render(next.render.id)).state).toMatchObject({ status: 'rendering' });
    await s.done(slow.render.id);
    expect((await s.render(slow.render.id)).state).toMatchObject({ status: 'done', by: 'browser' });
  });

  it('takes a video only for a Render that is there', async () => {
    const s = studio(() => ({ renderer: undefined }));
    expect(
      await s.queue.renders.freestyle.browserVideo('5f8e1a52-6b0d-4a3e-9d2c-0f0e5d0c9b11', mp4),
    ).toBeUndefined();
    expect(
      await s.fakes.files.get('studio/renders/5f8e1a52-6b0d-4a3e-9d2c-0f0e5d0c9b11.mp4'),
    ).toBeUndefined();
  });
});

describe('the group post of a finished Render', () => {
  const mp4 = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]);

  it('posts the video studio-render made to the group once, with the title, size and history link', async () => {
    const s = studio();
    const { render } = await s.ask(await s.freestyle(), '1:1');
    // studio-render uploads the MP4 to its URL before it reports done.
    await s.fakes.files.put(`studio/renders/${render.id}.mp4`, { bytes: mp4, mime: 'video/mp4' });

    expect((await s.done(render.id)).status).toBe(204);
    expect((await s.done(render.id)).status).toBe(204);

    expect(s.fakes.messenger.posts).toHaveLength(1);
    const [post] = s.fakes.messenger.posts;
    expect(post?.video).toEqual({ bytes: mp4, mime: 'video/mp4' });
    expect(post?.fileName).toBe('коло-котиться-1x1.mp4');
    expect(post?.text).toBe(`🎬 ${PROMPT}\n\nФормат: 1:1\n\nІсторія: ${HISTORY}`);
  });

  it('posts the MP4 the browser made too, and never a failed Render', async () => {
    const s = studio(() => ({ renderer: undefined }));
    const { render } = await s.ask(await s.freestyle());
    await s.queue.renders.freestyle.browserVideo(render.id, mp4);
    expect(s.fakes.messenger.posts.map((post) => post.video.bytes)).toEqual([mp4]);

    const failing = studio();
    const { render: broken } = await failing.ask(await failing.freestyle());
    await failing.failed(broken.id);
    expect(failing.fakes.messenger.posts).toEqual([]);
  });

  it('keeps the Render done when the post fails', async () => {
    const s = studio((fakes) => ({
      messenger: {
        ...fakes.messenger,
        postToGroup: () => Promise.reject(new Error('Telegram is down')),
      },
    }));
    const { render } = await s.ask(await s.freestyle());
    await s.fakes.files.put(`studio/renders/${render.id}.mp4`, { bytes: mp4, mime: 'video/mp4' });
    expect((await s.done(render.id)).status).toBe(204);
    expect((await s.render(render.id)).state).toMatchObject({
      status: 'done',
      by: 'server',
      group: 'failed',
    });
  });

  /** A done Render of a free-style video whose MP4 is in R2. */
  async function finished(s: ReturnType<typeof studio>) {
    const { render } = await s.ask(await s.freestyle());
    await s.fakes.files.put(`studio/renders/${render.id}.mp4`, { bytes: mp4, mime: 'video/mp4' });
    await s.done(render.id);
    return render.id;
  }

  it('records how the post ended: sent, failed when Telegram refused, off with no group', async () => {
    const sent = studio();
    expect((await sent.render(await finished(sent))).state).toMatchObject({ group: 'sent' });

    const refused = studio();
    refused.fakes.messenger.groupAnswers('failed');
    expect((await refused.render(await finished(refused))).state).toMatchObject({
      group: 'failed',
    });

    const off = studio();
    off.fakes.messenger.groupAnswers('off');
    expect((await off.render(await finished(off))).state).toMatchObject({ group: 'off' });
  });

  it('shows the post as pending while it is still on its way', async () => {
    // One promise made up front: the Render is pending before the post is
    // asked for, so a promise made inside `postToGroup` could miss its release.
    let release: (outcome: 'sent') => void = () => undefined;
    const onItsWay = new Promise<'sent'>((resolve) => {
      release = resolve;
    });
    const s = studio((fakes) => ({
      messenger: { ...fakes.messenger, postToGroup: () => onItsWay },
    }));
    const { render } = await s.ask(await s.freestyle());
    await s.fakes.files.put(`studio/renders/${render.id}.mp4`, { bytes: mp4, mime: 'video/mp4' });
    const reported = s.done(render.id);
    await expect
      .poll(async () => (await s.render(render.id)).state)
      .toMatchObject({ status: 'done', group: 'pending' });
    release('sent');
    await reported;
    expect((await s.render(render.id)).state).toMatchObject({ group: 'sent' });
  });

  it('posts a done Render again on «Надіслати ще раз» and records the outcome', async () => {
    const s = studio();
    s.fakes.messenger.groupAnswers('failed');
    const renderId = await finished(s);

    const again = await s.api.request(`/renders/${renderId}/group`, { method: 'POST' });
    expect(again.status).toBe(502);
    expect((await s.render(renderId)).state).toMatchObject({ group: 'failed' });

    s.fakes.messenger.groupAnswers('sent');
    const sent = await s.api.request(`/renders/${renderId}/group`, { method: 'POST' });
    expect(sent.status).toBe(200);
    expect(GroupPostResultSchema.parse(await sent.json())).toEqual({ group: 'sent' });
    expect((await s.render(renderId)).state).toMatchObject({ group: 'sent' });
    expect(s.fakes.messenger.posts).toHaveLength(3);
  });

  it('answers 409 with no group set and records it off', async () => {
    const s = studio();
    s.fakes.messenger.groupAnswers('failed');
    const renderId = await finished(s);
    s.fakes.messenger.groupAnswers('off');
    const off = await s.api.request(`/renders/${renderId}/group`, { method: 'POST' });
    expect(off.status).toBe(409);
    expect(await off.json()).toEqual({ code: 'NO_GROUP' });
    expect((await s.render(renderId)).state).toMatchObject({ group: 'off' });
  });

  it('refuses a Render that is not done with 409, and one that is not there with 404', async () => {
    const s = studio();
    const { render } = await s.ask(await s.freestyle());
    const early = await s.api.request(`/renders/${render.id}/group`, { method: 'POST' });
    expect(early.status).toBe(409);
    expect(await early.json()).toEqual({ code: 'NOT_DONE' });

    const none = await s.api.request('/renders/5f8e1a52-6b0d-4a3e-9d2c-0f0e5d0c9b11/group', {
      method: 'POST',
    });
    expect(none.status).toBe(404);
    expect((await s.api.request('/renders/nope/group', { method: 'POST' })).status).toBe(404);
    expect(s.fakes.messenger.posts).toEqual([]);
  });
});

describe("the caption of a free-style video's group post", () => {
  const mp4 = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]);
  const USAGE = { input: 1500, output: 500, cacheRead: 0, cacheWrite: 0 };
  const ANSWER = {
    hook: 'Що таке «пра\u0301щур» і чому він тут ні до чого?',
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

  async function finished(s: ReturnType<typeof studio>, freestyleId?: string) {
    const { render } = await s.ask(freestyleId ?? (await s.freestyle()));
    await s.fakes.files.put(`studio/renders/${render.id}.mp4`, { bytes: mp4, mime: 'video/mp4' });
    await s.done(render.id);
    return render.id;
  }

  it('posts the caption the model wrote from the prompt, ready to copy, with the size and history link', async () => {
    const s = studio();
    s.fakes.writer.answer({ text: JSON.stringify(ANSWER), usage: USAGE });
    await finished(s);

    expect(s.fakes.writer.asks).toHaveLength(1);
    expect(s.fakes.writer.asks[0]?.prompt).toContain(PROMPT);
    expect(s.fakes.messenger.posts.map((post) => post.text)).toEqual([
      `${CAPTION}\n\nФормат: 9:16\n\nІсторія: ${HISTORY}`,
    ]);
  });

  it('counts the call toward the month, not toward the day of generations', async () => {
    const s = studio();
    s.fakes.writer.answer({ text: JSON.stringify(ANSWER), usage: USAGE });
    await finished(s);

    const calls = await s.database.db.select().from(studioModelCalls);
    expect(calls).toMatchObject([{ kind: 'caption', inputTokens: 1500, outputTokens: 500 }]);
    const spend = await s.limits.spend();
    expect(spend.monthUsd).toBeGreaterThan(0);
    expect(spend.generationsToday).toBe(0);
  });

  it('writes the caption once and posts the same one again on «Надіслати ще раз»', async () => {
    const s = studio();
    s.fakes.writer.answer({ text: JSON.stringify(ANSWER), usage: USAGE });
    const renderId = await finished(s);
    await s.api.request(`/renders/${renderId}/group`, { method: 'POST' });

    expect(s.fakes.writer.asks).toHaveLength(1);
    const [first, again] = s.fakes.messenger.posts;
    expect(again?.text).toBe(first?.text);
    expect(again?.text).toContain(CAPTION);
  });

  it('asks once more for an answer it cannot take, then posts as before', async () => {
    const s = studio();
    const long = { ...ANSWER, hook: 'д'.repeat(81) };
    s.fakes.writer.answer({ text: JSON.stringify(long), usage: USAGE });
    s.fakes.writer.answer({ text: 'not json', usage: USAGE });
    await finished(s);

    expect(s.fakes.writer.asks).toHaveLength(2);
    expect(s.fakes.writer.asks[1]?.prompt).toContain('80');
    expect(s.fakes.messenger.posts.map((post) => post.text)).toEqual([
      `🎬 ${PROMPT}\n\nФормат: 9:16\n\nІсторія: ${HISTORY}`,
    ]);
    expect(await s.database.db.select().from(studioModelCalls)).toHaveLength(2);
  });

  it('never blocks the video: a failing model call posts as before', async () => {
    const s = studio();
    s.fakes.writer.answer(new Error('Anthropic is down'));
    const renderId = await finished(s);

    expect(s.fakes.messenger.posts.map((post) => post.text)).toEqual([
      `🎬 ${PROMPT}\n\nФормат: 9:16\n\nІсторія: ${HISTORY}`,
    ]);
    expect((await s.render(renderId)).state).toMatchObject({ group: 'sent' });
  });

  it('asks nothing once the month budget is spent', async () => {
    const s = studio();
    await s.database.db.insert(studioSettings).values({ id: 1, monthlyUsd: 0 });
    s.fakes.writer.answer({ text: JSON.stringify(ANSWER), usage: USAGE });
    await finished(s);

    expect(s.fakes.writer.asks).toEqual([]);
    expect(s.fakes.messenger.posts[0]?.text).toBe(
      `🎬 ${PROMPT}\n\nФормат: 9:16\n\nІсторія: ${HISTORY}`,
    );
  });

  it("keeps a Reading's own caption and asks nothing", async () => {
    const s = studio();
    const [row] = await s.database.db
      .insert(studioFreestyles)
      .values({
        createdAt: new Date(),
        request: FreestyleRequestSchema.parse({
          prompt: `${PROMPT}\nміж рядків`,
          seconds: 8,
          post: { caption: 'Підпис Читання', hashtags: ['слово'], emoji: [] },
        }),
        status: 'ready',
        module: MODULE,
        version: 1,
      })
      .returning({ id: studioFreestyles.id });
    await finished(s, row?.id);

    expect(s.fakes.writer.asks).toEqual([]);
    expect(s.fakes.messenger.posts[0]?.text).toContain('Підпис Читання\n\n#слово');
  });
});

describe('a free-style Render', () => {
  async function doneRender(s: ReturnType<typeof studio>, freestyleId: string) {
    const { render } = await s.ask(freestyleId);
    await s.done(render.id);
    return render.id;
  }

  it('hands back the done render of the same version on the same runtime build', async () => {
    const s = studio();
    const id = await s.freestyle();
    const first = await doneRender(s, id);

    const again = await s.queue.renders.freestyle.request({ freestyleId: id }, '9:16');

    expect(again).toMatchObject({ ok: true, created: false, render: { id: first } });
  });

  it('renders anew once a deploy changed the runtime build', async () => {
    const before = studio(() => ({}), 'runtime-a');
    const id = await before.freestyle();
    const old = await doneRender(before, id);

    const after = studio(() => ({}), 'runtime-b');
    const fresh = await after.queue.renders.freestyle.request({ freestyleId: id }, '9:16');

    expect(fresh).toMatchObject({ ok: true, created: true });
    if (fresh.ok) expect(fresh.render.id).not.toBe(old);
    expect(after.fakes.renderer.jobs).toHaveLength(1);
  });
});
