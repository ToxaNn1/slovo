import {
  DEFAULT_OVERLAY,
  type Overlay,
  type OverlayJob,
  type OverlayRender,
  type Source,
  SOURCE_BYTES,
  STUDIO_WRITE_HEADER,
} from '@slovo/contracts/studio';
import { describe, expect, it } from 'vitest';

import { studioRenders, studioSettings, studioSources } from '../../database/schema';
import { passTime, testApp } from '../../test-support';
import { studio as studioOf } from '../auth/studio-test-support';
import { SOURCES_FOLDER } from './overlay-routes';

const STUDIO = 'https://studio.slovoapp.org';
const FACTS = { name: 'вірусне.mp4', seconds: '12.5', width: '1080', height: '1920' };
const VIDEO = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]);

const OVERLAY: Overlay = {
  ...DEFAULT_OVERLAY,
  sticker: { mood: 'shouts', place: { kind: 'corner', corner: 'bottom-left' } },
  text: { text: 'Знаєш це слово?', at: 'top' },
  endCard: { seconds: 3, link: 'slovoapp.org' },
};

/** The studio over the whole backend with fake ports, a device signed in, no Render left from before. */
async function studio() {
  const backend = testApp({ studio: {} });
  const { db } = backend.database;
  await db.delete(studioRenders);
  await db.delete(studioSources);
  await db.delete(studioSettings);
  const cookie = await studioOf(backend).device();
  const send = (path: string, init: RequestInit = {}, signedIn = true) => {
    const headers = new Headers(init.headers);
    headers.set(STUDIO_WRITE_HEADER, '1');
    if (signedIn) headers.set('cookie', cookie);
    return backend.send(new Request(`${STUDIO}/api${path}`, { ...init, headers }));
  };
  const upload = (
    body: BodyInit = VIDEO,
    {
      mime = 'video/mp4',
      facts = FACTS,
    }: { readonly mime?: string; readonly facts?: Readonly<Record<string, string>> } = {},
  ) =>
    send(`/overlays/sources?${new URLSearchParams(facts).toString()}`, {
      method: 'PUT',
      headers: { 'content-type': mime },
      body,
    });
  const json = (method: string, path: string, body?: unknown) =>
    send(path, {
      method,
      headers: { 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const source = async () => (await (await upload()).json()) as Source;
  return { backend, send, upload, json, source };
}

describe('a source upload', () => {
  it('keeps an MP4 in R2 under studio/sources/ with what the browser read of it', async () => {
    const { backend, upload } = await studio();

    const response = await upload();

    expect(response.status).toBe(201);
    const source = (await response.json()) as Source;
    expect(source).toMatchObject({
      name: 'вірусне.mp4',
      mime: 'video/mp4',
      bytes: VIDEO.byteLength,
      seconds: 12.5,
      width: 1080,
      height: 1920,
    });
    const key = `${SOURCES_FOLDER}${source.id}.mp4`;
    expect(backend.studioPorts.files.keys()).toContain(key);
    expect((await backend.studioPorts.files.get(key))?.bytes).toEqual(VIDEO);
  });

  it('takes a MOV from a phone', async () => {
    const { backend, upload } = await studio();
    const response = await upload(VIDEO, { mime: 'video/quicktime' });
    expect(response.status).toBe(201);
    const source = (await response.json()) as Source;
    expect(source.mime).toBe('video/quicktime');
    expect(backend.studioPorts.files.keys()).toContain(`${SOURCES_FOLDER}${source.id}.mov`);
  });

  it('refuses a file over 95 MB and keeps nothing', async () => {
    const { backend, upload } = await studio();
    const response = await upload(new Uint8Array(SOURCE_BYTES + 1));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ code: 'TOO_LARGE' });
    expect(backend.studioPorts.files.keys().filter((k) => k.startsWith(SOURCES_FOLDER))).toEqual(
      [],
    );
  });

  it('refuses what is not an MP4 or a MOV', async () => {
    const { upload } = await studio();
    for (const mime of ['video/webm', 'image/gif', 'application/octet-stream']) {
      const response = await upload(VIDEO, { mime });
      expect(response.status, mime).toBe(415);
    }
  });

  it('refuses an empty file, and facts it cannot read or a video over 3 minutes', async () => {
    const { upload } = await studio();
    expect((await upload(new Uint8Array())).status).toBe(400);
    expect((await upload(VIDEO, { facts: { ...FACTS, seconds: 'long' } })).status).toBe(400);
    expect((await upload(VIDEO, { facts: { ...FACTS, seconds: '181' } })).status).toBe(400);
    const { name: _, ...unnamed } = FACTS;
    expect((await upload(VIDEO, { facts: unnamed })).status).toBe(400);
  });

  it('is behind the studio’s door', async () => {
    const { send } = await studio();
    const response = await send(
      `/overlays/sources?${new URLSearchParams(FACTS).toString()}`,
      { method: 'PUT', headers: { 'content-type': 'video/mp4' }, body: VIDEO },
      false,
    );
    expect(response.status).toBe(401);
  });
});

describe('an overlay Render', () => {
  it('rides the render queue: the server gets the source, the overlay and the size', async () => {
    const { backend, json, source } = await studio();
    const { id } = await source();

    const response = await json('POST', '/overlays/renders', {
      sourceId: id,
      overlay: OVERLAY,
      size: '4:5',
    });

    expect(response.status).toBe(201);
    const render = (await response.json()) as OverlayRender;
    expect(render).toMatchObject({ source: { id }, overlay: OVERLAY, size: '4:5' });
    expect(render.state.status).toBe('rendering');
    const job = backend.studioPorts.renderer.jobs.at(-1) as OverlayJob;
    expect(job).toMatchObject({
      renderId: render.id,
      overlay: OVERLAY,
      size: '4:5',
      source: {
        url: `https://r2.studio.test/get/${SOURCES_FOLDER}${id}.mp4`,
        seconds: 12.5,
        width: 1080,
        height: 1920,
      },
      uploadUrl: `https://r2.studio.test/put/studio/renders/${render.id}.mp4`,
      callbackUrl: 'https://studio.slovoapp.org/api/render-callback',
    });
  });

  it('asked twice the same is one Render; another size is another', async () => {
    const { backend, json, source } = await studio();
    const { id } = await source();
    const ask = (size: string) =>
      json('POST', '/overlays/renders', { sourceId: id, overlay: OVERLAY, size });

    const first = (await (await ask('9:16')).json()) as OverlayRender;
    const again = await ask('9:16');
    const square = await ask('1:1');

    expect(again.status).toBe(200);
    expect(((await again.json()) as OverlayRender).id).toBe(first.id);
    expect(square.status).toBe(201);
    expect(((await square.json()) as OverlayRender).state).toMatchObject({
      status: 'queued',
      position: 1,
    });
    expect(backend.studioPorts.renderer.jobs).toHaveLength(1);
  });

  it('fails over to the browser while the server render is off, and the browser’s MP4 makes it done', async () => {
    const { backend, json, send, source } = await studio();
    await backend.database.db.insert(studioSettings).values({ id: 1, serverRender: false });
    const { id } = await source();
    const asked = (await (
      await json('POST', '/overlays/renders', { sourceId: id, overlay: OVERLAY, size: '16:9' })
    ).json()) as OverlayRender;
    expect(asked.state.status).toBe('failed');

    const response = await send(`/overlays/renders/${asked.id}/video`, {
      method: 'PUT',
      headers: { 'content-type': 'video/mp4' },
      body: VIDEO,
    });

    expect(response.status).toBe(200);
    const done = (await response.json()) as OverlayRender;
    expect(done.state).toEqual({
      status: 'done',
      by: 'browser',
      url: `https://r2.studio.test/get/studio/renders/${asked.id}.mp4`,
      seconds: 15.5,
      group: 'sent',
    });
    const followed = (await (await send(`/overlays/renders/${asked.id}`)).json()) as OverlayRender;
    expect(followed.state.status).toBe('done');
  });

  it('lists the overlays’ Renders newest first, for the history', async () => {
    const { json, send, source } = await studio();
    const { id } = await source();
    const first = (await (
      await json('POST', '/overlays/renders', { sourceId: id, overlay: OVERLAY, size: '9:16' })
    ).json()) as OverlayRender;
    passTime(1000);
    const second = (await (
      await json('POST', '/overlays/renders', {
        sourceId: id,
        overlay: { ...OVERLAY, fit: 'fit' },
        size: '9:16',
      })
    ).json()) as OverlayRender;

    const list = (await (await send('/overlays/renders')).json()) as { items: OverlayRender[] };

    expect(list.items.map((render) => render.id)).toEqual([second.id, first.id]);
  });

  it('refuses an unknown source and an overlay it cannot read', async () => {
    const { json, send, source } = await studio();
    const { id } = await source();
    const unknown = await json('POST', '/overlays/renders', {
      sourceId: '00000000-0000-4000-8000-000000000000',
      overlay: OVERLAY,
    });
    expect(unknown.status).toBe(404);
    const bad = await json('POST', '/overlays/renders', {
      sourceId: id,
      overlay: { ...OVERLAY, logo: { ...OVERLAY.logo, opacity: 5 } },
    });
    expect(bad.status).toBe(400);
    expect((await send('/overlays/renders/not-an-id')).status).toBe(404);
    expect((await send('/overlays/renders/00000000-0000-4000-8000-000000000000')).status).toBe(404);
  });

  it('takes only an MP4 from the browser', async () => {
    const { json, send, source } = await studio();
    const { id } = await source();
    const asked = (await (
      await json('POST', '/overlays/renders', { sourceId: id, overlay: OVERLAY })
    ).json()) as OverlayRender;
    const webm = await send(`/overlays/renders/${asked.id}/video`, {
      method: 'PUT',
      headers: { 'content-type': 'video/webm' },
      body: VIDEO,
    });
    expect(webm.status).toBe(415);
  });
});

describe('the group post of an overlay Render', () => {
  it('posts the finished video once, with the source’s name, its text, the size and the overlay page', async () => {
    const { backend, json, send, source } = await studio();
    await backend.database.db.insert(studioSettings).values({ id: 1, serverRender: false });
    const { id } = await source();
    const asked = (await (
      await json('POST', '/overlays/renders', { sourceId: id, overlay: OVERLAY, size: '16:9' })
    ).json()) as OverlayRender;
    const upload = () =>
      send(`/overlays/renders/${asked.id}/video`, {
        method: 'PUT',
        headers: { 'content-type': 'video/mp4' },
        body: VIDEO,
      });

    expect((await upload()).status).toBe(200);
    expect((await upload()).status).toBe(200);

    const { posts } = backend.studioPorts.messenger;
    expect(posts).toHaveLength(1);
    expect(posts[0]?.video.bytes).toEqual(VIDEO);
    expect(posts[0]?.fileName).toBe('вірусне-16x9.mp4');
    expect(posts[0]?.text).toBe(
      ['🎬 вірусне', 'Знаєш це слово?', 'Формат: 16:9', `Історія: ${STUDIO}/overlay`].join('\n\n'),
    );
  });

  it('posts an overlay with no text as the name, the size and the link alone', async () => {
    const { backend, json, send, source } = await studio();
    await backend.database.db.insert(studioSettings).values({ id: 1, serverRender: false });
    const { id } = await source();
    const asked = (await (
      await json('POST', '/overlays/renders', { sourceId: id, overlay: DEFAULT_OVERLAY })
    ).json()) as OverlayRender;
    await send(`/overlays/renders/${asked.id}/video`, {
      method: 'PUT',
      headers: { 'content-type': 'video/mp4' },
      body: VIDEO,
    });

    expect(backend.studioPorts.messenger.posts.map((post) => post.text)).toEqual([
      ['🎬 вірусне', 'Формат: 9:16', `Історія: ${STUDIO}/overlay`].join('\n\n'),
    ]);
  });
});
