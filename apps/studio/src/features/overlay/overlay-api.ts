import {
  type OverlayRender,
  type OverlayRenderRequest,
  OverlayRenderSchema,
  overlaySeconds,
  type RenderState,
  type Source,
  type SourceFacts,
  type SourceMime,
  SourceSchema,
  STUDIO_WRITE_HEADER,
} from '@slovo/contracts/studio';

import { parseAnswer } from '../../answer';

import { fakeGroupPost, postToGroup, sentState, settled } from '../render/render-api';

/** A video file the owner picked, with what the browser read of it. */
export interface SourceUpload {
  file: Blob;
  mime: SourceMime;
  facts: SourceFacts;
}

/** The calls of «Наш логотип на відео» (#2255): screens take it, tests pass the fake. */
export interface OverlayApi {
  /** Uploads a video our logo goes over. */
  uploadSource(upload: SourceUpload): Promise<Source>;
  /** Queues a server Render of an uploaded video with the overlay in one size. */
  requestOverlayRender(request: OverlayRenderRequest): Promise<OverlayRender>;
  /** The overlay's Render as it stands now. */
  overlayRender(renderId: string): Promise<OverlayRender>;
  /** Uploads the browser's MP4 of an overlay's Render; it is then done «by browser». */
  uploadOverlayVideo(renderId: string, video: Blob): Promise<OverlayRender>;
  /**
   * «Надіслати ще раз»: the bot posts the done video to the shared group
   * again; it rejects when the post failed or no group is set.
   */
  sendToGroup(renderId: string): Promise<void>;
}

const write = { credentials: 'same-origin', headers: { [STUDIO_WRITE_HEADER]: '1' } } as const;

async function readRender(response: Response, what: string): Promise<OverlayRender> {
  if (!response.ok) throw new Error(`${what}: ${String(response.status)}`);
  return parseAnswer(OverlayRenderSchema, await response.json(), what);
}

/** The overlay calls over HTTP, under `/api` on the studio's own host. */
export function httpOverlayApi(fetcher: typeof fetch = fetch): OverlayApi {
  return {
    async uploadSource({ file, mime, facts }) {
      const query = new URLSearchParams({
        name: facts.name,
        seconds: String(facts.seconds),
        width: String(facts.width),
        height: String(facts.height),
      });
      const response = await fetcher(`/api/overlays/sources?${query.toString()}`, {
        ...write,
        method: 'PUT',
        headers: { ...write.headers, 'content-type': mime },
        body: file,
      });
      if (!response.ok) throw new Error(`PUT /api/overlays/sources: ${String(response.status)}`);
      return parseAnswer(SourceSchema, await response.json(), 'PUT /api/overlays/sources');
    },
    async requestOverlayRender(request) {
      const response = await fetcher('/api/overlays/renders', {
        ...write,
        method: 'POST',
        headers: { ...write.headers, 'content-type': 'application/json' },
        body: JSON.stringify(request),
      });
      return readRender(response, 'POST /api/overlays/renders');
    },
    async overlayRender(renderId) {
      const path = `/api/overlays/renders/${encodeURIComponent(renderId)}`;
      return readRender(await fetcher(path, { credentials: 'same-origin' }), `GET ${path}`);
    },
    async uploadOverlayVideo(renderId, video) {
      const path = `/api/overlays/renders/${encodeURIComponent(renderId)}/video`;
      const response = await fetcher(path, {
        ...write,
        method: 'PUT',
        headers: { ...write.headers, 'content-type': 'video/mp4' },
        body: video,
      });
      return readRender(response, `PUT ${path}`);
    },
    sendToGroup(renderId) {
      return postToGroup(fetcher, renderId);
    },
  };
}

/** What the fake did, for tests to read. */
export interface FakeOverlayLog {
  sources: Source[];
  requests: OverlayRenderRequest[];
  uploads: { renderId: string; video: Blob }[];
  sentToGroup: string[];
}

/**
 * An in-memory overlay API. Every server Render walks through `states`, one
 * step per `advance()`, and stays on the last; a browser upload makes it done.
 */
export function fakeOverlayApi({
  states = [
    {
      status: 'done',
      by: 'server',
      url: 'https://r2.test/overlay.mp4',
      seconds: 12,
      group: 'sent',
    },
  ],
  now = () => Date.now(),
}: { states?: RenderState[]; now?: () => number } = {}): OverlayApi &
  FakeOverlayLog & {
    advance(): void;
    /** The next group post fails. */
    failGroupNext(): void;
    /** The next group post waits until the returned function is called. */
    holdGroupNext(): () => void;
  } {
  const first = states[0];
  if (first === undefined) throw new Error('fakeOverlayApi needs at least one state');
  const group = fakeGroupPost();
  const log: FakeOverlayLog = {
    sources: [],
    requests: [],
    uploads: [],
    sentToGroup: group.sentToGroup,
  };
  const renders = new Map<string, { render: OverlayRender; step: number }>();
  const find = (renderId: string) => {
    const entry = renders.get(renderId);
    if (entry === undefined) throw new Error(`no overlay render ${renderId}`);
    return entry;
  };
  return {
    ...log,
    advance() {
      for (const entry of renders.values()) entry.step += 1;
    },
    failGroupNext: group.failGroupNext,
    holdGroupNext: group.holdGroupNext,
    uploadSource({ file, mime, facts }) {
      const source: Source = {
        id: crypto.randomUUID(),
        ...facts,
        mime,
        bytes: file.size,
        createdAt: new Date(now()).toISOString(),
      };
      log.sources.push(source);
      return Promise.resolve(source);
    },
    requestOverlayRender(request) {
      log.requests.push(request);
      const source = log.sources.find(({ id }) => id === request.sourceId);
      if (source === undefined) return Promise.reject(new Error('no such source'));
      const render: OverlayRender = {
        id: crypto.randomUUID(),
        source,
        overlay: request.overlay,
        size: request.size,
        createdAt: new Date(now()).toISOString(),
        state: first,
      };
      renders.set(render.id, { render, step: 0 });
      return Promise.resolve(render);
    },
    overlayRender(renderId) {
      const entry = find(renderId);
      const state = states[Math.min(entry.step, states.length - 1)];
      if (state !== undefined && !settled(entry.render.state)) {
        entry.render = { ...entry.render, state };
      }
      return Promise.resolve(entry.render);
    },
    uploadOverlayVideo(renderId, video) {
      log.uploads.push({ renderId, video });
      const entry = find(renderId);
      entry.render = {
        ...entry.render,
        state: {
          status: 'done',
          by: 'browser',
          url: 'https://r2.test/overlay-browser.mp4',
          seconds: overlaySeconds(entry.render.source, entry.render.overlay),
          group: 'sent',
        },
      };
      return Promise.resolve(entry.render);
    },
    async sendToGroup(renderId) {
      const entry = find(renderId);
      await group.post(renderId);
      entry.render = { ...entry.render, state: sentState(entry.render.state) };
    },
  };
}
