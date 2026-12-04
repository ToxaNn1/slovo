import type {
  FreestyleVideo,
  GroupPostState,
  RenderJob,
  WordPostCarousel,
} from '@slovo/contracts/studio';

/**
 * The ports of Студія Рупора (spec #2242): the model that writes the
 * Scenarios on the «Студія» key, the Telegram bot, the R2 folder `studio/`
 * and the `studio-render` service. The clock is the backend's own.
 */

/** The tokens of one model call. */
export interface TokenUsage {
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
}

export interface ScenarioAsk {
  /** The stable style prompt: the same for every call, so it is read from the prompt cache. */
  readonly system: string;
  /** The ratings' lessons and the task. */
  readonly prompt: string;
  /** Reference images and video frames, each a PNG, JPEG, GIF or WebP. */
  readonly images: readonly { readonly mime: string; readonly data: Uint8Array }[];
}

export interface ScenarioAnswer {
  /** The raw reply: JSON of `{"scenarios": [...]}`, maybe wrapped in prose; `readScenarios` reads it. */
  readonly text: string;
  readonly usage: TokenUsage;
}

/**
 * The rejection of an answer the model stopped short: refused or cut off at
 * its token limit. Its tokens are paid for all the same, so it carries them.
 */
export class StoppedAnswer extends Error {
  constructor(
    readonly reason: string,
    readonly usage: TokenUsage,
  ) {
    super(`the model stopped with ${reason}`);
    this.name = 'StoppedAnswer';
  }
}

/**
 * The model (`claude-opus-5-5`, «Студія» key) writing Scenarios; it rejects
 * when the call fails, with a `StoppedAnswer` when the answer was paid for.
 */
export interface ScenarioWriter {
  write(ask: ScenarioAsk): Promise<ScenarioAnswer>;
}

export interface StudioFile {
  readonly bytes: Uint8Array;
  readonly mime: string;
}

/** What the bot posts to the shared group for a finished Render. */
export interface GroupPost {
  readonly video: StudioFile;
  readonly fileName: string;
  /** The word, the caption with hashtags and emoji, the size and the history link. */
  readonly text: string;
}

/** What the bot posts to the shared group for a «Пост» carousel: one album. */
export interface GroupAlbum {
  /** The slides' PNGs in order, each with its file name. */
  readonly slides: readonly { readonly file: StudioFile; readonly fileName: string }[];
  /** The short text under the album. */
  readonly caption: string;
}

/** How one group post ended: posted, failed, or off when no group is set. */
export type GroupPostOutcome = Exclude<GroupPostState, 'pending'>;

/** The Telegram bot: posts to the shared group, and tells the owner of problems only. */
export interface StudioMessenger {
  /** `off` when no group is set; `failed` when Telegram refused or was unreachable. */
  postToGroup(post: GroupPost): Promise<GroupPostOutcome>;
  /** A «Пост» carousel as one album of documents (lossless PNGs); `off` and `failed` as a video's post. */
  postAlbumToGroup(album: GroupAlbum): Promise<GroupPostOutcome>;
  /** A personal message to the owner (limit reached, render broken); false when not sent. */
  tellOwner(text: string): Promise<boolean>;
}

/** The studio's files in R2, under keys that start with `studio/`. */
export interface StudioFiles {
  put(key: string, file: StudioFile): Promise<void>;
  /** The file at the key, or undefined when none is kept. */
  get(key: string): Promise<StudioFile | undefined>;
  delete(key: string): Promise<void>;
  /** A short-lived URL to PUT the file at the key, for `studio-render`. */
  uploadUrl(key: string): Promise<string>;
  /** A short-lived URL to read the file at the key. */
  readUrl(key: string): Promise<string>;
}

/** The `studio-render` service, woken over HTTP; it rejects when the service does not take the job. */
export interface RenderService {
  start(job: RenderJob): Promise<void>;
  /** Stills of a free-style video at the frames, JPEGs in order; it rejects when none were drawn. */
  stills(video: FreestyleVideo, frames: readonly number[]): Promise<Uint8Array[]>;
  /** The slides of a «Пост» carousel, PNGs in order; it rejects when none were drawn. */
  postStills(carousel: WordPostCarousel): Promise<Uint8Array[]>;
}

/** Every outside port of the studio. */
export interface StudioPorts {
  readonly writer: ScenarioWriter;
  readonly messenger: StudioMessenger;
  readonly files: StudioFiles;
  /** None while `STUDIO_RENDER_URL` is unset: every Render is then made in the browser. */
  readonly renderer: RenderService | undefined;
}
