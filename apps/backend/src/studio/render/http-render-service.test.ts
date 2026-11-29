import { normScenario, STUDIO_RENDER_SECRET_HEADER, type RenderJob } from '@slovo/contracts/studio';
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
