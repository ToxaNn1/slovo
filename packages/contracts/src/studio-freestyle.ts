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

export const FreestyleRequestSchema = z.strictObject({
  prompt: z.string().trim().min(1).max(2000),
  seconds: z.int().min(FREESTYLE_MIN_SECONDS).max(FREESTYLE_MAX_SECONDS).default(10),
  size: z.enum(FREESTYLE_SIZES).default('9:16'),
  /** Our app screenshots, uploaded as references (images); the module places them by id. */
  screenshots: z.array(z.uuid()).max(FREESTYLE_SCREENSHOTS).default([]),
  /** Whether the video ends on the SLOVO logo card. */
  endCard: z.boolean().default(true),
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
});
export type FreestyleVideo = z.infer<typeof FreestyleVideoSchema>;
