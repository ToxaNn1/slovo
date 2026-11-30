import type { RenderJob } from '@slovo/contracts/studio';

import type {
  GroupPost,
  GroupPostOutcome,
  RenderService,
  ScenarioAnswer,
  ScenarioAsk,
  ScenarioWriter,
  StudioFile,
  StudioFiles,
  StudioMessenger,
  StudioPorts,
} from './studio-ports';

/** A model that answers what a test queued, in order, and keeps every ask. */
export interface FakeScenarioWriter extends ScenarioWriter {
  readonly asks: ScenarioAsk[];
  /** The next answer, or the error the next call rejects with. */
  answer(next: ScenarioAnswer | Error): void;
}

export function createFakeScenarioWriter(): FakeScenarioWriter {
  const queued: (ScenarioAnswer | Error)[] = [];
  const asks: ScenarioAsk[] = [];
  return {
    asks,
    answer: (next) => queued.push(next),
    write(ask) {
      asks.push(ask);
      const next = queued.shift();
      if (next === undefined)
        return Promise.reject(new Error('the fake model has no answer queued'));
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
    },
  };
}

export interface FakeMessenger extends StudioMessenger {
  readonly posts: GroupPost[];
  readonly ownerMessages: string[];
  /** How every later group post ends; `sent` until a test says otherwise. */
  groupAnswers(outcome: GroupPostOutcome): void;
}

export function createFakeMessenger(): FakeMessenger {
  const posts: GroupPost[] = [];
  const ownerMessages: string[] = [];
  let outcome: GroupPostOutcome = 'sent';
  return {
    posts,
    ownerMessages,
    groupAnswers: (next) => {
      outcome = next;
    },
    postToGroup(post) {
      posts.push(post);
      return Promise.resolve(outcome);
    },
    tellOwner(text) {
      ownerMessages.push(text);
      return Promise.resolve(true);
    },
  };
}

/** The studio's files in memory: development without R2, and tests. */
export function memoryStudioFiles(): StudioFiles & { readonly keys: () => string[] } {
  const files = new Map<string, StudioFile>();
  return {
    put(key, file) {
      files.set(key, file);
      return Promise.resolve();
    },
    get(key) {
      return Promise.resolve(files.get(key));
    },
    delete(key) {
      files.delete(key);
      return Promise.resolve();
    },
    uploadUrl: (key) => Promise.resolve(`https://r2.studio.test/put/${key}`),
    readUrl: (key) => Promise.resolve(`https://r2.studio.test/get/${key}`),
    keys: () => [...files.keys()],
  };
}

/** A `studio-render` that takes every job and keeps it; a test answers with the callback. */
export interface FakeRenderService extends RenderService {
  readonly jobs: RenderJob[];
  /** Makes the next start reject, as a service that does not answer. */
  failNext(): void;
}

export function createFakeRenderService(): FakeRenderService {
  const jobs: RenderJob[] = [];
  let failing = false;
  return {
    jobs,
    failNext: () => {
      failing = true;
    },
    start(job) {
      if (failing) {
        failing = false;
        return Promise.reject(new Error('studio-render did not answer'));
      }
      jobs.push(job);
      return Promise.resolve();
    },
  };
}

export interface FakeStudioPorts extends StudioPorts {
  readonly writer: FakeScenarioWriter;
  readonly messenger: FakeMessenger;
  readonly files: ReturnType<typeof memoryStudioFiles>;
  readonly renderer: FakeRenderService;
}

export function createFakeStudioPorts(): FakeStudioPorts {
  return {
    writer: createFakeScenarioWriter(),
    messenger: createFakeMessenger(),
    files: memoryStudioFiles(),
    renderer: createFakeRenderService(),
  };
}
