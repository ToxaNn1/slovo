/**
 * The ports of Студія Рупора (ticket #2238): Claude, which writes the
 * scenarios; the Telegram bot, which tells the owner and shares the videos;
 * and the bucket that keeps the reference files and the videos.
 */

/** The tokens of one Claude call. */
export interface TokenUsage {
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
}

export interface ScenarioAsk {
  /** The stable style prompt: the same for every call, so Claude caches it. */
  readonly system: string;
  /** The ratings' lessons and the task. */
  readonly prompt: string;
  /** Reference pictures, at most 4, each a PNG, JPEG, GIF or WebP. */
  readonly images: readonly { readonly mime: string; readonly data: Uint8Array }[];
}

export interface ScenarioAnswer {
  /** Claude's reply: JSON of `{"variants": [...]}`, maybe wrapped in prose. */
  readonly text: string;
  readonly usage: TokenUsage;
}

/** Claude, writing scenarios; it rejects when the call fails. */
export interface ScenarioWriter {
  write(ask: ScenarioAsk): Promise<ScenarioAnswer>;
}

export interface StudioMessenger {
  /** A message to the owner's chat; false when it was not sent. */
  tellOwner(text: string): Promise<boolean>;
  /** The video to the shared group; false when there is no group or it was not sent. */
  shareVideo(video: StudioFile, name: string, caption: string): Promise<boolean>;
}

export interface StudioFile {
  readonly bytes: Uint8Array;
  readonly mime: string;
}

/** The studio's files, under keys that start with `studio/`. */
export interface StudioFiles {
  put(key: string, file: StudioFile): Promise<void>;
  /** The file at the key, or undefined when none is kept. */
  get(key: string): Promise<StudioFile | undefined>;
  delete(key: string): Promise<void>;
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
    keys: () => [...files.keys()],
  };
}
