import {
  type Freestyle,
  type FreestyleErrorReport,
  type FreestyleItem,
  FreestyleItemSchema,
  FREESTYLE_ROUTES,
  type FreestyleRender,
  FreestyleRenderSchema,
  type FreestyleRequest,
  type Rating,
  type RenderState,
  type Size,
  STUDIO_WRITE_HEADER,
  type StudioReply,
  type StudioRoute,
  studioPath,
} from '@slovo/contracts/studio';
import { SAMPLE_FREESTYLE_MODULE } from '@slovo/studio-scenes';

import { parseAnswer } from '../../answer';
import { serve, servedInProcess } from '../../served-in-process';
import { type StudioAsked, type StudioInput, studioClient } from '../../studio-client';

import { fakeRenders } from '../render/fake-renders';
import { postToGroup } from '../render/render-life';

/**
 * What a call to Claude gives back: the video, a cap's or a spent repair's
 * refusal, or the model's failure with the video as it stands; the last two
 * carry the server's words for the owner.
 */
export type FreestyleResult =
  | { kind: 'ready'; item: FreestyleItem }
  | { kind: 'refused'; message: string }
  | { kind: 'failed'; message: string; item: FreestyleItem | null };

/** The cache key of the free-style videos list, shared by «AI-відео» and «Історія». */
export const FREESTYLE_LIST_KEY = ['studio', 'freestyle-list'] as const;

/** The calls of «Нове відео в довільному стилі» (#2256): screens take it, tests pass the fake. */
export interface FreestyleApi {
  /** The free-style videos made, newest first: one page of them. */
  listFreestyles(): Promise<FreestyleItem[]>;
  /** Asks Claude for the video's module. */
  createFreestyle(request: FreestyleRequest): Promise<FreestyleResult>;
  /** «Зробити відео» of a Scenario: the server makes its prompt from the word, Entry and Побажання. */
  scenarioVideo(generationId: string, scenario: number): Promise<FreestyleResult>;
  /** «Попросити Claude»: rewrites the module by the owner's note. */
  rewriteFreestyle(id: string, note: string): Promise<FreestyleResult>;
  /** The one automatic repair of a version the Player could not draw. */
  repairFreestyle(id: string, report: FreestyleErrorReport): Promise<FreestyleResult>;
  rateFreestyle(id: string, rating: Rating): Promise<FreestyleItem>;
  /** Queues a server Render of the video in one size. */
  requestFreestyleRender(id: string, size: Size): Promise<FreestyleRender>;
  /** The Render as it stands now. */
  freestyleRender(renderId: string): Promise<FreestyleRender>;
  /** Uploads the browser's video of a Render; it is then done «by browser». */
  uploadFreestyleVideo(renderId: string, video: Blob): Promise<FreestyleRender>;
  /**
   * «Надіслати ще раз»: the bot posts the done video to the shared group
   * again; it rejects when the post failed or no group is set.
   */
  sendToGroup(renderId: string): Promise<void>;
}

/** A call to Claude's answer or refusal, as the page reads it. */
function resultOf(asked: StudioAsked<FreestyleItem>, what: string): FreestyleResult {
  if (asked.kind === 'ok') return { kind: 'ready', item: asked.value };
  const { status, message, body } = asked;
  if (status === 429 || status === 409) return { kind: 'refused', message };
  if (status === 502) {
    const item = FreestyleItemSchema.safeParse(
      typeof body === 'object' && body !== null && 'item' in body ? body.item : undefined,
    );
    return { kind: 'failed', message, item: item.success ? item.data : null };
  }
  throw new Error(`${what}: ${String(status)}`);
}

/** The owner's words when a video's model step ended without its own. */
const NO_MODULE = 'Claude не відповів. Спробуй ще раз за хвилину.';

/**
 * How a call to Claude ended, from the video it started and the video once it
 * left `generating`: a new version is the module, the same one kept the last.
 */
function endOf(started: FreestyleItem, item: FreestyleItem): FreestyleResult {
  const { freestyle } = item;
  const written =
    started.freestyle.status !== 'generating' || freestyle.version > started.freestyle.version;
  if (freestyle.status === 'ready' && written) return { kind: 'ready', item };
  return { kind: 'failed', message: freestyle.error ?? NO_MODULE, item };
}

/** Polling of a video Claude is writing: how often, and when the page stops waiting. */
export interface FreestylePolling {
  readonly everyMs: number;
  readonly patienceMs: number;
  readonly wait: (ms: number) => Promise<void>;
}

const POLLING: FreestylePolling = {
  everyMs: 3000,
  // Two module attempts at Claude's slowest, with room to spare.
  patienceMs: 10 * 60_000,
  wait: (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
};

/** The free-style calls over HTTP, under `/api` on the studio's own host. */
export function httpFreestyleApi(
  fetcher: typeof fetch = fetch,
  polling: FreestylePolling = POLLING,
): FreestyleApi {
  const client = studioClient(fetcher);
  const read = (id: string) =>
    client.call(FREESTYLE_ROUTES.read, { params: { id }, body: undefined });
  /**
   * The server answers a call to Claude at once with the video `generating`
   * (a module can take longer than Cloudflare's 100 s) and writes it after;
   * this polls the video until Claude is done.
   */
  async function claude<Path extends string, Body>(
    route: StudioRoute<Path, Body, FreestyleItem, true>,
    input: StudioInput<Path, Body>,
  ): Promise<FreestyleResult> {
    const what = `${route.method} ${studioPath(route.path, input.params)}`;
    const result = resultOf(await client.ask(route, input), what);
    if (result.kind !== 'ready') return result;
    const started = result.item;
    let item = started;
    for (let waited = 0; item.freestyle.status === 'generating'; waited += polling.everyMs) {
      if (waited >= polling.patienceMs) throw new Error(`${what}: Claude is still writing`);
      await polling.wait(polling.everyMs);
      item = await read(item.freestyle.id);
    }
    return endOf(started, item);
  }
  return {
    async listFreestyles() {
      const list = await client.call(FREESTYLE_ROUTES.list, { params: {}, body: undefined });
      return list.items;
    },
    createFreestyle: (request) => claude(FREESTYLE_ROUTES.create, { params: {}, body: request }),
    scenarioVideo: (generationId, scenario) =>
      claude(FREESTYLE_ROUTES.scenarioVideo, {
        params: { id: generationId, index: String(scenario) },
        body: {},
      }),
    rewriteFreestyle: (id, note) =>
      claude(FREESTYLE_ROUTES.rewrite, { params: { id }, body: { note } }),
    repairFreestyle: (id, report) =>
      claude(FREESTYLE_ROUTES.repair, { params: { id }, body: report }),
    rateFreestyle: (id, rating) =>
      client.call(FREESTYLE_ROUTES.rate, { params: { id }, body: rating }),
    requestFreestyleRender: (id, size) =>
      client.call(FREESTYLE_ROUTES.requestRender, { params: { id }, body: { size } }),
    freestyleRender: (renderId) =>
      client.call(FREESTYLE_ROUTES.render, { params: { id: renderId }, body: undefined }),
    async uploadFreestyleVideo(renderId, video) {
      const path = `/api/freestyle/renders/${encodeURIComponent(renderId)}/video`;
      const response = await fetcher(path, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { [STUDIO_WRITE_HEADER]: '1', 'content-type': 'video/mp4' },
        body: video,
      });
      if (!response.ok) throw new Error(`PUT ${path}: ${String(response.status)}`);
      return parseAnswer(FreestyleRenderSchema, await response.json(), `PUT ${path}`);
    },
    sendToGroup(renderId) {
      return postToGroup(fetcher, renderId);
    },
  };
}

/** What the fake's Claude does on a call. */
type FakeAnswer =
  { kind: 'module' } | { kind: 'refused'; message: string } | { kind: 'failed'; message: string };

/** What the fake did, for tests to read. */
export interface FakeFreestyleLog {
  requests: FreestyleRequest[];
  scenarioVideos: { generationId: string; scenario: number }[];
  notes: string[];
  repairs: FreestyleErrorReport[];
  uploads: { renderId: string; video: Blob }[];
  sentToGroup: string[];
}

/**
 * An in-memory free-style API that writes the sample module. `answer`
 * decides each call to Claude (default: a module); every server Render
 * walks through `states`, one step per `advance()`, and stays on the last.
 */
export function fakeFreestyleApi({
  answer = () => ({ kind: 'module' }),
  states = [
    {
      status: 'done',
      by: 'server',
      url: 'https://r2.test/freestyle.mp4',
      seconds: 10,
      group: 'sent',
    },
  ],
  screenshotUrl = (id) => `https://r2.test/shots/${id}.png`,
  now = () => Date.now(),
}: {
  answer?: (call: 'create' | 'rewrite' | 'repair') => FakeAnswer;
  states?: RenderState[];
  screenshotUrl?: (id: string) => string;
  now?: () => number;
} = {}): FreestyleApi &
  FakeFreestyleLog & {
    advance(): void;
    /** The next group post fails. */
    failGroupNext(): void;
    /** The next group post waits until the returned function is called. */
    holdGroupNext(): () => void;
  } {
  const videos = new Map<string, Freestyle>();
  const find = (id: string) => {
    const found = videos.get(id);
    if (found === undefined) throw new Error(`no free-style video ${id}`);
    return found;
  };
  const renders = fakeRenders<FreestyleRender>({
    states,
    name: 'free-style render',
    browserMade: (render) => ({
      url: 'https://r2.test/freestyle-browser.mp4',
      seconds: find(render.freestyleId).request.seconds,
    }),
  });
  const log: FakeFreestyleLog = {
    requests: [],
    scenarioVideos: [],
    notes: [],
    repairs: [],
    uploads: renders.uploads,
    sentToGroup: renders.sentToGroup,
  };
  const stamp = () => new Date(now()).toISOString();

  const itemOf = (freestyle: Freestyle): FreestyleItem => ({
    freestyle,
    video:
      freestyle.module === ''
        ? null
        : {
            module: freestyle.module,
            seconds: freestyle.request.seconds,
            size: freestyle.request.size,
            screenshots: freestyle.request.screenshots.map((id) => ({
              id,
              url: screenshotUrl(id),
            })),
            endCard: freestyle.request.endCard,
            look: freestyle.request.look,
          },
    renders: renders
      .all()
      .filter((render) => render.freestyleId === freestyle.id)
      .reverse(),
  });
  /** The video each call to Claude ends with, shown once the video is read again. */
  const ended = new Map<string, Freestyle>();
  /** A call to Claude as the server answers it: the video `generating` at once, its end on a read. */
  const start = (generating: Freestyle, end: Freestyle): StudioReply<FreestyleItem> => {
    videos.set(generating.id, { ...generating, status: 'generating', error: null });
    ended.set(generating.id, end);
    return { kind: 'answer', answer: itemOf(videos.get(generating.id) ?? generating) };
  };
  const refused = (status: 409 | 429, message: string): StudioReply<FreestyleItem> => ({
    kind: 'refused',
    status,
    refusal: { code: status === 429 ? 'CAP_SPENT' : 'REPAIR_SPENT', message },
  });
  const call = (
    kind: 'rewrite' | 'repair',
    freestyle: Freestyle,
    written: (spent: Freestyle) => Freestyle,
  ): StudioReply<FreestyleItem> => {
    const answered = answer(kind);
    if (answered.kind === 'refused') return refused(429, answered.message);
    const spent = { ...freestyle, costUsd: Math.round((freestyle.costUsd + 0.2) * 100) / 100 };
    return start(
      freestyle,
      answered.kind === 'module' ? written(spent) : { ...spent, error: answered.message },
    );
  };
  const create = (request: FreestyleRequest): StudioReply<FreestyleItem> => {
    log.requests.push(request);
    const fresh: Freestyle = {
      id: crypto.randomUUID(),
      createdAt: stamp(),
      request,
      status: 'generating',
      error: null,
      module: '',
      version: 0,
      repaired: false,
      costUsd: 0,
      rating: null,
    };
    const answered = answer('create');
    if (answered.kind === 'refused') return refused(429, answered.message);
    if (answered.kind === 'failed') {
      return start(fresh, { ...fresh, status: 'failed', error: answered.message, costUsd: 0.2 });
    }
    return start(fresh, {
      ...fresh,
      status: 'ready',
      module: SAMPLE_FREESTYLE_MODULE,
      version: 1,
      costUsd: 0.2,
    });
  };
  const served = httpFreestyleApi(
    servedInProcess([
      serve(FREESTYLE_ROUTES.list, () => ({
        kind: 'answer',
        answer: { items: [...videos.values()].reverse().map(itemOf) },
      })),
      serve(FREESTYLE_ROUTES.read, ({ params }) => {
        const end = ended.get(params.id);
        if (end !== undefined) {
          videos.set(end.id, end);
          ended.delete(end.id);
        }
        const found = videos.get(params.id);
        return found === undefined
          ? { kind: 'not-found' }
          : { kind: 'answer', answer: itemOf(found) };
      }),
      serve(FREESTYLE_ROUTES.create, ({ body }) => create(body)),
      serve(FREESTYLE_ROUTES.scenarioVideo, ({ params }) => {
        const scenario = Number(params.index);
        log.scenarioVideos.push({ generationId: params.id, scenario });
        return create({
          prompt: `Сценарій ${String(scenario + 1)}`,
          seconds: 12,
          size: '9:16',
          screenshots: [],
          endCard: true,
          look: 'slovo',
          post: null,
        });
      }),
      serve(FREESTYLE_ROUTES.rewrite, ({ params, body: { note } }) => {
        log.notes.push(note);
        const found = videos.get(params.id);
        if (found === undefined) return { kind: 'not-found' };
        return call('rewrite', found, (spent) => ({
          ...spent,
          module: `${SAMPLE_FREESTYLE_MODULE}\n// ${note.replace(/\s+/g, ' ')}`,
          version: spent.version + 1,
          repaired: false,
        }));
      }),
      serve(FREESTYLE_ROUTES.repair, ({ params, body: report }) => {
        log.repairs.push(report);
        const found = videos.get(params.id);
        if (found === undefined) return { kind: 'not-found' };
        if (found.repaired || found.version !== report.version) {
          return refused(
            409,
            'Відео не відтворюється і після автоматичного виправлення. Опиши, що змінити, у «Попросити Claude».',
          );
        }
        return call('repair', found, (spent) => ({
          ...spent,
          module: SAMPLE_FREESTYLE_MODULE,
          version: spent.version + 1,
          repaired: true,
        }));
      }),
      serve(FREESTYLE_ROUTES.rate, ({ params, body: rating }) => {
        const found = videos.get(params.id);
        if (found === undefined) return { kind: 'not-found' };
        const rated = { ...found, rating };
        videos.set(rated.id, rated);
        return { kind: 'answer', answer: itemOf(rated) };
      }),
      serve(FREESTYLE_ROUTES.requestRender, ({ params, body: { size } }) => {
        if (!videos.has(params.id)) return { kind: 'not-found' };
        const render = renders.add((state) => ({
          id: crypto.randomUUID(),
          freestyleId: params.id,
          size,
          createdAt: stamp(),
          state,
        }));
        return { kind: 'answer', answer: render };
      }),
      serve(FREESTYLE_ROUTES.render, async ({ params }) => ({
        kind: 'answer',
        answer: await renders.read(params.id),
      })),
    ]),
    { everyMs: 0, patienceMs: 1, wait: () => Promise.resolve() },
  );
  return {
    ...log,
    advance: renders.advance,
    failGroupNext: renders.failGroupNext,
    holdGroupNext: renders.holdGroupNext,
    listFreestyles: () => served.listFreestyles(),
    createFreestyle: (request) => served.createFreestyle(request),
    scenarioVideo: (generationId, scenario) => served.scenarioVideo(generationId, scenario),
    rewriteFreestyle: (id, note) => served.rewriteFreestyle(id, note),
    repairFreestyle: (id, report) => served.repairFreestyle(id, report),
    rateFreestyle: (id, rating) => served.rateFreestyle(id, rating),
    requestFreestyleRender: (id, size) => served.requestFreestyleRender(id, size),
    freestyleRender: (renderId) => served.freestyleRender(renderId),
    uploadFreestyleVideo: renders.upload,
    sendToGroup: renders.sendToGroup,
  };
}
