import type { FreestyleVideo, RenderJob, WordPostCarousel } from '@slovo/contracts/studio';

import type {
  GroupAlbum,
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
  /** Every «Пост» album sent to the group. */
  readonly albums: GroupAlbum[];
  readonly ownerMessages: string[];
  /** How every later group post ends; `sent` until a test says otherwise. */
  groupAnswers(outcome: GroupPostOutcome): void;
}

export function createFakeMessenger(): FakeMessenger {
  const posts: GroupPost[] = [];
  const albums: GroupAlbum[] = [];
  const ownerMessages: string[] = [];
  let outcome: GroupPostOutcome = 'sent';
  return {
    posts,
    albums,
    ownerMessages,
    groupAnswers: (next) => {
      outcome = next;
    },
    postToGroup(post) {
      posts.push(post);
      return Promise.resolve(outcome);
    },
    postAlbumToGroup(album) {
      albums.push(album);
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
  /** Every ask for stills, as its video and frames. */
  readonly stillAsks: { readonly video: FreestyleVideo; readonly frames: readonly number[] }[];
  /** Every «Пост» carousel asked to be drawn. */
  readonly postAsks: WordPostCarousel[];
  /** Makes every later «Пост» ask reject, as a service that draws none. */
  failPostStills(reason?: string): void;
  /** Makes the next start reject, as a service that does not answer. */
  failNext(): void;
  /** Makes every later ask for stills reject with this reason, as a service that draws none. */
  failStills(reason?: string): void;
}

/** The fake's slide of a carousel: a PNG's first bytes and the slide's index. */
export const fakeSlide = (at: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, at]);

/** The fake's still of a frame: a JPEG's first bytes and the frame. */
export const fakeStill = (frame: number) => new Uint8Array([0xff, 0xd8, 0xff, frame % 256]);

export function createFakeRenderService(): FakeRenderService {
  const jobs: RenderJob[] = [];
  const stillAsks: FakeRenderService['stillAsks'] = [];
  let failing = false;
  const postAsks: WordPostCarousel[] = [];
  let failingStills: string | undefined;
  let failingPost: string | undefined;
  return {
    jobs,
    stillAsks,
    postAsks,
    failPostStills: (reason = 'studio-render drew no slides') => {
      failingPost = reason;
    },
    postStills(carousel) {
      if (failingPost !== undefined) return Promise.reject(new Error(failingPost));
      postAsks.push(carousel);
      return Promise.resolve(
        Array.from({ length: carousel.words.length + 2 }, (_, at) => fakeSlide(at)),
      );
    },
    failNext: () => {
      failing = true;
    },
    failStills: (reason = 'studio-render drew no stills') => {
      failingStills = reason;
    },
    stills(video, frames) {
      if (failingStills !== undefined) return Promise.reject(new Error(failingStills));
      stillAsks.push({ video, frames });
      return Promise.resolve(frames.map(fakeStill));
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
