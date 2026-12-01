import {
  FreestyleRequestSchema,
  GenerationRequestSchema,
  GroupPostResultSchema,
  normScenario,
  RenderSchema,
  STUDIO_RENDER_SECRET_HEADER,
  type Render,
  type RenderCallback,
} from '@slovo/contracts/studio';
import { systemClock } from '@slovo/server-core';
import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest';

import { createDatabase } from '../../database/database';
import {
  studioFreestyles,
  studioGenerations,
  studioOwnerAlerts,
  studioRenders,
  studioSettings,
} from '../../database/schema';
import { passTime, silentLogger, testDatabaseUrl } from '../../test-support';
import { createFakeStudioPorts, type FakeStudioPorts } from '../studio-fakes';
import type { StudioPorts } from '../studio-ports';
import { createStudioOwnerAlerts } from '../telegram/owner-alerts';
import { createRenderQueue, DEFAULT_RENDER_SECONDS, RENDER_ERRORS } from './render-queue';
import { renderCallbackRoute, renderRoutes } from './render-routes';

const SECRET = 'a-test-studio-render-secret';
const CALLBACK_URL = 'https://studio.slovo.test/api/render-callback';
const HISTORY = 'https://studio.slovo.test/generations/';
const MINUTE = 60_000;

const scenario = (title: string) =>
  normScenario({
    title,
    scenes: [
      { type: 'shout', text: 'ЛАБАРДАН', dur: 2.5 },
      { type: 'end', dur: 3 },
    ],
  });

/** The studio API's Renders over a database and fake ports, as the studio mounts them. */
function studio(
  change: (ports: FakeStudioPorts) => Partial<StudioPorts> = () => ({}),
  freestyleRuntime = 'runtime-a',
) {
  const database = createDatabase(testDatabaseUrl(), silentLogger);
  onTestFinished(() => database.close());
  const fakes = createFakeStudioPorts();
  const ports = { ...fakes, ...change(fakes) };
  const queue = createRenderQueue({
    database,
    clock: systemClock,
    ports,
    alerts: createStudioOwnerAlerts({
      database,
      messenger: ports.messenger,
      now: () => systemClock.now(),
    }),
    callbackUrl: CALLBACK_URL,
    studioUrl: (path) => `https://studio.slovo.test${path}`,
    freestyleRuntime,
  });
  const api = new Hono()
    .route('/', renderRoutes(queue))
    .route('/', renderCallbackRoute(queue, SECRET));
  const json = (method: string, path: string, body?: unknown) =>
    api.request(path, {
      method,
      headers: { 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  async function generation(status = 'ready', count = 3): Promise<string> {
    const [row] = await database.db
      .insert(studioGenerations)
      .values({
        createdAt: new Date(),
        request: GenerationRequestSchema.parse({ subject: { kind: 'idea', text: 'лабардан' } }),
        status,
        scenarios: Array.from({ length: count }, (_, i) => scenario(`Сценарій ${String(i)}`)),
      })
      .returning({ id: studioGenerations.id });
    if (row === undefined) throw new Error('no generation');
    return row.id;
  }

  async function ask(generationId: string, body: unknown = { scenario: 0 }) {
    const response = await json('POST', `/generations/${generationId}/renders`, body);
    return { status: response.status, render: RenderSchema.parse(await response.json()) };
  }

  async function render(id: string): Promise<Render> {
    const response = await api.request(`/renders/${id}`);
    expect(response.status).toBe(200);
    return RenderSchema.parse(await response.json());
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

  async function settings() {
    const [row] = await database.db.select().from(studioSettings);
    return row;
  }

  return {
    api,
    json,
    queue,
    fakes,
    database,
    generation,
    ask,
    render,
    report,
    done,
    failed,
    settings,
  };
}

beforeEach(async () => {
  const database = createDatabase(testDatabaseUrl(), silentLogger);
  await database.db.delete(studioRenders);
  await database.db.delete(studioGenerations);
  await database.db.delete(studioFreestyles);
  await database.db.delete(studioSettings);
  await database.db.delete(studioOwnerAlerts);
  await database.close();
});

describe('asking for a Render', () => {
  it('starts it on studio-render at once when the queue is empty', async () => {
    const s = studio();
    const generationId = await s.generation();
    const { status, render } = await s.ask(generationId, { scenario: 1 });
    expect(status).toBe(201);
    expect(render).toMatchObject({ generationId, scenario: 1, size: '9:16' });
    expect(render.state).toEqual({
      status: 'rendering',
      progress: 0,
      etaSeconds: DEFAULT_RENDER_SECONDS,
    });
    expect(s.fakes.renderer.jobs).toEqual([
      {
        renderId: render.id,
        scenario: scenario('Сценарій 1'),
        size: '9:16',
        music: null,
        uploadUrl: `https://r2.studio.test/put/studio/renders/${render.id}.mp4`,
        callbackUrl: CALLBACK_URL,
      },
    ]);
  });

  it('renders one at a time and tells each queued Render its place', async () => {
    const s = studio();
    const generationId = await s.generation();
    const first = await s.ask(generationId, { scenario: 0 });
    passTime(1);
    const second = await s.ask(generationId, { scenario: 1 });
    passTime(1);
    const third = await s.ask(generationId, { scenario: 2 });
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
    const generationId = await s.generation();
    const first = await s.ask(generationId, { scenario: 0 });
    passTime(2 * MINUTE);
    await s.done(first.render.id);

    const second = await s.ask(generationId, { scenario: 1 });
    passTime(1);
    const third = await s.ask(generationId, { scenario: 2 });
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
    const generationId = await s.generation();
    const { render } = await s.ask(generationId);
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
    const generationId = await s.generation();
    const { render } = await s.ask(generationId);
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
    expect(await s.queue.serverMinutesMonth()).toBe(3);
  });

  it('renders the stored Scenario in another size without calling the model', async () => {
    const s = studio();
    const generationId = await s.generation();
    const square = await s.ask(generationId, { scenario: 2, size: '1:1' });
    await s.done(square.render.id);
    const wide = await s.ask(generationId, { scenario: 2, size: '16:9' });
    expect(wide.status).toBe(201);
    expect(s.fakes.renderer.jobs[1]).toMatchObject({
      size: '16:9',
      scenario: scenario('Сценарій 2'),
    });
    expect(s.fakes.writer.asks).toEqual([]);
  });

  it('answers the Render already asked for in the same size', async () => {
    const s = studio();
    const generationId = await s.generation();
    const first = await s.ask(generationId, { scenario: 0, size: '4:5' });
    const again = await s.ask(generationId, { scenario: 0, size: '4:5' });
    expect(again.status).toBe(200);
    expect(again.render.id).toBe(first.render.id);
    expect(s.fakes.renderer.jobs).toHaveLength(1);
  });

  it('renders a Scenario anew once the owner changed it, not the video of the old one', async () => {
    const s = studio();
    const generationId = await s.generation();
    const first = await s.ask(generationId, { scenario: 0, size: '9:16' });
    await s.done(first.render.id);
    const edited = scenario('Сценарій 0, змінений');
    await s.database.db
      .update(studioGenerations)
      .set({ scenarios: [edited, scenario('Сценарій 1'), scenario('Сценарій 2')] })
      .where(eq(studioGenerations.id, generationId));

    const again = await s.ask(generationId, { scenario: 0, size: '9:16' });

    expect(again.status).toBe(201);
    expect(again.render.id).not.toBe(first.render.id);
    expect(s.fakes.renderer.jobs.at(-1)).toMatchObject({ scenario: edited });
    // The same Scenario again is the new Render.
    expect((await s.ask(generationId, { scenario: 0, size: '9:16' })).render.id).toBe(
      again.render.id,
    );
  });

  it('refuses a Generation that is not there or not ready, and a Scenario it does not have', async () => {
    const s = studio();
    const ready = await s.generation('ready', 2);
    const generating = await s.generation('generating', 0);
    for (const [id, body] of [
      ['5f8e1a52-6b0d-4a3e-9d2c-0f0e5d0c9b11', { scenario: 0 }],
      [generating, { scenario: 0 }],
      [ready, { scenario: 2 }],
    ] as const) {
      const response = await s.json('POST', `/generations/${id}/renders`, body);
      expect(response.status, id).toBe(404);
    }
    expect(
      (await s.json('POST', `/generations/${ready}/renders`, { scenario: 0, size: '2:1' })).status,
    ).toBe(400);
    expect((await s.api.request('/renders/not-an-id')).status).toBe(404);
    expect(s.fakes.renderer.jobs).toEqual([]);
  });
});

describe('the guards of the server render', () => {
  it('tries a render past 10 minutes once more, then fails it to the browser and tells the owner', async () => {
    const s = studio();
    const generationId = await s.generation();
    const { render } = await s.ask(generationId);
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
    const generationId = await s.generation();
    const { render } = await s.ask(generationId);
    await s.failed(render.id);
    expect(s.fakes.renderer.jobs).toHaveLength(2);
    await s.failed(render.id);
    expect((await s.render(render.id)).state).toMatchObject({ status: 'failed' });

    // The failure left queued is the next job's: the service does not take it, so it is tried again.
    s.fakes.renderer.failNext();
    const next = await s.ask(generationId, { scenario: 1 });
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
    const generationId = await s.generation();
    for (const scenarioIndex of [0, 1, 2]) {
      const { render } = await s.ask(generationId, { scenario: scenarioIndex });
      await s.failed(render.id);
      await s.failed(render.id);
    }
    expect(await s.queue.serverRender()).toEqual({ serverRender: false, failuresInRow: 3 });
    // Three failed Renders are one message a day, and the lock is its own.
    expect(s.fakes.messenger.ownerMessages).toHaveLength(2);
    expect(s.fakes.messenger.ownerMessages[0]).toContain('рендер не вдався');
    expect(s.fakes.messenger.ownerMessages[1]).toContain('вимкнено');

    const jobs = s.fakes.renderer.jobs.length;
    const refused = await s.ask(generationId, { scenario: 0, size: '1:1' });
    expect(refused.render.state).toEqual({ status: 'failed', error: RENDER_ERRORS.off });
    expect(s.fakes.renderer.jobs).toHaveLength(jobs);

    await s.queue.enableServerRender();
    expect(await s.queue.serverRender()).toEqual({ serverRender: true, failuresInRow: 0 });
    const again = await s.ask(generationId, { scenario: 0, size: '1:1' });
    expect(again.render.state).toMatchObject({ status: 'rendering' });
  });

  it('counts only failures in a row', async () => {
    const s = studio();
    const generationId = await s.generation();
    for (const scenarioIndex of [0, 1]) {
      const { render } = await s.ask(generationId, { scenario: scenarioIndex });
      await s.failed(render.id);
      await s.failed(render.id);
    }
    const { render } = await s.ask(generationId, { scenario: 2 });
    await s.done(render.id);
    expect(await s.queue.serverRender()).toEqual({ serverRender: true, failuresInRow: 0 });
  });

  it('sends every Render to the browser once 300 server minutes of the month are spent', async () => {
    const s = studio();
    const generationId = await s.generation();
    const lastMonth = new Date(Date.now() - 40 * 24 * 60 * MINUTE);
    await s.database.db.insert(studioRenders).values([
      {
        generationId,
        scenario: 0,
        size: '1:1',
        createdAt: lastMonth,
        status: 'done',
        durationMs: 300 * MINUTE,
      },
      {
        generationId,
        scenario: 0,
        size: '4:5',
        createdAt: new Date(),
        status: 'done',
        durationMs: 299 * MINUTE,
      },
    ]);
    const { render } = await s.ask(generationId, { scenario: 1 });
    expect(render.state).toMatchObject({ status: 'rendering' });
    passTime(MINUTE);
    await s.done(render.id);
    expect(s.fakes.messenger.ownerMessages).toEqual([expect.stringContaining('300 з 300 хв')]);

    const capped = await s.ask(generationId, { scenario: 2 });
    expect(capped.render.state).toEqual({ status: 'failed', error: RENDER_ERRORS.cap });
    expect(s.fakes.renderer.jobs).toHaveLength(1);
  });

  it('sends every Render to the browser while no studio-render is set', async () => {
    const s = studio(() => ({ renderer: undefined }));
    const generationId = await s.generation();
    const { render } = await s.ask(generationId);
    expect(render.state).toEqual({ status: 'failed', error: RENDER_ERRORS.off });
  });

  it('takes no report without the shared secret, nor a report it cannot read', async () => {
    const s = studio();
    const generationId = await s.generation();
    const { render } = await s.ask(generationId);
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
    const generationId = await s.generation();
    const { render } = await s.ask(generationId);
    await s.done(render.id, 5.5);
    expect((await s.failed(render.id)).status).toBe(204);
    expect((await s.render(render.id)).state).toMatchObject({ status: 'done', by: 'server' });
  });
});

describe('the browser fallback', () => {
  const mp4 = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]);

  it('keeps the MP4 the browser made, labelled as made in the browser', async () => {
    const s = studio(() => ({ renderer: undefined }));
    const generationId = await s.generation();
    const { render } = await s.ask(generationId);
    const response = await s.api.request(`/renders/${render.id}/video`, {
      method: 'PUT',
      headers: { 'content-type': 'video/mp4' },
      body: mp4,
    });
    expect(response.status).toBe(200);
    expect(RenderSchema.parse(await response.json()).state).toEqual({
      status: 'done',
      by: 'browser',
      url: `https://r2.studio.test/get/studio/renders/${render.id}.mp4`,
      seconds: 5.5,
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
    const generationId = await s.generation();
    const slow = await s.ask(generationId, { scenario: 0 });
    const next = await s.ask(generationId, { scenario: 1 });
    passTime(5 * MINUTE);
    await s.api.request(`/renders/${slow.render.id}/video`, {
      method: 'PUT',
      headers: { 'content-type': 'video/mp4' },
      body: mp4,
    });
    expect((await s.render(next.render.id)).state).toMatchObject({ status: 'rendering' });
    await s.done(slow.render.id);
    expect((await s.render(slow.render.id)).state).toMatchObject({ status: 'done', by: 'browser' });
  });

  it('takes only an MP4, for a Render that is there', async () => {
    const s = studio(() => ({ renderer: undefined }));
    const generationId = await s.generation();
    const { render } = await s.ask(generationId);
    const gif = await s.api.request(`/renders/${render.id}/video`, {
      method: 'PUT',
      headers: { 'content-type': 'image/gif' },
      body: mp4,
    });
    expect(gif.status).toBe(415);
    const none = await s.api.request('/renders/5f8e1a52-6b0d-4a3e-9d2c-0f0e5d0c9b11/video', {
      method: 'PUT',
      headers: { 'content-type': 'video/mp4' },
      body: mp4,
    });
    expect(none.status).toBe(404);
  });
});

describe('the group post of a finished Render', () => {
  const mp4 = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]);

  it('posts the video studio-render made to the group once, with the word, size and history link', async () => {
    const s = studio();
    const generationId = await s.generation();
    const { render } = await s.ask(generationId, { scenario: 1, size: '1:1' });
    // studio-render uploads the MP4 to its URL before it reports done.
    await s.fakes.files.put(`studio/renders/${render.id}.mp4`, { bytes: mp4, mime: 'video/mp4' });

    expect((await s.done(render.id)).status).toBe(204);
    expect((await s.done(render.id)).status).toBe(204);

    expect(s.fakes.messenger.posts).toHaveLength(1);
    const [post] = s.fakes.messenger.posts;
    expect(post?.video).toEqual({ bytes: mp4, mime: 'video/mp4' });
    expect(post?.fileName).toBe('лабардан-1x1.mp4');
    expect(post?.text).toContain('🎬 лабардан');
    expect(post?.text).toContain('Формат: 1:1');
    expect(post?.text).toContain(`Історія: ${HISTORY}${generationId}`);
  });

  it('posts the MP4 the browser made too, and never a failed Render', async () => {
    const s = studio(() => ({ renderer: undefined }));
    const generationId = await s.generation();
    const { render } = await s.ask(generationId);
    await s.api.request(`/renders/${render.id}/video`, {
      method: 'PUT',
      headers: { 'content-type': 'video/mp4' },
      body: mp4,
    });
    expect(s.fakes.messenger.posts.map((post) => post.video.bytes)).toEqual([mp4]);

    const failing = studio();
    const other = await failing.generation();
    const { render: broken } = await failing.ask(other);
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
    const generationId = await s.generation();
    const { render } = await s.ask(generationId);
    await s.fakes.files.put(`studio/renders/${render.id}.mp4`, { bytes: mp4, mime: 'video/mp4' });
    expect((await s.done(render.id)).status).toBe(204);
    expect((await s.render(render.id)).state).toMatchObject({
      status: 'done',
      by: 'server',
      group: 'failed',
    });
  });

  /** A done Render of a Scenario whose MP4 is in R2. */
  async function finished(s: ReturnType<typeof studio>) {
    const generationId = await s.generation();
    const { render } = await s.ask(generationId);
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
    let release: (outcome: 'sent') => void = () => undefined;
    const s = studio((fakes) => ({
      messenger: {
        ...fakes.messenger,
        postToGroup: () =>
          new Promise((resolve) => {
            release = resolve;
          }),
      },
    }));
    const generationId = await s.generation();
    const { render } = await s.ask(generationId);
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
    const generationId = await s.generation();
    const { render } = await s.ask(generationId);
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

describe('a free-style Render', () => {
  async function freestyle(s: ReturnType<typeof studio>, version = 1): Promise<string> {
    const [row] = await s.database.db
      .insert(studioFreestyles)
      .values({
        createdAt: new Date(),
        request: FreestyleRequestSchema.parse({ prompt: 'коло котиться', seconds: 8 }),
        status: 'ready',
        module: 'function Video({ h }) { return h("svg", {}); }',
        version,
      })
      .returning({ id: studioFreestyles.id });
    if (row === undefined) throw new Error('no free-style video');
    return row.id;
  }

  async function doneRender(s: ReturnType<typeof studio>, freestyleId: string) {
    const made = await s.queue.requestFreestyle(freestyleId, '9:16');
    if (!made.ok) throw new Error('refused');
    await s.done(made.render.id);
    return made.render.id;
  }

  it('hands back the done render of the same version on the same runtime build', async () => {
    const s = studio();
    const id = await freestyle(s);
    const first = await doneRender(s, id);

    const again = await s.queue.requestFreestyle(id, '9:16');

    expect(again).toMatchObject({ ok: true, created: false, render: { id: first } });
  });

  it('renders anew once a deploy changed the runtime build', async () => {
    const before = studio(() => ({}), 'runtime-a');
    const id = await freestyle(before);
    const old = await doneRender(before, id);

    const after = studio(() => ({}), 'runtime-b');
    const fresh = await after.queue.requestFreestyle(id, '9:16');

    expect(fresh).toMatchObject({ ok: true, created: true });
    if (fresh.ok) expect(fresh.render.id).not.toBe(old);
    expect(after.fakes.renderer.jobs).toHaveLength(1);
  });
});
