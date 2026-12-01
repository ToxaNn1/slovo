import {
  type Render,
  type RenderRequest,
  RenderSchema,
  type RenderState,
  STUDIO_WRITE_HEADER,
} from '@slovo/contracts/studio';

import { parseAnswer } from '../../answer';

/** A video the browser rendered as the fallback, ready to upload. */
export interface BrowserVideo {
  blob: Blob;
  seconds: number;
}

/** The studio's render calls (ADR 0219): screens take it, tests pass the fake. */
export interface RenderApi {
  /** Queues a server Render of one Scenario of a Generation in one size. */
  requestRender(generationId: string, request: RenderRequest): Promise<Render>;
  /** The Render as it stands now. */
  render(renderId: string): Promise<Render>;
  /** Uploads the browser's video of a Render; it is then done «by browser». */
  uploadBrowserVideo(renderId: string, video: BrowserVideo): Promise<Render>;
  /**
   * «Надіслати ще раз»: the bot posts the done video to the shared group
   * again; it rejects when the post failed or no group is set.
   */
  sendToGroup(renderId: string): Promise<void>;
}

const write = { credentials: 'same-origin', headers: { [STUDIO_WRITE_HEADER]: '1' } } as const;

/**
 * «Надіслати ще раз» over HTTP: `POST /api/renders/:id/group` serves every
 * Render (Scenario, overlay, free-style); it rejects when the post failed.
 */
export async function postToGroup(fetcher: typeof fetch, renderId: string): Promise<void> {
  const path = `/api/renders/${encodeURIComponent(renderId)}/group`;
  const response = await fetcher(path, { ...write, method: 'POST' });
  if (!response.ok) throw new Error(`POST ${path}: ${String(response.status)}`);
}

/** A done Render no longer changes once its group post has settled. */
export const settled = (state: RenderState) => state.status === 'done' && state.group !== 'pending';

/** The in-memory group post every fake API shares: logs each post, fails or waits on demand. */
export function fakeGroupPost() {
  const sentToGroup: string[] = [];
  let next: 'fail' | Promise<void> | undefined;
  return {
    sentToGroup,
    /** The next group post fails. */
    failGroupNext: () => {
      next = 'fail';
    },
    /** The next group post waits until the returned function is called. */
    holdGroupNext: () => {
      let release: () => void = () => undefined;
      next = new Promise<void>((resolve) => {
        release = resolve;
      });
      return () => {
        release();
      };
    },
    /** Posts the Render; the caller marks it sent when this resolves. */
    post: async (renderId: string): Promise<void> => {
      sentToGroup.push(renderId);
      const answer = next;
      next = undefined;
      if (answer === 'fail') throw new Error('POST /group: 502');
      await answer;
    },
  };
}

/** A done state with its group post sent; any other state stays as it is. */
export const sentState = (state: RenderState): RenderState =>
  state.status === 'done' ? { ...state, group: 'sent' } : state;

async function readRender(response: Response, what: string): Promise<Render> {
  if (!response.ok) throw new Error(`${what}: ${String(response.status)}`);
  return parseAnswer(RenderSchema, await response.json(), what);
}

/** The render calls over HTTP, under `/api` on the studio's own host. */
export function httpRenderApi(fetcher: typeof fetch = fetch): RenderApi {
  return {
    async requestRender(generationId, request) {
      const path = `/api/generations/${encodeURIComponent(generationId)}/renders`;
      const response = await fetcher(path, {
        ...write,
        method: 'POST',
        headers: { ...write.headers, 'content-type': 'application/json' },
        body: JSON.stringify(request),
      });
      return readRender(response, `POST ${path}`);
    },
    async render(renderId) {
      const path = `/api/renders/${encodeURIComponent(renderId)}`;
      return readRender(await fetcher(path, { credentials: 'same-origin' }), `GET ${path}`);
    },
    async uploadBrowserVideo(renderId, video) {
      // The backend keeps the raw MP4 and reads its length from the Scenario.
      const path = `/api/renders/${encodeURIComponent(renderId)}/video`;
      const response = await fetcher(path, {
        ...write,
        method: 'PUT',
        headers: { ...write.headers, 'content-type': 'video/mp4' },
        body: video.blob,
      });
      return readRender(response, `PUT ${path}`);
    },
    sendToGroup(renderId) {
      return postToGroup(fetcher, renderId);
    },
  };
}

/** What the fake did, for tests to read. */
export interface FakeRenderLog {
  requests: { generationId: string; request: RenderRequest }[];
  uploads: { renderId: string; video: BrowserVideo }[];
  sentToGroup: string[];
}

/**
 * An in-memory render API. Every server Render walks through `states`, one
 * step per `advance()`, and stays on the last; a browser upload makes it done.
 */
export function fakeRenderApi({
  states = [
    { status: 'done', by: 'server', url: 'https://r2.test/server.mp4', seconds: 20, group: 'sent' },
  ],
  now = () => Date.now(),
  renders = [],
}: {
  states?: RenderState[];
  now?: () => number;
  renders?: Render[];
} = {}): RenderApi &
  FakeRenderLog & {
    advance(): void;
    /** The next group post fails. */
    failGroupNext(): void;
    /** The next group post waits until the returned function is called. */
    holdGroupNext(): () => void;
  } {
  const stored = new Map<string, { render: Render; step: number }>(
    renders.map((render) => [render.id, { render, step: states.length }]),
  );
  const find = (renderId: string) => {
    const entry = stored.get(renderId);
    if (entry === undefined) throw new Error(`no render ${renderId}`);
    return entry;
  };
  const group = fakeGroupPost();
  const log: FakeRenderLog = { requests: [], uploads: [], sentToGroup: group.sentToGroup };
  const first = states[0];
  if (first === undefined) throw new Error('fakeRenderApi needs at least one state');
  return {
    ...log,
    advance() {
      for (const entry of stored.values()) entry.step += 1;
    },
    failGroupNext: group.failGroupNext,
    holdGroupNext: group.holdGroupNext,
    requestRender(generationId, request) {
      log.requests.push({ generationId, request });
      const render: Render = {
        id: crypto.randomUUID(),
        generationId,
        scenario: request.scenario,
        size: request.size,
        createdAt: new Date(now()).toISOString(),
        state: first,
      };
      stored.set(render.id, { render, step: 0 });
      return Promise.resolve(render);
    },
    render(renderId) {
      const entry = find(renderId);
      const state = states[Math.min(entry.step, states.length - 1)];
      if (state !== undefined && !settled(entry.render.state)) {
        entry.render = { ...entry.render, state };
      }
      return Promise.resolve(entry.render);
    },
    uploadBrowserVideo(renderId, video) {
      log.uploads.push({ renderId, video });
      const entry = find(renderId);
      entry.render = {
        ...entry.render,
        state: {
          status: 'done',
          by: 'browser',
          url: 'https://r2.test/browser.mp4',
          seconds: video.seconds,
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
