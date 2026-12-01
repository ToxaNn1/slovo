import { MUSIC_BYTES, type MusicTrack, STUDIO_WRITE_HEADER } from '@slovo/contracts/studio';
import { expect, test } from 'vitest';

import { StudioUpdatedError } from '../../answer';

import { checkMusicFile, fakeMusicApi, httpMusicApi } from './music-api';

function server(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetcher: typeof fetch = (input, init) => {
    calls.push({ url: typeof input === 'string' ? input : '', init });
    return Promise.resolve(Response.json(body, { status }));
  };
  return { calls, fetcher };
}

const track: MusicTrack = {
  id: '9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f',
  name: 'Ранок.mp3',
  mime: 'audio/mpeg',
  bytes: 1000,
  seconds: 30,
};

test('a file’s format comes from the browser, a synonym, or else its extension', () => {
  expect(checkMusicFile({ name: 'x.bin', type: 'audio/wav', size: 1 })).toEqual({
    kind: 'ok',
    mime: 'audio/wav',
  });
  expect(checkMusicFile({ name: 'x', type: 'audio/mp3', size: 1 })).toEqual({
    kind: 'ok',
    mime: 'audio/mpeg',
  });
  expect(checkMusicFile({ name: 'Пісня.M4A', type: '', size: 1 })).toEqual({
    kind: 'ok',
    mime: 'audio/x-m4a',
  });
  expect(checkMusicFile({ name: 'notes.txt', type: 'text/plain', size: 1 })).toEqual({
    kind: 'wrong-format',
  });
  expect(checkMusicFile({ name: 'noextension', type: '', size: 1 })).toEqual({
    kind: 'wrong-format',
  });
});

test('a file over the limit is too big, one at the limit is fine', () => {
  expect(checkMusicFile({ name: 'a.mp3', type: '', size: MUSIC_BYTES + 1 })).toEqual({
    kind: 'too-big',
  });
  expect(checkMusicFile({ name: 'a.mp3', type: '', size: MUSIC_BYTES }).kind).toBe('ok');
});

test('the library is read and parsed track by track', async () => {
  const { calls, fetcher } = server(200, [track]);
  expect(await httpMusicApi(fetcher).tracks()).toEqual([track]);
  expect(calls[0]?.url).toBe('/api/music');
});

test('a failed library call, a non-list or a bad track is an error', async () => {
  await expect(httpMusicApi(server(500, []).fetcher).tracks()).rejects.toThrow(
    'GET /api/music: 500',
  );
  await expect(httpMusicApi(server(200, { tracks: [] }).fetcher).tracks()).rejects.toThrow(
    StudioUpdatedError,
  );
  await expect(httpMusicApi(server(200, [{ ...track, id: 'x' }]).fetcher).tracks()).rejects.toThrow(
    StudioUpdatedError,
  );
});

test('an upload goes as a form write with the file under its mime and its length', async () => {
  const { calls, fetcher } = server(200, track);
  const file = new Blob(['abc']);
  const done = await httpMusicApi(fetcher).uploadTrack({
    file,
    name: 'Ранок.mp3',
    mime: 'audio/mpeg',
    seconds: 30,
  });
  expect(done).toEqual(track);
  const [call] = calls;
  expect(call?.url).toBe('/api/music');
  expect(call?.init?.method).toBe('POST');
  expect(new Headers(call?.init?.headers).get(STUDIO_WRITE_HEADER)).toBe('1');
  const body = call?.init?.body;
  if (!(body instanceof FormData)) throw new Error('not a form');
  expect(body.get('seconds')).toBe('30');
  const sent = body.get('file');
  if (!(sent instanceof File)) throw new Error('no file');
  expect(sent.name).toBe('Ранок.mp3');
  expect(sent.type).toBe('audio/mpeg');
  expect(await sent.text()).toBe('abc');

  await expect(
    httpMusicApi(server(413, {}).fetcher).uploadTrack({
      file,
      name: 'a.mp3',
      mime: 'audio/mpeg',
      seconds: 1,
    }),
  ).rejects.toThrow('POST /api/music: 413');
});

test('a choice of music is put on its Scenario as JSON, and null takes it away', async () => {
  const { calls, fetcher } = server(200, {});
  const api = httpMusicApi(fetcher);
  await api.chooseMusic('g/1', 1, null);
  const [call] = calls;
  expect(call?.url).toBe('/api/generations/g%2F1/scenarios/1/music');
  expect(call?.init?.method).toBe('PUT');
  expect(call?.init?.body).toBe(JSON.stringify({ music: null }));
  const headers = new Headers(call?.init?.headers);
  expect(headers.get('content-type')).toBe('application/json');
  expect(headers.get(STUDIO_WRITE_HEADER)).toBe('1');

  await expect(httpMusicApi(server(404, {}).fetcher).chooseMusic('g', 0, null)).rejects.toThrow(
    'PUT /api/generations/g/scenarios/0/music: 404',
  );
});

test('the fake puts an upload first in its library and records choices', async () => {
  const api = fakeMusicApi({ tracks: [track] });
  const added = await api.uploadTrack({
    file: new Blob(['12345']),
    name: 'Нова',
    mime: 'audio/wav',
    seconds: 4,
  });
  expect(added).toMatchObject({ name: 'Нова', mime: 'audio/wav', bytes: 5, seconds: 4 });
  expect((await api.tracks()).map((t) => t.name)).toEqual(['Нова', 'Ранок.mp3']);
  await api.chooseMusic('g', 2, null);
  expect(api.choices).toEqual([{ generationId: 'g', scenario: 2, music: null }]);
});
