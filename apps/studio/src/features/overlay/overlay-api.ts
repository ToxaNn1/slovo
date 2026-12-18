import {
  OVERLAY_ROUTES,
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

import { serve, servedInProcess } from '../../served-in-process';
import { studioClient } from '../../studio-client';
import { fakeRenders } from '../render/fake-renders';
import { postToGroup } from '../render/render-life';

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
  const client = studioClient(fetcher);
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
    requestOverlayRender: (request) =>
      client.call(OVERLAY_ROUTES.request, { params: {}, body: request }),
    overlayRender: (renderId) =>
      client.call(OVERLAY_ROUTES.read, { params: { id: renderId }, body: undefined }),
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
  const renders = fakeRenders<OverlayRender>({
    states,
    name: 'overlay render',
    browserMade: (render) => ({
      url: 'https://r2.test/overlay-browser.mp4',
      seconds: overlaySeconds(render.source, render.overlay),
    }),
  });
  const log: FakeOverlayLog = {
    sources: [],
    requests: [],
    uploads: renders.uploads,
    sentToGroup: renders.sentToGroup,
  };
  const served = httpOverlayApi(
    servedInProcess([
      serve(OVERLAY_ROUTES.request, ({ body: request }) => {
        log.requests.push(request);
        const source = log.sources.find(({ id }) => id === request.sourceId);
        if (source === undefined) return { kind: 'not-found' };
        const render = renders.add((state) => ({
          id: crypto.randomUUID(),
          source,
          overlay: request.overlay,
          size: request.size,
          createdAt: new Date(now()).toISOString(),
          state,
        }));
        return { kind: 'answer', answer: render };
      }),
      serve(OVERLAY_ROUTES.read, async ({ params }) => ({
        kind: 'answer',
        answer: await renders.read(params.id),
      })),
    ]),
  );
  return {
    ...log,
    advance: renders.advance,
    failGroupNext: renders.failGroupNext,
    holdGroupNext: renders.holdGroupNext,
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
    requestOverlayRender: (request) => served.requestOverlayRender(request),
    overlayRender: (renderId) => served.overlayRender(renderId),
    uploadOverlayVideo: renders.upload,
    sendToGroup: renders.sendToGroup,
  };
}
