import { type Render, STUDIO_WRITE_HEADER } from '@slovo/contracts/studio';
import { expect, test } from 'vitest';

import { httpRenderApi } from './render-api';

const render: Render = {
  id: '9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f',
  generationId: '5b0c7e2a-1d3f-4b8e-9a61-2f4c8d9e0a12',
  scenario: 0,
  size: '9:16',
  createdAt: '2026-11-29T10:01:00.000Z',
  state: {
    status: 'done',
    by: 'browser',
    url: 'https://r2.test/browser.mp4',
    seconds: 10,
    group: 'sent',
  },
};

function recorder(reply: unknown, status = 200) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetcher: typeof fetch = (input, init) => {
    calls.push({ url: typeof input === 'string' ? input : '', init });
    return Promise.resolve(Response.json(reply, { status }));
  };
  return { calls, fetcher };
}

test('the browser video goes up as the raw MP4 to the render, as a write', async () => {
  const { calls, fetcher } = recorder(render);
  const blob = new Blob([new Uint8Array(100)], { type: 'video/mp4' });
  const done = await httpRenderApi(fetcher).uploadBrowserVideo(render.id, { blob, seconds: 10 });
  expect(done).toEqual(render);
  const [call] = calls;
  expect(call?.url).toBe(`/api/renders/${render.id}/video`);
  expect(call?.init?.method).toBe('PUT');
  expect(call?.init?.body).toBe(blob);
  expect(new Headers(call?.init?.headers).get('content-type')).toBe('video/mp4');
  expect(new Headers(call?.init?.headers).get(STUDIO_WRITE_HEADER)).toBe('1');
});

test('a refused browser video is an error naming the status', async () => {
  const { fetcher } = recorder({ code: 'TOO_LARGE' }, 413);
  await expect(
    httpRenderApi(fetcher).uploadBrowserVideo(render.id, { blob: new Blob(['x']), seconds: 1 }),
  ).rejects.toThrow('413');
});

test('«Надіслати ще раз» posts the Render to the group as a write, and a failed post is an error', async () => {
  const sent = recorder({ group: 'sent' });
  await httpRenderApi(sent.fetcher).sendToGroup(render.id);
  const [call] = sent.calls;
  expect(call?.url).toBe(`/api/renders/${render.id}/group`);
  expect(call?.init?.method).toBe('POST');
  expect(new Headers(call?.init?.headers).get(STUDIO_WRITE_HEADER)).toBe('1');

  const failed = recorder({ code: 'GROUP_POST_FAILED' }, 502);
  await expect(httpRenderApi(failed.fetcher).sendToGroup(render.id)).rejects.toThrow('502');
});
