import { type Rating, STUDIO_WRITE_HEADER } from '@slovo/contracts/studio';
import { expect, test } from 'vitest';

import { httpHistoryApi } from './history-api';

function server(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetcher: typeof fetch = (input, init) => {
    calls.push({ url: typeof input === 'string' ? input : '', init });
    return Promise.resolve(Response.json(body, { status }));
  };
  return { calls, fetcher };
}

const empty = { items: [], next: null };

test('the first page asks with no query; a search and a cursor go in the query string', async () => {
  const { calls, fetcher } = server(200, empty);
  const api = httpHistoryApi(fetcher);
  expect(await api.history({ q: '', cursor: null })).toEqual(empty);
  await api.history({ q: 'кава', cursor: null });
  await api.history({ q: '', cursor: '20' });
  await api.history({ q: 'а б', cursor: '40' });
  expect(calls.map((call) => call.url)).toEqual([
    '/api/history',
    '/api/history?q=%D0%BA%D0%B0%D0%B2%D0%B0',
    '/api/history?cursor=20',
    '/api/history?q=%D0%B0+%D0%B1&cursor=40',
  ]);
  expect(calls[0]?.init?.credentials).toBe('same-origin');
});

test('a failed history call is an error naming the status', async () => {
  await expect(
    httpHistoryApi(server(503, {}).fetcher).history({ q: '', cursor: null }),
  ).rejects.toThrow('GET /api/history: 503');
});

test('a rating is put on its Scenario as a write, and a refusal is an error', async () => {
  const rating: Rating = { verdict: 'bad', reason: 'задовго' };
  const { calls, fetcher } = server(200, rating);
  await httpHistoryApi(fetcher).rate('a/b', 2, rating);
  const [call] = calls;
  expect(call?.url).toBe('/api/generations/a%2Fb/ratings/2');
  expect(call?.init?.method).toBe('PUT');
  expect(call?.init?.body).toBe(JSON.stringify(rating));
  expect(new Headers(call?.init?.headers).get(STUDIO_WRITE_HEADER)).toBe('1');

  await expect(httpHistoryApi(server(404, {}).fetcher).rate('g', 0, rating)).rejects.toThrow(
    'PUT /api/generations/:id/ratings/:scenario: 404',
  );
});
