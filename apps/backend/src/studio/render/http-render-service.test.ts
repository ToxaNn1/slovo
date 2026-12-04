import {
  DEFAULT_OVERLAY,
  STUDIO_RENDER_SECRET_HEADER,
  type FreestyleVideo,
  type RenderJob,
} from '@slovo/contracts/studio';
import { describe, expect, it } from 'vitest';

import { httpRenderService, type RenderClock } from './http-render-service';

/** A clock whose waits pass at once and move its time on. */
function fakeClock() {
  let time = 0;
  const waits: number[] = [];
  const clock: RenderClock = {
    now: () => time,
    sleep: (ms) => {
      waits.push(ms);
      time += ms;
      return Promise.resolve();
    },
  };
  return { clock, waits };
}

/** What `fetch` throws while a sleeping Railway service wakes: no connection yet. */
const asleep = () => Promise.reject(new TypeError('fetch failed'));

const job: RenderJob = {
  kind: 'overlay',
  renderId: '5f8e1a52-6b0d-4a3e-9d2c-0f0e5d0c9b11',
  overlay: DEFAULT_OVERLAY,
  source: { url: 'https://r2.studio.test/get/source.mp4', seconds: 4, width: 1080, height: 1920 },
  size: '9:16',
  uploadUrl: 'https://r2.studio.test/put/studio/renders/x.mp4',
  callbackUrl: 'https://studio.slovo.test/api/render-callback',
};

describe('studio-render over HTTP', () => {
  it('posts the job with the shared secret', async () => {
    const asked: Request[] = [];
    const service = httpRenderService('https://render.slovo.test', 'the-secret', (input, init) => {
      asked.push(new Request(input, init));
      return Promise.resolve(new Response(null, { status: 202 }));
    });
    await service.start(job);
    expect(asked).toHaveLength(1);
    expect(asked[0]?.url).toBe('https://render.slovo.test/jobs');
    expect(asked[0]?.method).toBe('POST');
    expect(asked[0]?.headers.get(STUDIO_RENDER_SECRET_HEADER)).toBe('the-secret');
    expect(await asked[0]?.json()).toEqual(job);
  });

  it('rejects unless the service took the job', async () => {
    const service = httpRenderService('https://render.slovo.test', 'the-secret', () =>
      Promise.resolve(new Response(null, { status: 401 })),
    );
    await expect(service.start(job)).rejects.toThrow('studio-render answered 401');
  });

  it('retries while the sleeping service wakes, waiting longer each time', async () => {
    const { clock, waits } = fakeClock();
    let calls = 0;
    const service = httpRenderService(
      'https://render.slovo.test',
      'the-secret',
      () => {
        calls += 1;
        return calls < 4 ? asleep() : Promise.resolve(new Response(null, { status: 202 }));
      },
      clock,
    );
    await service.start(job);
    expect(calls).toBe(4);
    expect(waits).toHaveLength(3);
    expect(waits[1]).toBeGreaterThan(waits[0] ?? Infinity);
    expect(waits[2]).toBeGreaterThan(waits[1] ?? Infinity);
  });

  it('gives up once the minute to wake has run out', async () => {
    const { clock, waits } = fakeClock();
    const service = httpRenderService('https://render.slovo.test', 'the-secret', asleep, clock);
    await expect(service.start(job)).rejects.toThrow('fetch failed');
    const waited = waits.reduce((sum, ms) => sum + ms, 0);
    expect(waited).toBeLessThanOrEqual(60_000);
    expect(waited).toBeGreaterThan(50_000);
  });

  it('does not retry an answer', async () => {
    const { clock } = fakeClock();
    let calls = 0;
    const service = httpRenderService(
      'https://render.slovo.test',
      'the-secret',
      () => {
        calls += 1;
        return Promise.resolve(new Response(null, { status: 500 }));
      },
      clock,
    );
    await expect(service.start(job)).rejects.toThrow('studio-render answered 500');
    expect(calls).toBe(1);
  });
});

describe('stills from studio-render', () => {
  const video: FreestyleVideo = {
    module: 'function Video({ h }) { return h("svg"); }',
    seconds: 8,
    size: '9:16',
    screenshots: [],
    endCard: false,
    look: 'clean',
  };

  it('asks for the frames with the shared secret and decodes the JPEGs', async () => {
    const asked: Request[] = [];
    const service = httpRenderService('https://render.slovo.test', 'the-secret', (input, init) => {
      asked.push(new Request(input, init));
      const stills = [Buffer.from([0xff, 0xd8, 1]), Buffer.from([0xff, 0xd8, 2])];
      return Promise.resolve(
        Response.json({ stills: stills.map((still) => still.toString('base64')) }),
      );
    });

    const stills = await service.stills(video, [3, 9]);

    expect(stills.map((still) => [...still])).toEqual([
      [0xff, 0xd8, 1],
      [0xff, 0xd8, 2],
    ]);
    expect(asked[0]?.url).toBe('https://render.slovo.test/stills');
    expect(asked[0]?.headers.get(STUDIO_RENDER_SECRET_HEADER)).toBe('the-secret');
    expect(await asked[0]?.json()).toEqual({ freestyle: video, frames: [3, 9] });
  });

  it('rejects with the reason when the service could not draw them', async () => {
    const service = httpRenderService('https://render.slovo.test', 'the-secret', () =>
      Promise.resolve(
        Response.json({ code: 'STILLS_FAILED', message: 'the module threw' }, { status: 502 }),
      ),
    );
    await expect(service.stills(video, [3])).rejects.toThrow(
      'studio-render answered 502: the module threw',
    );
  });

  it('rejects with the status alone when the answer says nothing', async () => {
    const service = httpRenderService('https://render.slovo.test', 'the-secret', () =>
      Promise.resolve(new Response('Bad Gateway', { status: 502 })),
    );
    await expect(service.stills(video, [3])).rejects.toThrow(/^studio-render answered 502$/);
  });

  it('retries while the sleeping service wakes', async () => {
    const { clock } = fakeClock();
    let calls = 0;
    const service = httpRenderService(
      'https://render.slovo.test',
      'the-secret',
      () => {
        calls += 1;
        return calls < 3
          ? asleep()
          : Promise.resolve(Response.json({ stills: [Buffer.from([7]).toString('base64')] }));
      },
      clock,
    );
    const stills = await service.stills(video, [3]);
    expect(stills.map((still) => [...still])).toEqual([[7]]);
    expect(calls).toBe(3);
  });

  it('gives up once the time for stills has run out', async () => {
    const { clock, waits } = fakeClock();
    const service = httpRenderService('https://render.slovo.test', 'the-secret', asleep, clock);
    await expect(service.stills(video, [3])).rejects.toThrow('fetch failed');
    const waited = waits.reduce((sum, ms) => sum + ms, 0);
    expect(waited).toBeLessThanOrEqual(290_000);
    expect(waited).toBeGreaterThan(280_000);
  });
});
