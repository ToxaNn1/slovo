import {
  type Generation,
  GENERATION_ROUTES,
  type GenerationRequest,
  type Reading,
  READINGS_PER_GENERATION,
  type Reference,
  ReferenceSchema,
  type Rewrite,
  type Scenario,
  SCENARIOS_PER_GENERATION,
  type Spend,
  STUDIO_WRITE_HEADER,
  type WordHit,
  WordHitSchema,
} from '@slovo/contracts/studio';

import { type AnswerSchema, parseAnswer } from '../../answer';

import { serve, servedInProcess } from '../../served-in-process';
import { type StudioAsked, studioClient } from '../../studio-client';
import { sampleReading } from './sample-scenario';

/** A reference file the browser sends before the Generation: an image, or a video's frames. */
export type ReferenceUpload =
  { kind: 'image'; name: string; file: Blob } | { kind: 'video'; name: string; frames: Blob[] };

/**
 * What a call to Claude gives back: the Generation, a cap's refusal, or the
 * model's failure; the last two carry the server's words for the owner.
 */
export type GenerationResult =
  | { kind: 'ready'; generation: Generation }
  | { kind: 'refused'; message: string }
  | { kind: 'failed'; message: string };

/** The studio's calls for a new Generation and its editor. */
export interface GenerationApi {
  /** Words of our database like `q`; an empty `q` suggests Words with no video yet. */
  words(q: string): Promise<WordHit[]>;
  /** This month's spend and today's Generations against their caps. */
  spend(): Promise<Spend>;
  uploadReference(upload: ReferenceUpload): Promise<Reference>;
  /** Asks Claude for the Generation's 3 Scenarios. */
  generate(request: GenerationRequest): Promise<GenerationResult>;
  /** «Попросити Claude»: rewrites one Scenario by the owner's instruction. */
  rewrite(generationId: string, scenario: number, rewrite: Rewrite): Promise<GenerationResult>;
  /** Stores the owner's edit of one Scenario. */
  saveScenario(generationId: string, scenario: number, edited: Scenario): Promise<Generation>;
}

const write = { credentials: 'same-origin', headers: { [STUDIO_WRITE_HEADER]: '1' } } as const;

/** A call to Claude as the owner reads it: a cap's refusal (429) or the model's failure (502). */
function resultOf(asked: StudioAsked<Generation>, what: string): GenerationResult {
  if (asked.kind === 'ok') return { kind: 'ready', generation: asked.value };
  if (asked.status === 429) return { kind: 'refused', message: asked.message };
  if (asked.status === 502) return { kind: 'failed', message: asked.message };
  throw new Error(`${what}: ${String(asked.status)}`);
}

async function readJson<T>(response: Response, what: string, schema: AnswerSchema<T>): Promise<T> {
  if (!response.ok) throw new Error(`${what}: ${String(response.status)}`);
  return parseAnswer(schema, await response.json(), what);
}

/** The Generation calls over HTTP, under `/api` on the studio's own host. */
export function httpGenerationApi(fetcher: typeof fetch = fetch): GenerationApi {
  const client = studioClient(fetcher);
  return {
    async words(q) {
      const path = `/api/words?q=${encodeURIComponent(q)}`;
      const response = await fetcher(path, { credentials: 'same-origin' });
      return readJson(response, 'GET /api/words', WordHitSchema.array());
    },
    spend: () => client.call(GENERATION_ROUTES.spend, { params: {}, body: undefined }),
    async uploadReference(upload) {
      const body = new FormData();
      body.set('kind', upload.kind);
      body.set('name', upload.name);
      if (upload.kind === 'image') body.set('file', upload.file, upload.name);
      else
        upload.frames.forEach((frame, at) => {
          body.append('frame', frame, `${String(at)}.jpg`);
        });
      const response = await fetcher('/api/references', { ...write, method: 'POST', body });
      return readJson(response, 'POST /api/references', ReferenceSchema);
    },
    async generate(request) {
      const route = GENERATION_ROUTES.generate;
      return resultOf(
        await client.ask(route, { params: {}, body: request }),
        'POST /api/generations',
      );
    },
    async rewrite(id, index, rewrite) {
      const params = { id, index: String(index) };
      const asked = await client.ask(GENERATION_ROUTES.rewrite, { params, body: rewrite });
      return resultOf(asked, 'POST /api/generations/:id/scenarios/:index/rewrite');
    },
    saveScenario: (id, index, edited) =>
      client.call(GENERATION_ROUTES.saveScenario, {
        params: { id, index: String(index) },
        body: edited,
      }),
  };
}

/** What the fake Generation API writes for a request, by the Scenario's index. */
export type FakeWriter = (request: GenerationRequest, index: number) => Scenario;
/** What the fake Generation API reads into an idea, by the Reading's index. */
export type FakeReader = (request: GenerationRequest, index: number) => Reading;

export interface FakeGenerationLog {
  requests: GenerationRequest[];
  rewrites: { generationId: string; scenario: number; instruction: string }[];
  uploads: ReferenceUpload[];
}

/**
 * An in-memory Generation API: `write` makes each Scenario of a Word, `read`
 * each Reading of an idea, `refuse` turns every call to Claude into a cap's
 * refusal with those words.
 */
export function fakeGenerationApi({
  words = [],
  spend = {
    monthUsd: 0,
    monthCapUsd: 30,
    generationsToday: 0,
    dailyCap: 30,
    serverMinutesMonth: 0,
    serverMinutesCap: 300,
  },
  write,
  read = sampleReading,
  refuse,
  costUsd = 0.12,
  now = () => '2026-11-29T10:00:00.000Z',
}: {
  words?: WordHit[];
  spend?: Spend;
  write: FakeWriter;
  read?: FakeReader;
  refuse?: string;
  costUsd?: number;
  now?: () => string;
}): GenerationApi & FakeGenerationLog {
  const log: FakeGenerationLog = { requests: [], rewrites: [], uploads: [] };
  const generations = new Map<string, Generation>();
  let current = spend;
  let count = 0;
  const nextId = () => {
    count += 1;
    return `00000000-0000-4000-8000-${String(count).padStart(12, '0')}`;
  };
  const charge = () => {
    current = {
      ...current,
      monthUsd: current.monthUsd + costUsd,
      generationsToday: current.generationsToday + 1,
    };
  };
  /** A stored Generation about a Word: only its Scenarios are rewritten or edited. */
  const stored = (id: string) => {
    const found = generations.get(id);
    return found?.kind === 'word' ? found : undefined;
  };
  const keep = (generation: Generation) => {
    generations.set(generation.id, generation);
    return generation;
  };
  const refused = (message: string) =>
    ({ kind: 'refused', status: 429, refusal: { code: 'CAP', message } }) as const;
  const served = httpGenerationApi(
    servedInProcess([
      serve(GENERATION_ROUTES.spend, () => ({ kind: 'answer', answer: current })),
      serve(GENERATION_ROUTES.generate, ({ body: request }) => {
        log.requests.push(request);
        if (refuse !== undefined) return refused(refuse);
        charge();
        const fields = {
          id: nextId(),
          createdAt: now(),
          request,
          status: 'ready',
          error: null,
          costUsd,
        } as const;
        const generation = keep(
          request.subject.kind === 'idea'
            ? {
                kind: 'idea',
                ...fields,
                readings: Array.from({ length: READINGS_PER_GENERATION }, (_, at) =>
                  read(request, at),
                ),
              }
            : {
                kind: 'word',
                ...fields,
                scenarios: Array.from({ length: SCENARIOS_PER_GENERATION }, (_, at) =>
                  write(request, at),
                ),
              },
        );
        return { kind: 'answer', answer: generation };
      }),
      serve(GENERATION_ROUTES.rewrite, ({ params, body: { instruction } }) => {
        const scenario = Number(params.index);
        log.rewrites.push({ generationId: params.id, scenario, instruction });
        if (refuse !== undefined) return refused(refuse);
        const found = stored(params.id);
        if (found === undefined) return { kind: 'not-found' };
        charge();
        const rewritten = { ...write(found.request, scenario), title: instruction };
        const generation = keep({
          ...found,
          costUsd: found.costUsd + costUsd,
          scenarios: found.scenarios.map((kept, at) => (at === scenario ? rewritten : kept)),
        });
        return { kind: 'answer', answer: generation };
      }),
      serve(GENERATION_ROUTES.saveScenario, ({ params, body: edited }) => {
        const scenario = Number(params.index);
        const found = stored(params.id);
        if (found === undefined) return { kind: 'not-found' };
        const generation = keep({
          ...found,
          scenarios: found.scenarios.map((kept, at) => (at === scenario ? edited : kept)),
        });
        return { kind: 'answer', answer: generation };
      }),
    ]),
  );
  return {
    ...log,
    words: (q) =>
      Promise.resolve(
        q === ''
          ? words.filter((hit) => hit.lastVideoAt === null).slice(0, 8)
          : words.filter((hit) =>
              hit.lemma.toLocaleLowerCase('uk').startsWith(q.toLocaleLowerCase('uk')),
            ),
      ),
    uploadReference(upload) {
      log.uploads.push(upload);
      const id = nextId();
      return Promise.resolve(
        upload.kind === 'image'
          ? { kind: 'image', id, name: upload.name }
          : { kind: 'video', id, name: upload.name, frames: upload.frames.length },
      );
    },
    spend: () => served.spend(),
    generate: (request) => served.generate(request),
    rewrite: (id, index, rewrite) => served.rewrite(id, index, rewrite),
    saveScenario: (id, index, edited) => served.saveScenario(id, index, edited),
  };
}
