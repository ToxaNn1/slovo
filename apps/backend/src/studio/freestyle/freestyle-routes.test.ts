import {
  FreestyleItemSchema,
  FreestyleRenderSchema,
  STUDIO_WRITE_HEADER,
  type FreestyleItem,
  type GenerationRequest,
  type Scenario,
  type Scene,
} from '@slovo/contracts/studio';
import { eq } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';

import {
  studioFreestyles,
  studioGenerations,
  studioModelCalls,
  studioOwnerAlerts,
  studioReferences,
  studioRenders,
  studioSettings,
} from '../../database/schema';
import { contentWordsOf, testApp } from '../../test-support';
import { studio as studioDoor } from '../auth/studio-test-support';
import { costUsd } from '../generation/pricing';
import type { TokenUsage } from '../studio-ports';
import { settleCutOffWork } from '../studio-app';
import { fakeStill } from '../studio-fakes';
import { FREESTYLE_SYSTEM } from './ask';

const STUDIO = 'https://studio.slovoapp.org';
const USAGE: TokenUsage = { input: 2000, output: 6000, cacheRead: 1000, cacheWrite: 0 };
const NOON = new Date('2026-11-29T10:00:00Z');

/** A module that passes the check: a circle walking across the frame. */
const moduleOf = (label: string) => `function Video({ frame, width, height, h, interpolate }) {
  const x = interpolate(frame, [0, 90], [0, width]);
  return h('svg', { width, height }, h('circle', { cx: x, cy: height / 2, r: 40 }), h('text', { x: 20, y: 60 }, '${label}'));
}`;

/** The lines the backend logged at one level while a test ran, joined. */
function logged(level: 'warn' | 'info') {
  const spy = vi.spyOn(console, level).mockImplementation(() => undefined);
  return () => spy.mock.calls.map((line) => line.map(String).join(' ')).join('\n');
}
const warnings = () => logged('warn');

const reply = (source: string) => ({
  text: `Ось модуль:\n\`\`\`js\n${source}\n\`\`\`\n`,
  usage: USAGE,
});

/**
 * The studio with free-style videos. The self-review is off unless a test
 * turns it on: studio-render draws no stills, so one answer makes one video.
 */
async function studio({ review = false } = {}) {
  vi.setSystemTime(NOON);
  const backend = testApp({ studio: {} });
  const { db } = backend.database;
  await db.delete(studioRenders);
  await db.delete(studioModelCalls);
  await db.delete(studioFreestyles);
  await db.delete(studioGenerations);
  await db.delete(studioReferences);
  await db.delete(studioOwnerAlerts);
  await db.delete(studioSettings);
  const { writer, renderer, files } = backend.studioPorts;
  if (!review) renderer.failStills();
  const cookie = await studioDoor(backend).device();
  const call = (path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST') =>
    backend.send(
      new Request(`${STUDIO}/api${path}`, {
        method,
        headers: { 'content-type': 'application/json', [STUDIO_WRITE_HEADER]: '1', cookie },
        body: body === undefined ? null : JSON.stringify(body),
      }),
    );
  const item = async (response: Response) => FreestyleItemSchema.parse(await response.json());
  /** The video once its model call in the background is over, read as the client polls it. */
  const settle = async (response: Response) => {
    let made = await item(response);
    for (let poll = 0; made.freestyle.status === 'generating'; poll += 1) {
      if (poll > 200) throw new Error('the free-style video stayed generating');
      await new Promise((resolve) => setTimeout(resolve, 5));
      made = await item(await call(`/freestyle/${made.freestyle.id}`));
    }
    return made;
  };
  const create = (prompt = 'людина йде вулицею, дістає телефон, на екрані SLOVO', extra = {}) =>
    call('/freestyle', { prompt, seconds: 12, ...extra });
  return { backend, cookie, db, writer, renderer, files, call, item, settle, create };
}

describe('a free-style video', () => {
  it('stores the module the model wrote, logs its cost and counts against the day', async () => {
    const { writer, call, item, settle, create } = await studio();
    writer.answer(reply(moduleOf('Перший')));

    const response = await create();

    // Answered at once: the module is written after the answer, past Cloudflare's 100 s.
    expect(response.status).toBe(201);
    const pending = await item(response.clone());
    expect(pending.freestyle.status).toBe('generating');
    expect(pending.video).toBeNull();
    const made = await settle(response);
    expect(made.freestyle.status).toBe('ready');
    expect(made.freestyle.version).toBe(1);
    expect(made.freestyle.module).toBe(moduleOf('Перший'));
    expect(made.freestyle.costUsd).toBeCloseTo(costUsd(USAGE), 6);
    expect(made.video).toMatchObject({ seconds: 12, size: '9:16', endCard: true });
    expect(writer.asks[0]?.system).toBe(FREESTYLE_SYSTEM);
    expect(writer.asks[0]?.prompt).toContain('людина йде вулицею');
    expect(writer.asks[0]?.prompt).toContain('12 seconds');

    const spend = (await (await call('/spend')).json()) as { generationsToday: number };
    expect(spend.generationsToday).toBe(1);
    const listed = (await (await call('/freestyle')).json()) as { items: FreestyleItem[] };
    expect(listed.items.map((entry) => entry.freestyle.id)).toEqual([made.freestyle.id]);
  });

  it('reviews the module on five stills of its render and keeps the fixed one', async () => {
    const said = logged('info');
    const { db, writer, renderer, settle, create } = await studio({ review: true });
    writer.answer(reply(moduleOf('Перший')));
    writer.answer(reply(moduleOf('Виправлений')));

    const made = await settle(await create());

    // 12 seconds with the 2-second end card: the story's 10 seconds, at 30 fps.
    expect(renderer.stillAsks).toHaveLength(1);
    expect(renderer.stillAsks[0]?.frames).toEqual([30, 90, 150, 210, 270]);
    expect(renderer.stillAsks[0]?.video).toMatchObject({
      module: moduleOf('Перший'),
      size: '9:16',
      seconds: 12,
    });
    expect(writer.asks).toHaveLength(2);
    const review = writer.asks[1];
    expect(review?.system).toBe(FREESTYLE_SYSTEM);
    expect(review?.prompt).toContain(moduleOf('Перший'));
    expect(review?.prompt).toContain('storyboard');
    expect(review?.prompt).toContain('1 s, 3 s, 5 s, 7 s, 9 s');
    // Composition: large characters, no empty bands, spread groups, readable beats, a sensible end.
    for (const rule of [
      'a quarter of the frame',
      'empty band',
      'overlap',
      'about 1 second',
      'ending',
    ]) {
      expect(FREESTYLE_SYSTEM).toContain(rule);
      expect(review?.prompt).toContain(rule);
    }
    expect(review?.images).toEqual(
      [30, 90, 150, 210, 270].map((frame) => ({ mime: 'image/jpeg', data: fakeStill(frame) })),
    );
    expect(made.freestyle.module).toBe(moduleOf('Виправлений'));
    expect(made.freestyle.version).toBe(1);
    expect(made.freestyle.costUsd).toBeCloseTo(costUsd(USAGE) * 2, 6);
    const calls = await db.select().from(studioModelCalls);
    expect(calls.map((call) => call.costUsd)).toEqual([costUsd(USAGE), costUsd(USAGE)]);
    expect(said()).toContain(
      `freestyle ${made.freestyle.id}: the self-review kept the fixed module, cost $${costUsd(USAGE).toFixed(3)}`,
    );
  });

  it('keeps the first module when the reviewed one fails the check, and says so', async () => {
    const warned = warnings();
    const { writer, settle, create } = await studio({ review: true });
    writer.answer(reply(moduleOf('Перший')));
    writer.answer(reply(`function Video({ h }) { fetch('x'); return h('svg', {}); }`));

    const made = await settle(await create());

    expect(made.freestyle.status).toBe('ready');
    expect(made.freestyle.module).toBe(moduleOf('Перший'));
    expect(made.freestyle.costUsd).toBeCloseTo(costUsd(USAGE) * 2, 6);
    expect(warned()).toContain(`freestyle ${made.freestyle.id}: the reviewed module was dropped`);
  });

  it('keeps the first module, with no second call and the reason logged, when studio-render draws no stills', async () => {
    const warned = warnings();
    const { writer, renderer, settle, create } = await studio({ review: true });
    renderer.failStills('studio-render answered 502: the module threw');
    writer.answer(reply(moduleOf('Перший')));

    const made = await settle(await create());

    expect(made.freestyle.module).toBe(moduleOf('Перший'));
    expect(writer.asks).toHaveLength(1);
    expect(warned()).toContain(
      `freestyle ${made.freestyle.id}: the self-review was skipped: no stills: studio-render answered 502: the module threw`,
    );
  });

  it('reviews a story module that cost $0.78 to write', async () => {
    const { writer, renderer, settle, create } = await studio({ review: true });
    const story: TokenUsage = { input: 20_000, output: 35_000, cacheRead: 0, cacheWrite: 0 };
    expect(costUsd(story)).toBeCloseTo(0.78, 6);
    writer.answer({ ...reply(moduleOf('Історія')), usage: story });
    writer.answer(reply(moduleOf('Виправлена')));

    const made = await settle(await create());

    expect(renderer.stillAsks).toHaveLength(1);
    expect(writer.asks).toHaveLength(2);
    expect(made.freestyle.module).toBe(moduleOf('Виправлена'));
  });

  it('skips the review when writing the module already cost more than $1.20, and says so', async () => {
    const warned = warnings();
    const { writer, renderer, settle, create } = await studio({ review: true });
    const dear: TokenUsage = { input: 20_000, output: 60_000, cacheRead: 0, cacheWrite: 0 };
    expect(costUsd(dear)).toBeGreaterThan(1.2);
    writer.answer({ ...reply(moduleOf('Дорогий')), usage: dear });

    const made = await settle(await create());

    expect(made.freestyle.module).toBe(moduleOf('Дорогий'));
    expect(renderer.stillAsks).toEqual([]);
    expect(writer.asks).toHaveLength(1);
    expect(warned()).toMatch(
      new RegExp(
        `freestyle ${made.freestyle.id}: the self-review was skipped: writing cost \\$\\d+\\.\\d{3}, above \\$1\\.2`,
      ),
    );
  });

  it('keeps the first module and logs the reason when the review call fails', async () => {
    const warned = warnings();
    const { writer, settle, create } = await studio({ review: true });
    writer.answer(reply(moduleOf('Перший')));
    writer.answer(new Error('overloaded'));

    const made = await settle(await create());

    expect(made.freestyle.status).toBe('ready');
    expect(made.freestyle.module).toBe(moduleOf('Перший'));
    expect(warned()).toContain(
      `freestyle ${made.freestyle.id}: the self-review was skipped: the review call failed: overloaded`,
    );
  });

  it('asks for motion to the last second and numbers worked out from the prompt', async () => {
    const { writer, settle, create } = await studio({ review: true });
    writer.answer(reply(moduleOf('Перший')));
    writer.answer(reply(moduleOf('Виправлений')));

    await settle(await create('~3000 рідкісних слів із ~250000 у словнику'));

    const system = writer.asks[0]?.system ?? '';
    // All six videos of the 1 December benchmark stood still after about 4 s.
    expect(system).toContain('a new event every 2–3 seconds, to the last second');
    expect(system).toContain('The background is alive');
    expect(system).toContain('small elements move all the time');
    // One of them said ≈2% for ~3000 of ~250000, which is about 1.2%.
    expect(system).toContain('Compute every number');
    const review = writer.asks[1]?.prompt ?? '';
    expect(review).toContain('near-identical');
    expect(review).toContain('compute it again');
  });

  it('places the uploaded app screenshots with URLs the browser may read', async () => {
    const { db, writer, settle, create } = await studio();
    const [shot] = await db
      .insert(studioReferences)
      .values({
        kind: 'image',
        name: 'екран.png',
        bytes: 3,
        key: 'studio/references/s',
        createdAt: NOON,
      })
      .returning({ id: studioReferences.id });
    if (shot === undefined) throw new Error('no screenshot');
    writer.answer(reply(moduleOf('Телефон')));

    const made = await settle(await create('телефон у руці', { screenshots: [shot.id] }));

    expect(made.video?.screenshots).toEqual([
      { id: shot.id, url: 'https://r2.studio.test/get/studio/references/s' },
    ]);
    expect(writer.asks[0]?.prompt).toContain('1 screenshots of our app');
  });

  it('asks once more when the module does not compile, then keeps the repaired one', async () => {
    const { writer, settle, create } = await studio();
    writer.answer(reply('function Video( { return 1 }'));
    writer.answer(reply(moduleOf('Полагоджений')));

    const made = await settle(await create());

    expect(made.freestyle.status).toBe('ready');
    expect(made.freestyle.module).toBe(moduleOf('Полагоджений'));
    expect(made.freestyle.repaired).toBe(true);
    expect(writer.asks).toHaveLength(2);
    expect(writer.asks[1]?.prompt).toContain('Your last module failed');
    expect(made.freestyle.costUsd).toBeCloseTo(costUsd(USAGE) * 2, 6);
  });

  it.each([
    ['fetch', `function Video({ h }) { fetch('https://evil.test'); return h('svg', {}); }`],
    ['import', `import x from 'x';\nfunction Video({ h }) { return h('svg', {}); }`],
    [
      'a dynamic import',
      `function Video({ h }) { import('https://evil.test/x.js'); return h('svg', {}); }`,
    ],
    ['eval', `function Video({ h }) { eval('1'); return h('svg', {}); }`],
    ['require', `function Video({ h }) { require('fs'); return h('svg', {}); }`],
    ['storage', `function Video({ h }) { localStorage.getItem('a'); return h('svg', {}); }`],
    [
      'the prototype chain',
      `function Video({ h }) { const F = h['constr' + 'uctor']; return h('svg', {}); }`,
    ],
    ['the global object', `function Video({ h }) { globalThis.x = 1; return h('svg', {}); }`],
  ])(
    'refuses a module that uses %s, after its one repair, with a clear error',
    async (_, source) => {
      const { db, writer, call, settle, create } = await studio();
      writer.answer(reply(source));
      writer.answer(reply(source));

      const response = await create();

      expect(response.status).toBe(201);
      const failed = await settle(response);
      expect(failed.freestyle.status).toBe('failed');
      expect(failed.freestyle.error).toMatch(/Claude двічі/);
      expect(failed.freestyle.module).toBe('');
      expect(failed.video).toBeNull();
      expect(writer.asks).toHaveLength(2);
      const [row] = await db.select().from(studioFreestyles);
      expect(row?.module).toBe('');
      // A refused module is never rendered.
      expect(
        (await call(`/freestyle/${failed.freestyle.id}/renders`, { size: '9:16' })).status,
      ).toBe(404);
    },
  );

  it('is refused past the day cap without a model call', async () => {
    const { db, writer, create } = await studio();
    await db.insert(studioSettings).values({ id: 1, dailyGenerations: 0 });

    const response = await create();

    expect(response.status).toBe(429);
    expect(((await response.json()) as { code: string }).code).toBe('DAILY_LIMIT');
    expect(writer.asks).toHaveLength(0);
  });

  it('draws a clean canvas unless asked for our style, then gives Рупор and our fonts', async () => {
    const { writer, settle, create } = await studio();
    writer.answer(reply(moduleOf('Чисто')));
    writer.answer(reply(moduleOf('Наше')));

    const clean = await settle(await create('дощ над містом'));
    const ours = await settle(await create('Рупор кричить слово', { look: 'slovo' }));

    expect(clean.video).toMatchObject({ look: 'clean' });
    expect(ours.video).toMatchObject({ look: 'slovo' });
    expect(writer.asks[0]?.prompt).toContain('A clean canvas');
    expect(writer.asks[0]?.prompt).not.toContain('`Rupor`');
    expect(writer.asks[1]?.prompt).toContain('`Rupor`');
    expect(writer.asks[1]?.prompt).toContain('`fonts.word`');
  });

  it('rejects a length outside 5–30 seconds', async () => {
    const { create } = await studio();
    expect((await create('x', { seconds: 4 })).status).toBe(400);
    expect((await create('x', { seconds: 31 })).status).toBe(400);
  });
});

describe('«Попросити Claude» and the repair', () => {
  it('rewrites the module from a note, with the last вдале modules as examples', async () => {
    const { writer, call, item, settle, create } = await studio();
    writer.answer(reply(moduleOf('Улюблений')));
    const liked = await settle(await create('кіт на даху'));
    expect(
      (await call(`/freestyle/${liked.freestyle.id}/rating`, { verdict: 'good', reason: 'плавно' }))
        .status,
    ).toBe(200);
    writer.answer(reply(moduleOf('Другий')));
    const second = await settle(await create('дощ у місті'));
    writer.answer(reply(moduleOf('Переписаний')));

    const response = await call(`/freestyle/${second.freestyle.id}/rewrite`, {
      note: 'зроби дощ сильнішим',
    });

    expect(response.status).toBe(202);
    expect((await item(response.clone())).freestyle.status).toBe('generating');
    const rewritten = await settle(response);
    expect(rewritten.freestyle.module).toBe(moduleOf('Переписаний'));
    expect(rewritten.freestyle.version).toBe(2);
    expect(rewritten.freestyle.repaired).toBe(false);
    const ask = writer.asks.at(-1);
    expect(ask?.prompt).toContain('зроби дощ сильнішим');
    expect(ask?.prompt).toContain(moduleOf('Другий'));
    expect(ask?.prompt).toContain('rated вдале');
    expect(ask?.prompt).toContain(moduleOf('Улюблений'));
    expect(ask?.prompt).toContain('плавно');
    expect(writer.asks[1]?.prompt).toContain(moduleOf('Улюблений'));
  });

  it('keeps the old module when the rewrite is refused twice', async () => {
    const { writer, call, settle, create } = await studio();
    writer.answer(reply(moduleOf('Старий')));
    const made = await settle(await create());
    const bad = `function Video({ h }) { fetch('x'); return h('svg', {}); }`;
    writer.answer(reply(bad));
    writer.answer(reply(bad));

    const response = await call(`/freestyle/${made.freestyle.id}/rewrite`, { note: 'інакше' });

    expect(response.status).toBe(202);
    const kept = await settle(response);
    expect(kept.freestyle.module).toBe(moduleOf('Старий'));
    expect(kept.freestyle.version).toBe(1);
    expect(kept.freestyle.status).toBe('ready');
    expect(kept.freestyle.error).toMatch(/Claude двічі/);
  });

  it('repairs a runtime error the Player met once, then gives a clear error', async () => {
    const { writer, call, settle, create } = await studio();
    writer.answer(reply(moduleOf('Падає')));
    const made = await settle(await create());
    writer.answer(reply(moduleOf('Не падає')));

    const repaired = await call(`/freestyle/${made.freestyle.id}/repair`, {
      version: 1,
      error: 'TypeError: points.map is not a function',
    });

    expect(repaired.status).toBe(202);
    const fixed = await settle(repaired);
    expect(fixed.freestyle.version).toBe(2);
    expect(fixed.freestyle.module).toBe(moduleOf('Не падає'));
    expect(writer.asks.at(-1)?.prompt).toContain('points.map is not a function');

    const again = await call(`/freestyle/${made.freestyle.id}/repair`, {
      version: 2,
      error: 'TypeError: again',
    });
    expect(again.status).toBe(409);
    const body = (await again.json()) as { code: string; message: string };
    expect(body.code).toBe('REPAIR_SPENT');
    expect(body.message).toMatch(/Попросити Claude/);
    expect(writer.asks).toHaveLength(2);

    const stale = await call(`/freestyle/${made.freestyle.id}/repair`, { version: 1, error: 'x' });
    expect(stale.status).toBe(409);
  });
});

describe('a free-style Render', () => {
  it('goes through the render queue as a free-style job, and the browser may upload it', async () => {
    const { backend, cookie, writer, renderer, call, settle, create } = await studio();
    writer.answer(reply(moduleOf('Рендер')));
    const made = await settle(await create());

    const response = await call(`/freestyle/${made.freestyle.id}/renders`, { size: '1:1' });

    expect(response.status).toBe(201);
    const render = FreestyleRenderSchema.parse(await response.json());
    expect(render).toMatchObject({ freestyleId: made.freestyle.id, size: '1:1' });
    const job = renderer.jobs.at(-1);
    expect(job !== undefined && 'freestyle' in job ? job.freestyle : undefined).toMatchObject({
      module: moduleOf('Рендер'),
      seconds: 12,
      size: '1:1',
    });
    const followed = FreestyleRenderSchema.parse(
      await (await call(`/freestyle/renders/${render.id}`)).json(),
    );
    expect(followed.state.status).toBe('rendering');

    expect((await call(`/freestyle/renders/${render.id}/video`, undefined, 'PUT')).status).toBe(
      415,
    );
    const uploaded = await backend.send(
      new Request(`${STUDIO}/api/freestyle/renders/${render.id}/video`, {
        method: 'PUT',
        headers: { 'content-type': 'video/mp4', [STUDIO_WRITE_HEADER]: '1', cookie },
        body: new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]),
      }),
    );
    expect(uploaded.status).toBe(200);
    const done = FreestyleRenderSchema.parse(await uploaded.json());
    expect(done.state).toMatchObject({ status: 'done', by: 'browser', seconds: 12 });
    const listed = (await (await call('/freestyle')).json()) as { items: FreestyleItem[] };
    expect(listed.items[0]?.renders.map((entry) => entry.id)).toEqual([render.id]);
  });

  it('renders a rewritten module anew, not the video of its last version', async () => {
    const { backend, cookie, writer, renderer, call, settle, create } = await studio();
    writer.answer(reply(moduleOf('Перший')));
    const made = await settle(await create());
    const first = FreestyleRenderSchema.parse(
      await (await call(`/freestyle/${made.freestyle.id}/renders`, { size: '9:16' })).json(),
    );
    const uploaded = await backend.send(
      new Request(`${STUDIO}/api/freestyle/renders/${first.id}/video`, {
        method: 'PUT',
        headers: { 'content-type': 'video/mp4', [STUDIO_WRITE_HEADER]: '1', cookie },
        body: new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]),
      }),
    );
    expect(uploaded.status).toBe(200);
    writer.answer(reply(moduleOf('Другий')));
    const rewrite = await call(`/freestyle/${made.freestyle.id}/rewrite`, { note: 'інакше' });
    expect(rewrite.status).toBe(202);
    await settle(rewrite);

    const response = await call(`/freestyle/${made.freestyle.id}/renders`, { size: '9:16' });

    expect(response.status).toBe(201);
    expect(FreestyleRenderSchema.parse(await response.json()).id).not.toBe(first.id);
    const job = renderer.jobs.at(-1);
    expect(job !== undefined && 'freestyle' in job ? job.freestyle.module : undefined).toBe(
      moduleOf('Другий'),
    );
  });

  it('is a Render of exactly one subject: a free-style video never also names a Scenario', async () => {
    const { db, writer, settle, create } = await studio();
    writer.answer(reply(moduleOf('Один')));
    const made = await settle(await create());
    const row = { size: '1:1', createdAt: NOON, status: 'queued' } as const;

    await expect(
      db.insert(studioRenders).values({ ...row, freestyleId: made.freestyle.id, scenario: 0 }),
    ).rejects.toThrow();
    await expect(db.insert(studioRenders).values(row)).rejects.toThrow();
    await db.insert(studioRenders).values({ ...row, freestyleId: made.freestyle.id });
  });

  it('stores the rating', async () => {
    const { writer, call, item, settle, create } = await studio();
    writer.answer(reply(moduleOf('Оцінка')));
    const made = await settle(await create());

    const rated = await call(`/freestyle/${made.freestyle.id}/rating`, {
      verdict: 'bad',
      reason: 'різко',
    });

    expect(rated.status).toBe(200);
    expect((await item(rated)).freestyle.rating).toEqual({ verdict: 'bad', reason: 'різко' });
  });
});

describe('the group post of a free-style Render', () => {
  it('posts the finished video once, with the prompt, the size and the history link', async () => {
    const { backend, cookie, writer, call, settle, create } = await studio();
    writer.answer(reply(moduleOf('Група')));
    const made = await settle(await create('кіт читає словник під лампою'));
    const render = FreestyleRenderSchema.parse(
      await (await call(`/freestyle/${made.freestyle.id}/renders`, { size: '4:5' })).json(),
    );
    const video = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]);
    const upload = () =>
      backend.send(
        new Request(`${STUDIO}/api/freestyle/renders/${render.id}/video`, {
          method: 'PUT',
          headers: { 'content-type': 'video/mp4', [STUDIO_WRITE_HEADER]: '1', cookie },
          body: video,
        }),
      );

    expect((await upload()).status).toBe(200);
    expect((await upload()).status).toBe(200);

    const { posts } = backend.studioPorts.messenger;
    expect(posts).toHaveLength(1);
    expect(posts[0]?.video.bytes).toEqual(video);
    expect(posts[0]?.fileName).toBe('кіт-читає-словник-під-лампою-4x5.mp4');
    expect(posts[0]?.text).toBe(
      ['🎬 кіт читає словник під лампою', 'Формат: 4:5', `Історія: ${STUDIO}/history`].join('\n\n'),
    );
  });

  it('posts the caption of the Reading the video was made from', async () => {
    const { backend, cookie, writer, call, settle, create } = await studio();
    writer.answer(reply(moduleOf('Прочитання')));
    const post = { caption: 'А ти так умієш?', hashtags: ['#кіт'], emoji: ['🐈'] };
    const made = await settle(await create('Кіт і гітара\n\nКіт грає.', { post }));
    expect(made.freestyle.request.post).toEqual(post);
    const render = FreestyleRenderSchema.parse(
      await (await call(`/freestyle/${made.freestyle.id}/renders`, { size: '9:16' })).json(),
    );
    await backend.send(
      new Request(`${STUDIO}/api/freestyle/renders/${render.id}/video`, {
        method: 'PUT',
        headers: { 'content-type': 'video/mp4', [STUDIO_WRITE_HEADER]: '1', cookie },
        body: new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]),
      }),
    );

    expect(backend.studioPorts.messenger.posts[0]?.text).toContain('А ти так умієш? 🐈');
    expect(backend.studioPorts.messenger.posts[0]?.text).toContain('#кіт');
  });
});

describe("a Scenario's video", () => {
  const scene = (text: string, dur: number): Scene => ({
    type: 'text',
    text,
    sub: '',
    options: [],
    correct: 0,
    dur,
    mascot: '',
    sounds: [],
  });
  const scenarioOf = (title: string): Scenario => ({
    title,
    format: 'guess',
    why: 'Гачок у першу секунду.',
    check: 'Наголос.',
    theme: 'light',
    bed: 'pad',
    scenes: [scene('Що означає «листопад»?', 4), scene('11-й місяць року', 5), scene('SLOVO', 3)],
    caption: 'А ти знав це слово?',
    hashtags: ['#слово'],
    emoji: ['📣'],
    music: null,
  });

  /** A ready word Generation of a real UA Word, funny, a quiz, with the owner's Побажання. */
  async function generation(
    { backend, db }: Awaited<ReturnType<typeof studio>>,
    subject: GenerationRequest['subject'] | 'word' = 'word',
  ) {
    // A Word whose Entry is only its lemma; the Entry goes into the prompt as it is.
    const word = { id: 'листопад-тест' };
    await contentWordsOf(backend.database, 'uk', [word.id]);
    const request: GenerationRequest = {
      subject: subject === 'word' ? { kind: 'word', wordId: word.id, lemma: 'листопад' } : subject,
      tone: 'funny',
      length: 'medium',
      format: 'guess',
      mascot: 'lots',
      notes: 'Покажи календар',
      references: [],
    };
    const [row] = await db
      .insert(studioGenerations)
      .values({
        createdAt: NOON,
        request,
        wordId: request.subject.kind === 'word' ? word.id : null,
        status: 'ready',
        scenarios: [scenarioOf('Перший'), scenarioOf('Другий')],
      })
      .returning({ id: studioGenerations.id });
    if (row === undefined) throw new Error('no Generation');
    return { id: row.id, word };
  }

  it('goes through the free-style pipeline, its word, Entry, tone, format and Побажання the prompt', async () => {
    const opened = await studio({ review: true });
    const { db, writer, renderer, call, settle } = opened;
    const { id } = await generation(opened);
    writer.answer(reply(moduleOf('Перший')));
    writer.answer(reply(moduleOf('Переглянутий')));

    const response = await call(`/generations/${id}/scenarios/1/video`, {});

    expect(response.status).toBe(201);
    const made = await settle(response);
    expect(made.freestyle.status).toBe('ready');
    // The self-review on five stills ran, as for every free-style video.
    expect(renderer.stillAsks).toHaveLength(1);
    expect(made.freestyle.module).toBe(moduleOf('Переглянутий'));
    expect(made.freestyle.request).toMatchObject({
      seconds: 12,
      size: '9:16',
      look: 'slovo',
      endCard: true,
      post: { caption: 'А ти знав це слово?', hashtags: ['#слово'], emoji: ['📣'] },
    });
    const { prompt } = made.freestyle.request;
    expect(prompt.split('\n')[0]).toBe('листопад');
    expect(prompt).toContain('Другий');
    expect(prompt).toContain('11-й місяць року');
    expect(prompt).toContain('funny');
    expect(prompt).toContain('Вгадай значення');
    expect(prompt).toContain('Покажи календар');
    expect(prompt).toContain('"lemma":"листопад-тест"');
    expect(prompt.length).toBeLessThanOrEqual(2000);
    expect(writer.asks[0]?.system).toBe(FREESTYLE_SYSTEM);
    expect(writer.asks[0]?.prompt).toContain(prompt);
    const [stored] = await db.select().from(studioFreestyles);
    expect(stored).toMatchObject({ generationId: id, scenario: 1 });
    const spend = (await (await call('/spend')).json()) as { generationsToday: number };
    // Its two model calls, the module and its review, count against the day.
    expect(spend.generationsToday).toBe(2);
  });

  it('is refused past the day cap without a model call', async () => {
    const opened = await studio();
    const { db, writer, call } = opened;
    const { id } = await generation(opened);
    await db.insert(studioSettings).values({ id: 1, dailyGenerations: 0 });

    const response = await call(`/generations/${id}/scenarios/0/video`, {});

    expect(response.status).toBe(429);
    expect(((await response.json()) as { code: string }).code).toBe('DAILY_LIMIT');
    expect(writer.asks).toHaveLength(0);
    expect(await db.select().from(studioFreestyles)).toEqual([]);
  });

  it('is not found for a Scenario that is not there', async () => {
    const opened = await studio();
    const { writer, call } = opened;
    const { id } = await generation(opened);
    const idea = await generation(opened, { kind: 'idea', text: 'кіт і гітара' });

    for (const path of [
      `/generations/${id}/scenarios/2/video`,
      `/generations/${id}/scenarios/x/video`,
      `/generations/${idea.id}/scenarios/0/video`,
      '/generations/00000000-0000-4000-8000-000000000000/scenarios/0/video',
      '/generations/nope/scenarios/0/video',
    ])
      expect((await call(path, {})).status).toBe(404);
    expect(writer.asks).toHaveLength(0);
  });
});

describe('a free-style video a restart cut off', () => {
  it('leaves generating at boot: a new one fails, a rewritten one keeps its module', async () => {
    const { db, backend, writer, call, item, settle, create } = await studio();
    writer.answer(reply(moduleOf('Готовий')));
    const kept = await settle(await create('кіт на даху'));
    writer.answer(reply(moduleOf('Переписується')));
    const rewriting = await settle(await create('дощ у місті'));
    // The deploy stops the process mid-call: one new video, one rewrite, left as they were.
    await db
      .update(studioFreestyles)
      .set({ status: 'generating', error: null })
      .where(eq(studioFreestyles.id, rewriting.freestyle.id));
    const [cut] = await db
      .insert(studioFreestyles)
      .values({ createdAt: NOON, request: kept.freestyle.request, status: 'generating' })
      .returning();
    if (cut === undefined) throw new Error('the row was not stored');

    await settleCutOffWork(backend.database);

    const failed = await item(await call(`/freestyle/${cut.id}`));
    expect(failed.freestyle.status).toBe('failed');
    expect(failed.freestyle.error).toBe('Claude не відповів. Спробуй ще раз за хвилину.');
    expect(failed.video).toBeNull();
    const back = await item(await call(`/freestyle/${rewriting.freestyle.id}`));
    expect(back.freestyle.status).toBe('ready');
    expect(back.freestyle.module).toBe(moduleOf('Переписується'));
    expect(back.freestyle.version).toBe(1);
    expect(back.freestyle.error).toBe('Claude не відповів. Спробуй ще раз за хвилину.');
    const untouched = await item(await call(`/freestyle/${kept.freestyle.id}`));
    expect(untouched.freestyle).toEqual(kept.freestyle);
  });
});
