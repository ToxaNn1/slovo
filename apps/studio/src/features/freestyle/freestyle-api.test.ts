import {
  type FreestyleItem,
  type FreestyleRender,
  STUDIO_WRITE_HEADER,
} from '@slovo/contracts/studio';
import { SAMPLE_FREESTYLE_MODULE } from '@slovo/studio-scenes';
import { expect, test } from 'vitest';

import { StudioUpdatedError } from '../../answer';
import { fakeFreestyleApi, httpFreestyleApi } from './freestyle-api';

const ID = '5b0c7e2a-1d3f-4b8e-9a61-2f4c8d9e0a12';
const item: FreestyleItem = {
  freestyle: {
    id: ID,
    createdAt: '2026-11-29T10:00:00.000Z',
    request: {
      prompt: 'кіт іде',
      seconds: 10,
      size: '9:16',
      screenshots: [],
      endCard: true,
      look: 'clean',
      post: null,
    },
    status: 'ready',
    error: null,
    module: SAMPLE_FREESTYLE_MODULE,
    version: 1,
    repaired: false,
    costUsd: 0.21,
    rating: null,
  },
  video: {
    module: SAMPLE_FREESTYLE_MODULE,
    seconds: 10,
    size: '9:16',
    screenshots: [],
    endCard: true,
    look: 'clean',
  },
  renders: [],
};
const render: FreestyleRender = {
  id: '9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f',
  freestyleId: ID,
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

/** The JSON body a call sent. */
const sent = (body: unknown): unknown => JSON.parse(typeof body === 'string' ? body : 'null');

const header = (init: RequestInit | undefined, name: string) =>
  new Headers(init?.headers).get(name);

test('a new video posts its request as a write and reads the item back', async () => {
  const { calls, fetcher } = recorder(item, 201);
  const result = await httpFreestyleApi(fetcher).createFreestyle(item.freestyle.request);
  expect(result).toEqual({ kind: 'ready', item });
  const [call] = calls;
  expect(call?.url).toBe('/api/freestyle');
  expect(call?.init?.method).toBe('POST');
  expect(header(call?.init, STUDIO_WRITE_HEADER)).toBe('1');
  expect(sent(call?.init?.body)).toEqual(item.freestyle.request);
});

test('a made video whose answer this bundle cannot read asks for a reload', async () => {
  // 01.12: the server added `look`; a tab with the previous bundle refused the item.
  const later = { ...item, freestyle: { ...item.freestyle, laterField: 'new' } };
  const { fetcher } = recorder(later, 201);
  await expect(httpFreestyleApi(fetcher).createFreestyle(item.freestyle.request)).rejects.toThrow(
    StudioUpdatedError,
  );
});

test('a cap refuses with its words, and a refused module fails with the item kept', async () => {
  const refused = recorder({ code: 'DAILY_LIMIT', message: 'На сьогодні все.' }, 429);
  expect(await httpFreestyleApi(refused.fetcher).createFreestyle(item.freestyle.request)).toEqual({
    kind: 'refused',
    message: 'На сьогодні все.',
  });
  const failed = { ...item, freestyle: { ...item.freestyle, status: 'failed', error: 'ні' } };
  const bad = recorder({ code: 'MODULE_REFUSED', message: 'Claude двічі…', item: failed }, 502);
  expect(await httpFreestyleApi(bad.fetcher).rewriteFreestyle(ID, 'швидше')).toEqual({
    kind: 'failed',
    message: 'Claude двічі…',
    item: failed,
  });
  expect(bad.calls[0]?.url).toBe(`/api/freestyle/${ID}/rewrite`);
  expect(sent(bad.calls[0]?.init?.body)).toEqual({ note: 'швидше' });
});

test('a repair sends the version and the error; a spent repair says so', async () => {
  const spent = recorder({ code: 'REPAIR_SPENT', message: 'Опиши, що змінити.' }, 409);
  const result = await httpFreestyleApi(spent.fetcher).repairFreestyle(ID, {
    version: 1,
    error: 'x is not defined',
  });
  expect(result).toEqual({ kind: 'refused', message: 'Опиши, що змінити.' });
  expect(spent.calls[0]?.url).toBe(`/api/freestyle/${ID}/repair`);
  expect(sent(spent.calls[0]?.init?.body)).toEqual({
    version: 1,
    error: 'x is not defined',
  });
});

test('a rating, a render, its state and the browser video go to their own paths', async () => {
  const rated = recorder({
    ...item,
    freestyle: { ...item.freestyle, rating: { verdict: 'good', reason: '' } },
  });
  await httpFreestyleApi(rated.fetcher).rateFreestyle(ID, { verdict: 'good', reason: '' });
  expect(rated.calls[0]?.url).toBe(`/api/freestyle/${ID}/rating`);

  const queued = recorder(render, 201);
  expect(await httpFreestyleApi(queued.fetcher).requestFreestyleRender(ID, '1:1')).toEqual(render);
  expect(queued.calls[0]?.url).toBe(`/api/freestyle/${ID}/renders`);
  expect(sent(queued.calls[0]?.init?.body)).toEqual({ size: '1:1' });

  const polled = recorder(render);
  await httpFreestyleApi(polled.fetcher).freestyleRender(render.id);
  expect(polled.calls[0]?.url).toBe(`/api/freestyle/renders/${render.id}`);

  const uploaded = recorder(render);
  await httpFreestyleApi(uploaded.fetcher).uploadFreestyleVideo(render.id, new Blob(['mp4']));
  expect(uploaded.calls[0]?.url).toBe(`/api/freestyle/renders/${render.id}/video`);
  expect(uploaded.calls[0]?.init?.method).toBe('PUT');
  expect(header(uploaded.calls[0]?.init, 'content-type')).toBe('video/mp4');
});

test('the fake writes the sample module, rewrites into a new version and repairs once', async () => {
  const api = fakeFreestyleApi();
  const made = await api.createFreestyle(item.freestyle.request);
  if (made.kind !== 'ready') throw new Error('not ready');
  expect(made.item.video?.module).toBe(SAMPLE_FREESTYLE_MODULE);
  const id = made.item.freestyle.id;
  const rewritten = await api.rewriteFreestyle(id, 'синє небо');
  expect(rewritten.kind === 'ready' && rewritten.item.freestyle.version).toBe(2);
  const repaired = await api.repairFreestyle(id, { version: 2, error: 'boom' });
  expect(repaired.kind === 'ready' && repaired.item.freestyle).toMatchObject({
    version: 3,
    repaired: true,
  });
  expect((await api.repairFreestyle(id, { version: 3, error: 'boom' })).kind).toBe('refused');
  expect(api.notes).toEqual(['синє небо']);
});
