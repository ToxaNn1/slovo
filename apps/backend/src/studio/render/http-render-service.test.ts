import {
  normScenario,
  STUDIO_RENDER_SECRET_HEADER,
  type FreestyleVideo,
  type RenderJob,
} from '@slovo/contracts/studio';
import { describe, expect, it } from 'vitest';

import { httpRenderService } from './http-render-service';

const job: RenderJob = {
  renderId: '5f8e1a52-6b0d-4a3e-9d2c-0f0e5d0c9b11',
  scenario: normScenario({ scenes: [{ type: 'end', dur: 3 }] }),
  size: '9:16',
  music: null,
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
});
