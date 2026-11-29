import {
  type Render,
  type RenderRequest,
  RenderSchema,
  type RenderState,
  STUDIO_WRITE_HEADER,
} from '@slovo/contracts/studio';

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
  /** «Надіслати в групу»: the bot posts the finished video to the shared group. */
  sendToGroup(renderId: string): Promise<void>;
}

const write = { credentials: 'same-origin', headers: { [STUDIO_WRITE_HEADER]: '1' } } as const;

async function readRender(response: Response, what: string): Promise<Render> {
  if (!response.ok) throw new Error(`${what}: ${String(response.status)}`);
  return RenderSchema.parse(await response.json());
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
    async sendToGroup(renderId) {
      const path = `/api/renders/${encodeURIComponent(renderId)}/group`;
      const response = await fetcher(path, { ...write, method: 'POST' });
      if (!response.ok) throw new Error(`POST ${path}: ${String(response.status)}`);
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
  states = [{ status: 'done', by: 'server', url: 'https://r2.test/server.mp4', seconds: 20 }],
  now = () => Date.now(),
  renders = [],
}: {
  states?: RenderState[];
  now?: () => number;
  renders?: Render[];
} = {}): RenderApi & FakeRenderLog & { advance(): void } {
  const stored = new Map<string, { render: Render; step: number }>(
    renders.map((render) => [render.id, { render, step: states.length }]),
  );
  const find = (renderId: string) => {
    const entry = stored.get(renderId);
    if (entry === undefined) throw new Error(`no render ${renderId}`);
    return entry;
  };
  const log: FakeRenderLog = { requests: [], uploads: [], sentToGroup: [] };
  const first = states[0];
  if (first === undefined) throw new Error('fakeRenderApi needs at least one state');
  return {
    ...log,
    advance() {
      for (const entry of stored.values()) entry.step += 1;
    },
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
      if (state !== undefined && entry.render.state.status !== 'done') {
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
        },
      };
      return Promise.resolve(entry.render);
    },
    sendToGroup(renderId) {
      find(renderId);
      log.sentToGroup.push(renderId);
      return Promise.resolve();
    },
  };
}
