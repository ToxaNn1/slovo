import { z } from 'zod';

/*
 * «Нове відео в довільному стилі» (ticket #2256): a text prompt becomes a 2D
 * animated video whose drawing code the model writes as one module against
 * the small API below. The module runs only in a browser: the page's Player
 * in a sandboxed iframe and the render browser of `studio-render`.
 */

/** The sizes of a free-style video: the same four as a Scenario's. */
const FREESTYLE_SIZES = ['9:16', '4:5', '1:1', '16:9'] as const;

export const FREESTYLE_MIN_SECONDS = 5;
export const FREESTYLE_MAX_SECONDS = 30;
/** The most app screenshots one video may place. */
export const FREESTYLE_SCREENSHOTS = 4;
/** The longest module stored; the model's answer is cut nowhere, it is refused past this. */
export const FREESTYLE_MODULE_CHARACTERS = 60_000;
/** The rated вдале modules that go into the prompt as examples. */
export const FREESTYLE_EXAMPLES = 5;
/** The seconds our SLOVO end card covers at the end of a video that has one. */
export const FREESTYLE_END_CARD_SECONDS = 2;

/**
 * The global names a free-style module's function takes as `undefined`
 * parameters in the browser, and the backend's static check refuses as
 * variables: one list, so a module that passes the check also compiles. A
 * strict function may not take `eval` or `arguments` and `import` is a
 * keyword: the check refuses those on its own.
 */
export const FREESTYLE_SHADOWED = [
  'require',
  'Function',
  'setTimeout',
  'setInterval',
  'setImmediate',
  'queueMicrotask',
  'requestAnimationFrame',
  'requestIdleCallback',
  'importScripts',
  'WebAssembly',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'WebTransport',
  'EventSource',
  'RTCPeerConnection',
  'navigator',
  'Image',
  'Audio',
  'Request',
  'Response',
  'URL',
  'Blob',
  'FileReader',
  'Worker',
  'SharedWorker',
  'BroadcastChannel',
  'MessageChannel',
  'postMessage',
  'open',
  'close',
  'alert',
  'location',
  'history',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'caches',
  'cookieStore',
  'crypto',
  'window',
  'self',
  'globalThis',
  'global',
  'document',
  'top',
  'parent',
  'frames',
  'opener',
  'process',
  'Reflect',
  'Proxy',
] as const;

/**
 * How a free-style video looks: `clean`, a free canvas with only the palette;
 * `slovo`, our style, with Рупор's vector and our fonts besides the palette.
 */
export const FREESTYLE_LOOKS = ['clean', 'slovo'] as const;
export type FreestyleLook = (typeof FREESTYLE_LOOKS)[number];

/** The post text that goes with a video: a caption ending with a question, hashtags and emoji. */
export const PostSchema = z.strictObject({
  caption: z.string().max(2200),
  hashtags: z.array(z.string().min(2).max(41)).max(12),
  emoji: z.array(z.string().min(1).max(16)).max(8),
});
export type Post = z.infer<typeof PostSchema>;

export const FreestyleRequestSchema = z.strictObject({
  prompt: z.string().trim().min(1).max(2000),
  seconds: z.int().min(FREESTYLE_MIN_SECONDS).max(FREESTYLE_MAX_SECONDS).default(10),
  size: z.enum(FREESTYLE_SIZES).default('9:16'),
  /** Our app screenshots, uploaded as references (images); the module places them by id. */
  screenshots: z.array(z.uuid()).max(FREESTYLE_SCREENSHOTS).default([]),
  /** Whether the video ends on the SLOVO logo card. */
  endCard: z.boolean().default(true),
  look: z.enum(FREESTYLE_LOOKS).default('clean'),
  /** The post of the Reading the video was made from; null for a video made from a prompt. */
  post: PostSchema.nullable().default(null),
});
export type FreestyleRequest = z.infer<typeof FreestyleRequestSchema>;

export const FreestyleNoteSchema = z.strictObject({ note: z.string().trim().min(1).max(1000) });
export type FreestyleNote = z.infer<typeof FreestyleNoteSchema>;

/** A compile or runtime error the page's Player met in the module. */
export const FreestyleErrorReportSchema = z.strictObject({
  version: z.int().min(1),
  error: z.string().trim().min(1).max(2000),
});
export type FreestyleErrorReport = z.infer<typeof FreestyleErrorReportSchema>;

export const FREESTYLE_STATUSES = ['generating', 'ready', 'failed'] as const;

export const FreestyleSchema = z.strictObject({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  request: FreestyleRequestSchema,
  status: z.enum(FREESTYLE_STATUSES),
  error: z.string().nullable(),
  /** The current module; "" until the first one passed the check. */
  module: z.string().max(FREESTYLE_MODULE_CHARACTERS),
  /** 1 for the first module; every rewrite or repair adds 1. */
  version: z.int().min(0),
  /** Whether the one automatic repair of this version was spent. */
  repaired: z.boolean(),
  costUsd: z.number().min(0),
  rating: z
    .strictObject({ verdict: z.enum(['good', 'bad']), reason: z.string().max(600) })
    .nullable(),
});
export type Freestyle = z.infer<typeof FreestyleSchema>;

/** A screenshot the module places, with a URL the browser may read it from. */
export const FreestyleScreenshotSchema = z.strictObject({ id: z.uuid(), url: z.url() });
export type FreestyleScreenshot = z.infer<typeof FreestyleScreenshotSchema>;

/** What a browser needs to draw a free-style video: the module and its inputs. */
export const FreestyleVideoSchema = z.strictObject({
  module: z.string().min(1).max(FREESTYLE_MODULE_CHARACTERS),
  seconds: z.int().min(FREESTYLE_MIN_SECONDS).max(FREESTYLE_MAX_SECONDS),
  size: z.enum(FREESTYLE_SIZES),
  screenshots: z.array(FreestyleScreenshotSchema).max(FREESTYLE_SCREENSHOTS),
  endCard: z.boolean(),
  look: z.enum(FREESTYLE_LOOKS),
});
export type FreestyleVideo = z.infer<typeof FreestyleVideoSchema>;

/*
 * The page's Player of a free-style video is a sandboxed frame
 * (`sandbox="allow-scripts"`, an opaque origin) the backend serves with its own policy.
 */

/** The frame page's own path on the studio's host. */
export const FREESTYLE_FRAME_PATH = '/freestyle-frame.html';

/**
 * The frame page's Content-Security-Policy: scripts, styles and fonts of
 * the studio alone, pictures from R2's https addresses or the page's own
 * data, our sounds from the studio or the bundle, and no network at all
 * for anything the module could reach.
 */
export const FREESTYLE_FRAME_CSP = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  'img-src https: data: blob:',
  "media-src 'self' data: blob:",
  "connect-src 'none'",
  "worker-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join('; ');
