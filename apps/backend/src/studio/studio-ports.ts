import type { RenderJob } from '@slovo/contracts/studio';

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

/** The model (`claude-opus-5-5`, «Студія» key) writing Scenarios; it rejects when the call fails. */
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

/** The Telegram bot: posts to the shared group, and tells the owner of problems only. */
export interface StudioMessenger {
  /** False when no group is set or the post failed. */
  postToGroup(post: GroupPost): Promise<boolean>;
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
}

/** Every outside port of the studio. */
export interface StudioPorts {
  readonly writer: ScenarioWriter;
  readonly messenger: StudioMessenger;
  readonly files: StudioFiles;
  /** None while `STUDIO_RENDER_URL` is unset: every Render is then made in the browser. */
  readonly renderer: RenderService | undefined;
}

/**
 * The ports before their tickets of spec #2242 wire the real model, bot, R2
 * folder and render service: every call rejects, so nothing is half done.
 */
export function unwiredStudioPorts(): StudioPorts {
  const unwired = (port: string) => () =>
    Promise.reject(new Error(`the studio's ${port} is not wired yet (spec #2242)`));
  return {
    writer: { write: unwired('model') },
    messenger: { postToGroup: unwired('Telegram bot'), tellOwner: unwired('Telegram bot') },
    files: {
      put: unwired('R2 folder'),
      get: unwired('R2 folder'),
      delete: unwired('R2 folder'),
      uploadUrl: unwired('R2 folder'),
      readUrl: unwired('R2 folder'),
    },
    renderer: undefined,
  };
}
