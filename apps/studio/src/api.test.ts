import { STUDIO_WRITE_HEADER } from '@slovo/contracts/studio';
import { expect, test } from 'vitest';

import { fakeStudioApi, httpStudioApi } from './api';

function server(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetcher: typeof fetch = (input, init) => {
    calls.push({ url: typeof input === 'string' ? input : '', init });
    return Promise.resolve(Response.json(body, { status }));
  };
  return { calls, fetcher };
}

const session = { expiresAt: '2027-03-01T00:00:00.000Z' };

test('a browser with no session reads as null, and a live one as the session', async () => {
  expect(await httpStudioApi(server(401, {}).fetcher).session()).toBeNull();

  const live = server(200, session);
  expect(await httpStudioApi(live.fetcher).session()).toEqual(session);
  expect(live.calls[0]?.url).toBe('/api/session');
  expect(live.calls[0]?.init?.credentials).toBe('same-origin');
});

test('a broken session call or a malformed session is an error', async () => {
  await expect(httpStudioApi(server(500, {}).fetcher).session()).rejects.toThrow(
    'GET /api/session: 500',
  );
  await expect(
    httpStudioApi(server(200, { expiresAt: 'soon' }).fetcher).session(),
  ).rejects.toThrow();
});

test('signing in posts the password as a write and gives the session back', async () => {
  const ok = server(200, session);
  expect(await httpStudioApi(ok.fetcher).signIn({ password: 'секрет' })).toEqual({
    kind: 'signed-in',
    session,
  });
  const [call] = ok.calls;
  expect(call?.url).toBe('/api/session');
  expect(call?.init?.method).toBe('POST');
  expect(call?.init?.body).toBe(JSON.stringify({ password: 'секрет' }));
  const headers = new Headers(call?.init?.headers);
  expect(headers.get(STUDIO_WRITE_HEADER)).toBe('1');
  expect(headers.get('content-type')).toBe('application/json');
});

test('a wrong password is its own answer, any other refusal an error', async () => {
  expect(await httpStudioApi(server(401, {}).fetcher).signIn({ password: 'x' })).toEqual({
    kind: 'wrong-password',
  });
  await expect(httpStudioApi(server(429, {}).fetcher).signIn({ password: 'x' })).rejects.toThrow(
    'POST /api/session: 429',
  );
});

test('the studio API joins every feature’s calls over the same fetcher', async () => {
  const words = server(200, []);
  const api = httpStudioApi(words.fetcher);
  expect(await api.words('кава')).toEqual([]);
  expect(await api.tracks()).toEqual([]);
  expect(words.calls.map((call) => call.url)).toEqual([
    '/api/words?q=%D0%BA%D0%B0%D0%B2%D0%B0',
    '/api/music',
  ]);
});

test('the fake signs in with its one password only, and keeps the session', async () => {
  const api = fakeStudioApi({ password: 'pass', expiresAt: session.expiresAt });
  expect(await api.session()).toBeNull();
  expect(await api.signIn({ password: 'nope' })).toEqual({ kind: 'wrong-password' });
  expect(await api.session()).toBeNull();
  expect(await api.signIn({ password: 'pass' })).toEqual({ kind: 'signed-in', session });
  expect(await api.session()).toEqual(session);
  expect(await fakeStudioApi({ password: 'p', signedIn: true }).session()).toEqual(session);
});
