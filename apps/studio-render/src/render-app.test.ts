import {
  FreestyleStillsSchema,
  POST_STILLS_PATH,
  PostStillsSchema,
  type WordPostCarousel,
  normScenario,
  STILLS_PATH,
  RenderCallbackSchema,
  STUDIO_RENDER_SECRET_HEADER,
  DEFAULT_OVERLAY,
  type FreestyleJob,
  type FreestyleVideo,
  type OverlayJob,
  type RenderCallback,
  type ScenarioJob,
} from '@slovo/contracts/studio';
import { describe, expect, it } from 'vitest';

import {
  createRenderApp,
  HEALTH_PATH,
  JOBS_PATH,
  type PostStillRenderer,
  type Renderer,
  type StillRenderer,
} from './render-app';

const SECRET = 'a-test-studio-render-secret';
const VIDEO = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]);

const job = (renderId = '5f8e1a52-6b0d-4a3e-9d2c-0f0e5d0c9b11'): ScenarioJob => ({
  renderId,
  scenario: normScenario({ scenes: [{ type: 'end', dur: 3 }] }),
  size: '1:1',
  music: null,
  uploadUrl: `https://r2.studio.test/put/studio/renders/${renderId}.mp4`,
  callbackUrl: 'https://studio.slovo.test/api/render-callback',
});

/** A renderer that reports the progress it is given, then answers or rejects. */
function fakeRenderer(
  outcome: Error | 'video' | 'wait' = 'video',
  steps: readonly number[] = [0.05, 0.3, 0.35, 0.8, 1],
) {
  const asked: Parameters<Renderer['render']>[0][] = [];
  const renderer: Renderer = {
    render(given, onProgress, signal) {
      asked.push(given);
      for (const step of steps) onProgress(step);
      if (outcome instanceof Error) return Promise.reject(outcome);
      if (outcome === 'wait')
        return new Promise<never>((_, reject) => {
          signal.addEventListener('abort', () => {
            reject(new Error('cancelled'));
          });
        });
      return Promise.resolve({ bytes: VIDEO, seconds: 3 });
    },
  };
  return { renderer, asked };
}

/** A promise the test opens by hand. */
function gate() {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((open) => {
    resolve = open;
  });
  return {
    promise,
    resolve: () => {
      resolve();
    },
  };
}

/** The outside world of the service: the R2 upload URL and the backend's callback. */
function fakeWorld(uploadStatus = 200) {
  const uploads: { url: string; type: string | null; bytes: Uint8Array }[] = [];
  const callbacks: { secret: string | null; body: RenderCallback }[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    if (request.method === 'PUT') {
      uploads.push({
        url: request.url,
        type: request.headers.get('content-type'),
        bytes: new Uint8Array(await request.arrayBuffer()),
      });
      return new Response(null, { status: uploadStatus });
    }
    callbacks.push({
      secret: request.headers.get(STUDIO_RENDER_SECRET_HEADER),
      body: RenderCallbackSchema.parse(await request.json()),
    });
    return new Response(null, { status: 204 });
  };
  return { fetcher, uploads, callbacks };
}

const post = (service: ReturnType<typeof createRenderApp>, body: unknown, secret = SECRET) =>
  service.app.request(JOBS_PATH, {
    method: 'POST',
    headers: { 'content-type': 'application/json', [STUDIO_RENDER_SECRET_HEADER]: secret },
    body: JSON.stringify(body),
  });

describe('studio-render over HTTP', () => {
  it('answers its health check', async () => {
    const service = createRenderApp({ secret: SECRET, renderer: fakeRenderer().renderer });
    const response = await service.app.request(HEALTH_PATH);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('answers an unknown path as JSON', async () => {
    const service = createRenderApp({ secret: SECRET, renderer: fakeRenderer().renderer });
    const response = await service.app.request('/nothing');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ code: 'NOT_FOUND' });
  });

  it('renders an uploaded video with our overlay (#2255) and uploads it the same way', async () => {
    const { renderer, asked } = fakeRenderer();
    const world = fakeWorld();
    const service = createRenderApp({ secret: SECRET, renderer, fetch: world.fetcher });
    const renderId = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
    const overlayJob: OverlayJob = {
      renderId,
      overlay: DEFAULT_OVERLAY,
      source: {
        url: 'https://r2.studio.test/get/studio/sources/a.mp4',
        seconds: 8,
        width: 720,
        height: 1280,
      },
      size: '9:16',
      uploadUrl: `https://r2.studio.test/put/studio/renders/${renderId}.mp4`,
      callbackUrl: 'https://studio.slovo.test/api/render-callback',
    };

    expect((await post(service, overlayJob)).status).toBe(202);
    await service.idle();

    expect(asked).toEqual([{ overlay: DEFAULT_OVERLAY, source: overlayJob.source, size: '9:16' }]);
    expect(world.uploads.map((upload) => upload.url)).toEqual([overlayJob.uploadUrl]);
    expect(world.callbacks.at(-1)?.body.outcome).toMatchObject({ status: 'done' });
  });

  it('renders a free-style video (#2256) from its module and uploads it the same way', async () => {
    const { renderer, asked } = fakeRenderer();
    const world = fakeWorld();
    const service = createRenderApp({ secret: SECRET, renderer, fetch: world.fetcher });
    const renderId = '8b1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
    const freestyle: FreestyleJob['freestyle'] = {
      module: 'function Video({ h, width, height }) { return h("svg", { width, height }); }',
      seconds: 6,
      size: '4:5',
      screenshots: [],
      endCard: true,
      look: 'clean',
    };
    const freestyleJob: FreestyleJob = {
      renderId,
      freestyle,
      uploadUrl: `https://r2.studio.test/put/studio/renders/${renderId}.mp4`,
      callbackUrl: 'https://studio.slovo.test/api/render-callback',
    };

    expect((await post(service, freestyleJob)).status).toBe(202);
    await service.idle();

    expect(asked).toEqual([{ freestyle }]);
    expect(world.uploads.map((upload) => upload.url)).toEqual([freestyleJob.uploadUrl]);
    expect(world.callbacks.at(-1)?.body.outcome).toMatchObject({ status: 'done' });
  });

  it('renders a job, uploads the MP4 and reports the progress and the outcome', async () => {
    const { renderer, asked } = fakeRenderer();
    const world = fakeWorld();
    const service = createRenderApp({ secret: SECRET, renderer, fetch: world.fetcher });
    const response = await post(service, job());
    expect(response.status).toBe(202);
    await service.idle();

    expect(asked).toEqual([{ scenario: job().scenario, size: '1:1', music: null }]);
    expect(world.uploads).toEqual([{ url: job().uploadUrl, type: 'video/mp4', bytes: VIDEO }]);
    expect(world.callbacks.map((callback) => callback.body.outcome)).toEqual([
      { status: 'progress', progress: 0.3 },
      { status: 'progress', progress: 0.8 },
      { status: 'done', seconds: 3, bytes: VIDEO.byteLength },
    ]);
    expect(world.callbacks.every((callback) => callback.secret === SECRET)).toBe(true);
    expect(world.callbacks.every((callback) => callback.body.renderId === job().renderId)).toBe(
      true,
    );
  });

  it('reports a failed render, and a failed upload', async () => {
    const broken = fakeWorld();
    const crashing = createRenderApp({
      secret: SECRET,
      renderer: fakeRenderer(new Error('chrome crashed'), []).renderer,
      fetch: broken.fetcher,
    });
    await post(crashing, job());
    await crashing.idle();
    expect(broken.callbacks.map((callback) => callback.body.outcome)).toEqual([
      { status: 'failed', error: 'chrome crashed' },
    ]);

    const refused = fakeWorld(403);
    const uploading = createRenderApp({
      secret: SECRET,
      renderer: fakeRenderer('video', []).renderer,
      fetch: refused.fetcher,
    });
    await post(uploading, job());
    await uploading.idle();
    expect(refused.callbacks.map((callback) => callback.body.outcome)).toEqual([
      { status: 'failed', error: 'the upload answered 403' },
    ]);
  });

  it('stops the job in hand when a new one comes, reporting only the new one', async () => {
    const world = fakeWorld();
    let calls = 0;
    const waiting = fakeRenderer('wait', []).renderer;
    const quick = fakeRenderer('video', []).renderer;
    const renderer: Renderer = {
      render: (...args) => (calls++ === 0 ? waiting : quick).render(...args),
    };
    const service = createRenderApp({ secret: SECRET, renderer, fetch: world.fetcher });
    const first = job('5f8e1a52-6b0d-4a3e-9d2c-0f0e5d0c9b11');
    const second = job('0b7d6c40-3f1e-4c8a-a2b9-6e5d4c3b2a10');
    await post(service, first);
    await post(service, second);
    await service.idle();
    expect(world.callbacks.map((callback) => callback.body)).toEqual([
      {
        renderId: second.renderId,
        outcome: { status: 'done', seconds: 3, bytes: VIDEO.byteLength },
      },
    ]);
  });

  it('still renders and uploads when the backend callback is unreachable', async () => {
    const world = fakeWorld();
    const fetcher: typeof fetch = async (input, init) => {
      if (new Request(input, init).method === 'POST') throw new TypeError('fetch failed');
      return world.fetcher(input, init);
    };
    const service = createRenderApp({
      secret: SECRET,
      renderer: fakeRenderer().renderer,
      fetch: fetcher,
    });
    expect((await post(service, job())).status).toBe(202);
    await service.idle();
    expect(world.uploads.map((upload) => upload.bytes)).toEqual([VIDEO]);
  });

  it('reports a thrown non-Error as text, and a long error cut to 600 characters', async () => {
    const thrown = fakeWorld();
    const odd: Renderer = {
      // A dependency may throw a bare string; the service must still report it.
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      render: () => Promise.reject('chrome vanished'),
    };
    const oddService = createRenderApp({ secret: SECRET, renderer: odd, fetch: thrown.fetcher });
    await post(oddService, job());
    await oddService.idle();
    expect(thrown.callbacks.map((callback) => callback.body.outcome)).toEqual([
      { status: 'failed', error: 'chrome vanished' },
    ]);

    const long = fakeWorld();
    const longService = createRenderApp({
      secret: SECRET,
      renderer: fakeRenderer(new Error('x'.repeat(2000)), []).renderer,
      fetch: long.fetcher,
    });
    await post(longService, job());
    await longService.idle();
    expect(long.callbacks.map((callback) => callback.body.outcome)).toEqual([
      { status: 'failed', error: 'x'.repeat(600) },
    ]);
  });

  it('neither uploads nor reports a job stopped while its render was finishing', async () => {
    const world = fakeWorld();
    let finish: (() => void) | undefined;
    let calls = 0;
    const renderer: Renderer = {
      render: () =>
        calls++ === 0
          ? new Promise((resolve) => {
              finish = () => {
                resolve({ bytes: VIDEO, seconds: 3 });
              };
            })
          : new Promise<never>(() => undefined),
    };
    const service = createRenderApp({ secret: SECRET, renderer, fetch: world.fetcher });
    await post(service, job('5f8e1a52-6b0d-4a3e-9d2c-0f0e5d0c9b11'));
    const firstDone = service.idle();
    await post(service, job('0b7d6c40-3f1e-4c8a-a2b9-6e5d4c3b2a10'));
    finish?.();
    await firstDone;
    expect(world.uploads).toEqual([]);
    expect(world.callbacks).toEqual([]);
  });

  it('neither reports nor fails a job stopped while its upload was running', async () => {
    const world = fakeWorld();
    const upload = gate();
    const release = gate();
    const fetcher: typeof fetch = async (input, init) => {
      if (new Request(input, init).method === 'PUT') {
        upload.resolve();
        await release.promise;
      }
      return world.fetcher(input, init);
    };
    let calls = 0;
    const renderer: Renderer = {
      // The second job never ends, so only the first one can report.
      render: () =>
        calls++ === 0
          ? Promise.resolve({ bytes: VIDEO, seconds: 3 })
          : new Promise<never>(() => undefined),
    };
    const service = createRenderApp({ secret: SECRET, renderer, fetch: fetcher });
    await post(service, job('5f8e1a52-6b0d-4a3e-9d2c-0f0e5d0c9b11'));
    const firstDone = service.idle();
    await upload.promise;
    await post(service, job('0b7d6c40-3f1e-4c8a-a2b9-6e5d4c3b2a10'));
    release.resolve();
    await firstDone;
    expect(world.uploads).toHaveLength(1);
    expect(world.callbacks).toEqual([]);
  });

  it('refuses a job without the secret header or with a body that is not JSON', async () => {
    const { renderer, asked } = fakeRenderer();
    const service = createRenderApp({ secret: SECRET, renderer, fetch: fakeWorld().fetcher });
    const missing = await service.app.request(JOBS_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(job()),
    });
    expect(missing.status).toBe(401);
    expect(await missing.json()).toEqual({ code: 'UNAUTHORIZED' });
    const garbled = await service.app.request(JOBS_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [STUDIO_RENDER_SECRET_HEADER]: SECRET },
      body: '{not json',
    });
    expect(garbled.status).toBe(400);
    expect(await garbled.json()).toEqual({ code: 'BAD_REQUEST' });
    expect(asked).toEqual([]);
  });

  it('takes no job without the shared secret, nor a job it cannot read', async () => {
    const { renderer, asked } = fakeRenderer();
    const service = createRenderApp({ secret: SECRET, renderer, fetch: fakeWorld().fetcher });
    expect((await post(service, job(), 'a-wrong-secret-of-the-same-length')).status).toBe(401);
    expect((await post(service, job(), 'short')).status).toBe(401);
    expect((await post(service, { ...job(), size: '2:1' })).status).toBe(400);
    const unset = createRenderApp({ secret: undefined, renderer });
    expect((await post(unset, job())).status).toBe(503);
    expect(asked).toEqual([]);
  });
});

describe('stills of a free-style video', () => {
  const freestyle: FreestyleVideo = {
    module: 'function Video({ h }) { return h("svg"); }',
    seconds: 8,
    size: '9:16',
    screenshots: [],
    endCard: true,
    look: 'clean',
  };

  function fakeStills(outcome: Error | 'stills' = 'stills') {
    const asked: { video: FreestyleVideo; frames: readonly number[] }[] = [];
    const stills: StillRenderer = {
      stills(video, frames) {
        asked.push({ video, frames });
        if (outcome instanceof Error) return Promise.reject(outcome);
        return Promise.resolve(frames.map((frame) => new Uint8Array([0xff, 0xd8, frame])));
      },
    };
    return { stills, asked };
  }

  const ask = (service: ReturnType<typeof createRenderApp>, body: unknown, secret = SECRET) =>
    service.app.request(STILLS_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [STUDIO_RENDER_SECRET_HEADER]: secret },
      body: JSON.stringify(body),
    });

  it('draws the frames asked for and answers them as JPEGs, in order', async () => {
    const { stills, asked } = fakeStills();
    const service = createRenderApp({ secret: SECRET, renderer: fakeRenderer().renderer, stills });

    const response = await ask(service, { freestyle, frames: [30, 90, 150] });

    expect(response.status).toBe(200);
    const answer = FreestyleStillsSchema.parse(await response.json());
    expect(answer.stills.map((still) => [...Buffer.from(still, 'base64')])).toEqual([
      [0xff, 0xd8, 30],
      [0xff, 0xd8, 90],
      [0xff, 0xd8, 150],
    ]);
    expect(asked).toEqual([{ video: freestyle, frames: [30, 90, 150] }]);
  });

  it('refuses a wrong secret, a bad ask and a service without stills', async () => {
    const { stills, asked } = fakeStills();
    const service = createRenderApp({ secret: SECRET, renderer: fakeRenderer().renderer, stills });
    expect((await ask(service, { freestyle, frames: [1] }, 'wrong')).status).toBe(401);
    expect((await ask(service, { freestyle, frames: [] })).status).toBe(400);
    expect((await ask(service, { frames: [1] })).status).toBe(400);
    expect(asked).toEqual([]);

    const none = createRenderApp({ secret: SECRET, renderer: fakeRenderer().renderer });
    expect((await ask(none, { freestyle, frames: [1] })).status).toBe(503);
  });

  it('draws one ask of stills at a time, however many come at once', async () => {
    let inHand = 0;
    let most = 0;
    const order: number[] = [];
    const stills: StillRenderer = {
      async stills(_video, frames) {
        inHand += 1;
        most = Math.max(most, inHand);
        await new Promise((resolve) => setTimeout(resolve, 5));
        order.push(frames[0] ?? -1);
        inHand -= 1;
        return frames.map(() => new Uint8Array([0xff, 0xd8]));
      },
    };
    const service = createRenderApp({ secret: SECRET, renderer: fakeRenderer().renderer, stills });

    const responses = await Promise.all(
      [1, 2, 3, 4, 5, 6].map(async (frame) => ask(service, { freestyle, frames: [frame] })),
    );

    // Six prompts at once had six Chromes fight over one container until the backend gave up.
    expect(responses.map((response) => response.status)).toEqual([200, 200, 200, 200, 200, 200]);
    expect(most).toBe(1);
    expect(order).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('draws the next ask of stills after one failed', async () => {
    let calls = 0;
    const stills: StillRenderer = {
      stills(_video, frames) {
        calls += 1;
        if (calls === 1) return Promise.reject(new Error('the module threw'));
        return Promise.resolve(frames.map(() => new Uint8Array([0xff, 0xd8])));
      },
    };
    const service = createRenderApp({ secret: SECRET, renderer: fakeRenderer().renderer, stills });

    const responses = await Promise.all(
      [1, 2].map(async (frame) => ask(service, { freestyle, frames: [frame] })),
    );

    expect(responses.map((response) => response.status)).toEqual([502, 200]);
  });

  it('answers 502 with the error when the stills fail', async () => {
    const { stills } = fakeStills(new Error('the module threw'));
    const service = createRenderApp({ secret: SECRET, renderer: fakeRenderer().renderer, stills });

    const response = await ask(service, { freestyle, frames: [1] });

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ code: 'STILLS_FAILED', message: 'the module threw' });
  });
});

describe('the slides of a «Пост» carousel', () => {
  const carousel: WordPostCarousel = {
    cover: 'Слова, яких тобі бракувало.',
    words: [
      {
        word: 'нехлюй',
        stress: 4,
        pos: 'іменник, чоловічий рід',
        meaning: 'Недбала людина.',
        example: '«Ти ледар, нехлюй і сачок».',
        author: 'Всеволод Нестайко',
        band: 'РІДКІСТЬ 4 · 1 / 1',
      },
    ],
    slogan: 'Тримай слово.',
    date: '15.12.2026',
  };
  const PNG = [0x89, 0x50, 0x4e, 0x47];

  function fakePostStills(outcome: Error | 'slides' = 'slides') {
    const asked: WordPostCarousel[] = [];
    const postStills: PostStillRenderer = {
      postStills(given) {
        asked.push(given);
        if (outcome instanceof Error) return Promise.reject(outcome);
        return Promise.resolve([0, 1, 2].map((slide) => new Uint8Array([...PNG, slide])));
      },
    };
    return { postStills, asked };
  }

  const ask = (service: ReturnType<typeof createRenderApp>, body: unknown, secret = SECRET) =>
    service.app.request(POST_STILLS_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [STUDIO_RENDER_SECRET_HEADER]: secret },
      body: JSON.stringify(body),
    });

  it('draws every slide of the carousel and answers them as PNGs, in order', async () => {
    const { postStills, asked } = fakePostStills();
    const service = createRenderApp({
      secret: SECRET,
      renderer: fakeRenderer().renderer,
      postStills,
    });

    const response = await ask(service, carousel);

    expect(response.status).toBe(200);
    const answer = PostStillsSchema.parse(await response.json());
    expect(answer.stills.map((still) => [...Buffer.from(still, 'base64')])).toEqual([
      [...PNG, 0],
      [...PNG, 1],
      [...PNG, 2],
    ]);
    expect(asked).toEqual([carousel]);
  });

  it('refuses a wrong secret, a carousel it cannot read and a service that draws none', async () => {
    const { postStills, asked } = fakePostStills();
    const service = createRenderApp({
      secret: SECRET,
      renderer: fakeRenderer().renderer,
      postStills,
    });
    expect((await ask(service, carousel, 'wrong')).status).toBe(401);
    expect((await ask(service, { ...carousel, words: [] })).status).toBe(400);
    expect(asked).toEqual([]);

    const none = createRenderApp({ secret: SECRET, renderer: fakeRenderer().renderer });
    expect((await ask(none, carousel)).status).toBe(503);
  });

  it('waits for the free-style stills in hand: one Chrome at a time', async () => {
    let inHand = 0;
    let most = 0;
    const busy = async () => {
      inHand += 1;
      most = Math.max(most, inHand);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inHand -= 1;
    };
    const stills: StillRenderer = {
      async stills(_video, frames) {
        await busy();
        return frames.map(() => new Uint8Array([0xff, 0xd8]));
      },
    };
    const postStills: PostStillRenderer = {
      async postStills() {
        await busy();
        return [0, 1, 2].map(() => new Uint8Array(PNG));
      },
    };
    const service = createRenderApp({
      secret: SECRET,
      renderer: fakeRenderer().renderer,
      stills,
      postStills,
    });
    const freestyle: FreestyleVideo = {
      module: 'function Video({ h }) { return h("svg"); }',
      seconds: 8,
      size: '9:16',
      screenshots: [],
      endCard: true,
      look: 'clean',
    };

    const responses = await Promise.all([
      service.app.request(STILLS_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [STUDIO_RENDER_SECRET_HEADER]: SECRET },
        body: JSON.stringify({ freestyle, frames: [1] }),
      }),
      ask(service, carousel),
    ]);

    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(most).toBe(1);
  });

  it('answers 502 with the error when the slides fail', async () => {
    const { postStills } = fakePostStills(new Error('no Chrome'));
    const service = createRenderApp({
      secret: SECRET,
      renderer: fakeRenderer().renderer,
      postStills,
    });

    const response = await ask(service, carousel);

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ code: 'STILLS_FAILED', message: 'no Chrome' });
  });
});
