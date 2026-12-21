import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import type { EditionConfig } from '@slovo/contracts';
import type { ContentSnapshot } from '@slovo/contracts/api';
import { illustrationPath, recordingPath } from '@slovo/contracts';
import { z } from 'zod';

/** How many Words of the default Mix the app bundles the media of (ADR 0099). */
export const STARTER_WORDS = 300;

/** The Edition folder's git-ignored folder of the Starter Media, downloaded at build time. */
export const STARTER_MEDIA_DIR = 'starter-media';

/** The list in that folder, written once every file of it is there. */
const LIST_FILE = 'list.json';

const StarterFileSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('recording'),
    wordId: z.string(),
    voice: z.string(),
    path: z.string(),
    url: z.string(),
    size: z.number().int().positive(),
  }),
  z.strictObject({
    kind: z.literal('illustration'),
    wordId: z.string(),
    path: z.string(),
    url: z.string(),
    size: z.number().int().positive(),
  }),
]);

const StarterMediaListSchema = z.strictObject({
  /** The default Narrator Voice, whose Recordings of the Starter Words the app bundles. */
  voice: z.string(),
  /** The first {@link STARTER_WORDS} live Words of the default Mix, in id order. */
  wordIds: z.array(z.string()),
  /** The Word the voice screen reads, bundled in every voice. */
  sampleWordId: z.string(),
  files: z.array(StarterFileSchema),
});

/** A file of the Media Store the app bundles. */
export type StarterFile = z.infer<typeof StarterFileSchema>;

/** The Starter Media of an Edition (ADR 0099): its Words, its voice and every file it bundles. */
export type StarterMediaList = z.infer<typeof StarterMediaListSchema>;

/**
 * The Starter Media of an Edition from a snapshot: the default voice's
 * Recordings of the first 300 live Words of the default Mix, the sample
 * Word's in every voice, and those Words' Illustrations. A Word whose text
 * changed since its Recordings bundles none, as the app plays none.
 */
export function starterMediaOf(config: EditionConfig, snapshot: ContentSnapshot): StarterMediaList {
  const { categories } = config.userSettingDefaults.mix;
  const voice = config.narratorVoices.default;
  const sampleWordId = config.narratorVoices.sample.word;
  const wordIds = snapshot.words
    .filter((word) => !word.retired)
    .filter((word) => categories === 'all' || categories.includes(word.categoryId))
    .map((word) => word.id)
    .slice(0, STARTER_WORDS);
  const starters = new Set(wordIds);
  const changed = new Set(snapshot.needsNewRecording);
  const base = snapshot.mediaBase.replace(/\/+$/, '');
  const recordings: StarterFile[] = snapshot.recordings
    .filter((row) => !row.retired && !changed.has(row.wordId))
    .filter(
      (row) =>
        row.wordId === sampleWordId || (row.narratorVoice === voice && starters.has(row.wordId)),
    )
    .map((row) => {
      const path = recordingPath(row);
      return {
        kind: 'recording',
        wordId: row.wordId,
        voice: row.narratorVoice,
        path,
        url: `${base}/${path}`,
        size: row.size,
      };
    });
  const illustrations: StarterFile[] = snapshot.illustrations
    .filter((row) => !row.retired && (starters.has(row.wordId) || row.wordId === sampleWordId))
    .map((row) => {
      const path = illustrationPath(row);
      return {
        kind: 'illustration',
        wordId: row.wordId,
        path,
        url: `${base}/${path}`,
        size: row.size,
      };
    });
  return { voice, wordIds, sampleWordId, files: [...recordings, ...illustrations] };
}

/** Downloads a file of the Media Store whole. */
export type MediaDownload = (url: string) => Promise<Uint8Array>;

/** How long one Starter Media file may take to download before the build gives up on it. */
const MEDIA_TIMEOUT_MS = 30_000;

/** How many times a download is tried before the build gives up on the file. */
const MEDIA_ATTEMPTS = 6;

/** How long a download may wait in all between its tries. */
const MEDIA_RETRY_FOR_MS = 120_000;

/** The first wait after a refusal that names none; each next one doubles it. */
const FIRST_BACKOFF_MS = 1000;

/** What a Media Store download needs from the world, so a test can stand in for it. */
export interface MediaDownloadOptions {
  /** How long one try may take. */
  readonly timeoutMs?: number;
  /** How many tries a file gets. */
  readonly attempts?: number;
  /** How long the waits between tries may add up to. */
  readonly retryForMs?: number;
  readonly fetch?: (url: string, init: RequestInit) => Promise<Response>;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly now?: () => number;
}

/** A try that may be worth another: the server was busy, failing or out of reach. */
interface Refusal {
  readonly error: Error;
  readonly retryAfterMs: number | undefined;
}

/** The wait a `Retry-After` header asks for, in seconds or as a date; none if it names neither. */
function retryAfterMs(header: string | null, now: number): number | undefined {
  if (header === null) return undefined;
  const seconds = Number(header);
  if (header.trim() !== '' && Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const at = Date.parse(header);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

/**
 * A Media Store download over HTTP that gives up on one try after
 * `timeoutMs`, so a stalled server fails the build instead of hanging it. A
 * busy server (429), a failing one (5xx) or a dropped network gets more tries,
 * each after the wait the server asks for or a doubling backoff, while the
 * waits fit the budget; any other refusal fails at once.
 */
export function fetchMedia({
  timeoutMs = MEDIA_TIMEOUT_MS,
  attempts = MEDIA_ATTEMPTS,
  retryForMs = MEDIA_RETRY_FOR_MS,
  fetch: get = (url, init) => fetch(url, init),
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = () => Date.now(),
}: MediaDownloadOptions = {}): MediaDownload {
  const once = async (url: string): Promise<Uint8Array | Refusal> => {
    let response: Response;
    try {
      response = await get(url, { signal: AbortSignal.timeout(timeoutMs) });
    } catch (cause) {
      const error = cause instanceof Error ? cause : new Error(String(cause));
      return { error, retryAfterMs: undefined };
    }
    if (response.ok) return new Uint8Array(await response.arrayBuffer());
    const error = new Error(`${url} answered ${String(response.status)}`);
    if (response.status !== 429 && response.status < 500) throw error;
    return { error, retryAfterMs: retryAfterMs(response.headers.get('retry-after'), now()) };
  };

  return async (url) => {
    let waited = 0;
    for (let attempt = 1; ; attempt++) {
      const result = await once(url);
      if (result instanceof Uint8Array) return result;
      const wait = result.retryAfterMs ?? FIRST_BACKOFF_MS * 2 ** (attempt - 1);
      if (attempt >= attempts || waited + wait > retryForMs) throw result.error;
      await sleep(wait);
      waited += wait;
    }
  };
}

/**
 * Downloads the Starter Media into `dir`, each file at its Media Store path,
 * and writes the list last, so the folder holds a list only once every file
 * of it is there. A file already there at its size stays: its name carries
 * its hash.
 */
export async function downloadStarterMedia(
  list: StarterMediaList,
  dir: string,
  download: MediaDownload,
): Promise<void> {
  for (const file of list.files) {
    const target = join(dir, file.path);
    if (existsSync(target) && statSync(target).size === file.size) continue;
    const bytes = await download(file.url);
    if (bytes.length !== file.size)
      throw new Error(
        `The download of ${file.url} ended at ${String(bytes.length)} of ${String(file.size)} bytes`,
      );
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(`${target}.part`, bytes);
    renameSync(`${target}.part`, target);
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, LIST_FILE), `${JSON.stringify(list, null, 2)}\n`);
}

/**
 * The bundled files of the Starter Media, as absolute paths by Media Store
 * path: the path carries the hash, so the app bundles a file only for the row
 * it was cut from.
 */
export type StarterMediaFiles = Readonly<Record<string, string>>;

/** The list the Language Pack build wrote in `dir`, or nothing before it has. */
function writtenList(dir: string): StarterMediaList | undefined {
  const listFile = join(dir, LIST_FILE);
  if (!existsSync(listFile)) return undefined;
  return StarterMediaListSchema.parse(JSON.parse(readFileSync(listFile, 'utf8')));
}

/**
 * The Starter Media files in `dir` that Metro bundles; none when the folder
 * has no list yet (the Language Pack build writes it).
 */
export function starterMediaFiles(dir: string): StarterMediaFiles {
  const files = writtenList(dir)?.files ?? [];
  return Object.fromEntries(files.map((file) => [file.path, join(dir, file.path)]));
}

/**
 * The ids of the Starter Words of the Starter Media in `dir`, which Metro
 * bundles so the first Cycle opens with them; none when the folder has no
 * list yet.
 */
export function starterWordIds(dir: string): readonly string[] {
  return writtenList(dir)?.wordIds ?? [];
}
