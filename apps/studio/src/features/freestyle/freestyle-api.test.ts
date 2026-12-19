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

test("a Scenario's video posts to the Scenario as a write and reads the item back", async () => {
  const { calls, fetcher } = recorder(item, 201);
  const result = await httpFreestyleApi(fetcher).scenarioVideo('g-1', 2);
  expect(result).toEqual({ kind: 'ready', item });
  const [call] = calls;
  expect(call?.url).toBe('/api/generations/g-1/scenarios/2/video');
  expect(call?.init?.method).toBe('POST');
  expect(header(call?.init, STUDIO_WRITE_HEADER)).toBe('1');
});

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

/** A server that answers each call with the next of `replies`, and stays on the last. */
function server(replies: { body: unknown; status: number }[]) {
  const calls: { url: string; method: string }[] = [];
  const fetcher: typeof fetch = (input, init) => {
    calls.push({ url: typeof input === 'string' ? input : '', method: init?.method ?? 'GET' });
    const reply = replies[Math.min(calls.length, replies.length) - 1];
    return Promise.resolve(Response.json(reply?.body, { status: reply?.status ?? 500 }));
  };
  return { calls, fetcher };
}

const at = (
  status: 'generating' | 'ready' | 'failed',
  version: number,
  error: string | null = null,
) =>
  ({ ...item, freestyle: { ...item.freestyle, status, version, error } }) satisfies FreestyleItem;
const instant = { everyMs: 3000, patienceMs: 9000, wait: () => Promise.resolve() };

test('a new video answered as generating is polled until Claude has written it', async () => {
  const { calls, fetcher } = server([
    { body: { ...at('generating', 0), video: null }, status: 201 },
    { body: { ...at('generating', 0), video: null }, status: 200 },
    { body: at('ready', 1), status: 200 },
  ]);
  const result = await httpFreestyleApi(fetcher, instant).createFreestyle(item.freestyle.request);
  expect(result).toEqual({ kind: 'ready', item: at('ready', 1) });
  expect(calls).toEqual([
    { url: '/api/freestyle', method: 'POST' },
    { url: `/api/freestyle/${ID}`, method: 'GET' },
    { url: `/api/freestyle/${ID}`, method: 'GET' },
  ]);
});

test('a new video Claude could not write fails with the server words', async () => {
  const { fetcher } = server([
    { body: { ...at('generating', 0), video: null }, status: 201 },
    { body: { ...at('failed', 0, 'Claude двічі…'), video: null }, status: 200 },
  ]);
  expect(await httpFreestyleApi(fetcher, instant).createFreestyle(item.freestyle.request)).toEqual({
    kind: 'failed',
    message: 'Claude двічі…',
    item: { ...at('failed', 0, 'Claude двічі…'), video: null },
  });
});

test('a rewrite that came back on the same version kept the old module and says why', async () => {
  const { calls, fetcher } = server([
    { body: at('generating', 1), status: 202 },
    { body: at('ready', 1, 'Claude не відповів.'), status: 200 },
  ]);
  expect(await httpFreestyleApi(fetcher, instant).rewriteFreestyle(ID, 'швидше')).toEqual({
    kind: 'failed',
    message: 'Claude не відповів.',
    item: at('ready', 1, 'Claude не відповів.'),
  });
  expect(calls[0]).toEqual({ url: `/api/freestyle/${ID}/rewrite`, method: 'POST' });
});

test('a repair polled to a new version is the repaired video', async () => {
  const { fetcher } = server([
    { body: at('generating', 1), status: 202 },
    { body: at('ready', 2), status: 200 },
  ]);
  expect(
    await httpFreestyleApi(fetcher, instant).repairFreestyle(ID, { version: 1, error: 'x' }),
  ).toEqual({ kind: 'ready', item: at('ready', 2) });
});

test('the page stops waiting for a video that never leaves generating', async () => {
  const { fetcher } = server([{ body: { ...at('generating', 0), video: null }, status: 201 }]);
  await expect(
    httpFreestyleApi(fetcher, instant).createFreestyle(item.freestyle.request),
  ).rejects.toThrow(/still writing/);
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

test('the fake keeps the module of a rewrite Claude failed and says why', async () => {
  let call = 0;
  const api = fakeFreestyleApi({
    answer: () =>
      call++ === 0 ? { kind: 'module' } : { kind: 'failed', message: 'Claude не відповів' },
  });
  const made = await api.createFreestyle(item.freestyle.request);
  if (made.kind !== 'ready') throw new Error('not ready');
  const rewritten = await api.rewriteFreestyle(made.item.freestyle.id, 'синє небо');
  expect(rewritten).toMatchObject({ kind: 'failed', message: 'Claude не відповів' });
  expect(rewritten.kind === 'failed' && rewritten.item?.freestyle.version).toBe(1);
});

test('lists the free-style videos the server keeps, as it orders them', async () => {
  const { calls, fetcher } = recorder({ items: [item] });
  const listed = await httpFreestyleApi(fetcher).listFreestyles();
  expect(calls.map((call) => call.url)).toEqual(['/api/freestyle']);
  expect(listed).toEqual([item]);
});

test('the fake lists the videos it made, newest first', async () => {
  const api = fakeFreestyleApi();
  const { request } = item.freestyle;
  await api.createFreestyle({ ...request, prompt: 'перше' });
  await api.createFreestyle({ ...request, prompt: 'друге' });
  const listed = await api.listFreestyles();
  expect(listed.map((entry) => entry.freestyle.request.prompt)).toEqual(['друге', 'перше']);
});
