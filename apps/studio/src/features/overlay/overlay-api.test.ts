import {
  DEFAULT_OVERLAY,
  type OverlayRender,
  type Source,
  STUDIO_WRITE_HEADER,
} from '@slovo/contracts/studio';
import { expect, test } from 'vitest';

import { httpOverlayApi } from './overlay-api';

const source: Source = {
  id: '5b0c7e2a-1d3f-4b8e-9a61-2f4c8d9e0a12',
  name: 'кіт.mp4',
  mime: 'video/mp4',
  bytes: 1000,
  seconds: 12.5,
  width: 720,
  height: 1280,
  createdAt: '2026-11-29T10:00:00.000Z',
};
const render: OverlayRender = {
  id: '9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f',
  source,
  overlay: DEFAULT_OVERLAY,
  size: '9:16',
  createdAt: '2026-11-29T10:01:00.000Z',
  state: { status: 'queued', position: 1, etaSeconds: 40 },
};

function recorder(reply: unknown, status = 200) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetcher: typeof fetch = (input, init) => {
    calls.push({ url: typeof input === 'string' ? input : '', init });
    return Promise.resolve(Response.json(reply, { status }));
  };
  return { calls, fetcher };
}

const header = (init: RequestInit | undefined, name: string) =>
  new Headers(init?.headers).get(name);

test('a source goes up as the raw file with its facts in the query, as a write', async () => {
  const { calls, fetcher } = recorder(source, 201);
  const file = new Blob([new Uint8Array(1000)], { type: 'video/mp4' });
  const made = await httpOverlayApi(fetcher).uploadSource({
    file,
    mime: 'video/mp4',
    facts: { name: 'кіт.mp4', seconds: 12.5, width: 720, height: 1280 },
  });
  expect(made).toEqual(source);
  const [call] = calls;
  const url = new URL(call?.url ?? '', 'http://studio.test');
  expect(url.pathname).toBe('/api/overlays/sources');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    name: 'кіт.mp4',
    seconds: '12.5',
    width: '720',
    height: '1280',
  });
  expect(call?.init?.method).toBe('PUT');
  expect(call?.init?.body).toBe(file);
  expect(header(call?.init, 'content-type')).toBe('video/mp4');
  expect(header(call?.init, STUDIO_WRITE_HEADER)).toBe('1');
});

test('a refused source upload is an error naming the status', async () => {
  const { fetcher } = recorder({ code: 'TOO_LARGE' }, 413);
  await expect(
    httpOverlayApi(fetcher).uploadSource({
      file: new Blob(['x']),
      mime: 'video/quicktime',
      facts: { name: 'a.mov', seconds: 1, width: 16, height: 16 },
    }),
  ).rejects.toThrow('413');
});

test('an overlay Render is queued, read and given the browser’s MP4', async () => {
  const queued = recorder(render, 201);
  const api = httpOverlayApi(queued.fetcher);
  await api.requestOverlayRender({ sourceId: source.id, overlay: DEFAULT_OVERLAY, size: '1:1' });
  expect(queued.calls[0]?.url).toBe('/api/overlays/renders');
  expect(
    JSON.parse(typeof queued.calls[0]?.init?.body === 'string' ? queued.calls[0].init.body : ''),
  ).toEqual({
    sourceId: source.id,
    overlay: DEFAULT_OVERLAY,
    size: '1:1',
  });

  const read = recorder(render);
  expect(await httpOverlayApi(read.fetcher).overlayRender(render.id)).toEqual(render);
  expect(read.calls[0]?.url).toBe(`/api/overlays/renders/${render.id}`);

  const done = {
    ...render,
    state: {
      status: 'done',
      by: 'browser',
      url: 'https://r2.test/b.mp4',
      seconds: 12.5,
      group: 'sent',
    },
  };
  const upload = recorder(done);
  const video = new Blob(['mp4'], { type: 'video/mp4' });
  expect(await httpOverlayApi(upload.fetcher).uploadOverlayVideo(render.id, video)).toEqual(done);
  expect(upload.calls[0]?.url).toBe(`/api/overlays/renders/${render.id}/video`);
  expect(upload.calls[0]?.init?.method).toBe('PUT');
  expect(upload.calls[0]?.init?.body).toBe(video);
  expect(header(upload.calls[0]?.init, 'content-type')).toBe('video/mp4');
});
