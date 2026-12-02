import {
  type Freestyle,
  type FreestyleErrorReport,
  type FreestyleItem,
  FreestyleItemSchema,
  FreestyleListSchema,
  type FreestyleRender,
  FreestyleRenderSchema,
  type FreestyleRequest,
  type Rating,
  type RenderState,
  type Size,
  STUDIO_WRITE_HEADER,
} from '@slovo/contracts/studio';

import { type AnswerSchema, parseAnswer } from '../../answer';
import { SAMPLE_FREESTYLE_MODULE } from '@slovo/studio-scenes';

import { fakeGroupPost, postToGroup, sentState, settled } from '../render/render-api';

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

const write = { credentials: 'same-origin', headers: { [STUDIO_WRITE_HEADER]: '1' } } as const;
const json = { ...write.headers, 'content-type': 'application/json' };

function field(body: unknown, name: 'message' | 'item'): unknown {
  if (typeof body !== 'object' || body === null) return undefined;
  if (name === 'message') return 'message' in body ? body.message : undefined;
  return 'item' in body ? body.item : undefined;
}

async function readResult(response: Response, what: string): Promise<FreestyleResult> {
  if (response.ok) {
    return { kind: 'ready', item: parseAnswer(FreestyleItemSchema, await response.json(), what) };
  }
  const body: unknown = await response.json().catch(() => undefined);
  const said = field(body, 'message');
  const message = typeof said === 'string' ? said : `${what}: ${String(response.status)}`;
  if (response.status === 429 || response.status === 409) return { kind: 'refused', message };
  if (response.status === 502) {
    const item = FreestyleItemSchema.safeParse(field(body, 'item'));
    return { kind: 'failed', message, item: item.success ? item.data : null };
  }
  throw new Error(`${what}: ${String(response.status)}`);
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

async function readJson<T>(response: Response, what: string, schema: AnswerSchema<T>): Promise<T> {
  if (!response.ok) throw new Error(`${what}: ${String(response.status)}`);
  return parseAnswer(schema, await response.json(), what);
}

/** The free-style calls over HTTP, under `/api` on the studio's own host. */
export function httpFreestyleApi(
  fetcher: typeof fetch = fetch,
  polling: FreestylePolling = POLLING,
): FreestyleApi {
  const post = (path: string, body: unknown) =>
    fetcher(path, { ...write, method: 'POST', headers: json, body: JSON.stringify(body) });
  const at = (id: string) => `/api/freestyle/${encodeURIComponent(id)}`;
  const renderAt = (id: string) => `/api/freestyle/renders/${encodeURIComponent(id)}`;
  /**
   * The server answers a call to Claude at once with the video `generating`
   * (a module can take longer than Cloudflare's 100 s) and writes it after;
   * this polls the video until Claude is done.
   */
  async function claude(path: string, body: unknown): Promise<FreestyleResult> {
    const what = `POST ${path}`;
    const result = await readResult(await post(path, body), what);
    if (result.kind !== 'ready') return result;
    const started = result.item;
    let item = started;
    for (let waited = 0; item.freestyle.status === 'generating'; waited += polling.everyMs) {
      if (waited >= polling.patienceMs) throw new Error(`${what}: Claude is still writing`);
      await polling.wait(polling.everyMs);
      const itemAt = at(item.freestyle.id);
      const response = await fetcher(itemAt, { credentials: 'same-origin' });
      item = await readJson(response, `GET ${itemAt}`, FreestyleItemSchema);
    }
    return endOf(started, item);
  }
  return {
    async listFreestyles() {
      const path = '/api/freestyle';
      const response = await fetcher(path, { credentials: 'same-origin' });
      return (await readJson(response, `GET ${path}`, FreestyleListSchema)).items;
    },
    createFreestyle(request) {
      return claude('/api/freestyle', request);
    },
    scenarioVideo(generationId, scenario) {
      const path = `/api/generations/${encodeURIComponent(generationId)}/scenarios/${String(scenario)}/video`;
      return claude(path, {});
    },
    rewriteFreestyle(id, note) {
      return claude(`${at(id)}/rewrite`, { note });
    },
    repairFreestyle(id, report) {
      return claude(`${at(id)}/repair`, report);
    },
    async rateFreestyle(id, rating) {
      const path = `${at(id)}/rating`;
      return readJson(await post(path, rating), `POST ${path}`, FreestyleItemSchema);
    },
    async requestFreestyleRender(id, size) {
      const path = `${at(id)}/renders`;
      return readJson(await post(path, { size }), `POST ${path}`, FreestyleRenderSchema);
    },
    async freestyleRender(renderId) {
      const path = renderAt(renderId);
      const response = await fetcher(path, { credentials: 'same-origin' });
      return readJson(response, `GET ${path}`, FreestyleRenderSchema);
    },
    async uploadFreestyleVideo(renderId, video) {
      const path = `${renderAt(renderId)}/video`;
      const response = await fetcher(path, {
        ...write,
        method: 'PUT',
        headers: { ...write.headers, 'content-type': 'video/mp4' },
        body: video,
      });
      return readJson(response, `PUT ${path}`, FreestyleRenderSchema);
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
  const first = states[0];
  if (first === undefined) throw new Error('fakeFreestyleApi needs at least one state');
  const group = fakeGroupPost();
  const log: FakeFreestyleLog = {
    requests: [],
    scenarioVideos: [],
    notes: [],
    repairs: [],
    uploads: [],
    sentToGroup: group.sentToGroup,
  };
  const videos = new Map<string, Freestyle>();
  const renders = new Map<string, { render: FreestyleRender; step: number }>();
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
    renders: [...renders.values()]
      .map(({ render }) => render)
      .filter((render) => render.freestyleId === freestyle.id)
      .reverse(),
  });
  const find = (id: string) => {
    const found = videos.get(id);
    if (found === undefined) throw new Error(`no free-style video ${id}`);
    return found;
  };
  const call = (
    kind: 'create' | 'rewrite' | 'repair',
    freestyle: Freestyle,
    written: (spent: Freestyle) => Freestyle,
  ): Promise<FreestyleResult> => {
    const answered = answer(kind);
    const spent = { ...freestyle, costUsd: Math.round((freestyle.costUsd + 0.2) * 100) / 100 };
    if (answered.kind === 'refused') return Promise.resolve(answered);
    const next = answered.kind === 'module' ? written(spent) : spent;
    videos.set(next.id, next);
    return Promise.resolve(
      answered.kind === 'module'
        ? { kind: 'ready', item: itemOf(next) }
        : { kind: 'failed', message: answered.message, item: itemOf(next) },
    );
  };
  const findRender = (renderId: string) => {
    const entry = renders.get(renderId);
    if (entry === undefined) throw new Error(`no free-style render ${renderId}`);
    return entry;
  };

  return {
    ...log,
    advance() {
      for (const entry of renders.values()) entry.step += 1;
    },
    failGroupNext: group.failGroupNext,
    holdGroupNext: group.holdGroupNext,
    listFreestyles() {
      return Promise.resolve([...videos.values()].reverse().map(itemOf));
    },
    createFreestyle(request) {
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
      const failed = answer('create');
      if (failed.kind === 'failed') {
        const kept = { ...fresh, status: 'failed' as const, error: failed.message, costUsd: 0.2 };
        videos.set(kept.id, kept);
        return Promise.resolve({ kind: 'failed', message: failed.message, item: itemOf(kept) });
      }
      if (failed.kind === 'refused') return Promise.resolve(failed);
      const ready: Freestyle = {
        ...fresh,
        status: 'ready',
        module: SAMPLE_FREESTYLE_MODULE,
        version: 1,
        costUsd: 0.2,
      };
      videos.set(ready.id, ready);
      return Promise.resolve({ kind: 'ready', item: itemOf(ready) });
    },
    scenarioVideo(generationId, scenario) {
      log.scenarioVideos.push({ generationId, scenario });
      return this.createFreestyle({
        prompt: `Сценарій ${String(scenario + 1)}`,
        seconds: 12,
        size: '9:16',
        screenshots: [],
        endCard: true,
        look: 'slovo',
        post: null,
      });
    },
    rewriteFreestyle(id, note) {
      log.notes.push(note);
      return call('rewrite', find(id), (spent) => ({
        ...spent,
        module: `${SAMPLE_FREESTYLE_MODULE}\n// ${note.replace(/\s+/g, ' ')}`,
        version: spent.version + 1,
        repaired: false,
      }));
    },
    repairFreestyle(id, report) {
      log.repairs.push(report);
      const found = find(id);
      if (found.repaired || found.version !== report.version) {
        return Promise.resolve({
          kind: 'refused',
          message:
            'Відео не відтворюється і після автоматичного виправлення. Опиши, що змінити, у «Попросити Claude».',
        });
      }
      return call('repair', found, (spent) => ({
        ...spent,
        module: SAMPLE_FREESTYLE_MODULE,
        version: spent.version + 1,
        repaired: true,
      }));
    },
    rateFreestyle(id, rating) {
      const rated = { ...find(id), rating };
      videos.set(id, rated);
      return Promise.resolve(itemOf(rated));
    },
    requestFreestyleRender(id, size) {
      find(id);
      const render: FreestyleRender = {
        id: crypto.randomUUID(),
        freestyleId: id,
        size,
        createdAt: stamp(),
        state: first,
      };
      renders.set(render.id, { render, step: 0 });
      return Promise.resolve(render);
    },
    freestyleRender(renderId) {
      const entry = findRender(renderId);
      const state = states[Math.min(entry.step, states.length - 1)];
      if (state !== undefined && !settled(entry.render.state)) {
        entry.render = { ...entry.render, state };
      }
      return Promise.resolve(entry.render);
    },
    uploadFreestyleVideo(renderId, video) {
      log.uploads.push({ renderId, video });
      const entry = findRender(renderId);
      const seconds = find(entry.render.freestyleId).request.seconds;
      entry.render = {
        ...entry.render,
        state: {
          status: 'done',
          by: 'browser',
          url: 'https://r2.test/freestyle-browser.mp4',
          seconds,
          group: 'sent',
        },
      };
      return Promise.resolve(entry.render);
    },
    async sendToGroup(renderId) {
      const entry = findRender(renderId);
      await group.post(renderId);
      entry.render = { ...entry.render, state: sentState(entry.render.state) };
    },
  };
}
