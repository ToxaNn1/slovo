import { z } from 'zod';

/**
 * «Пост» (04.12): a static carousel of our Words in the `WordPost` design, a
 * red cover, a cream slide per Word and a red end slide, each a 1080×1350 PNG
 * that `studio-render` draws. No model is asked: the texts are the Entries'
 * own, edited by hand.
 */

export const POST_MIN_WORDS = 1;
export const POST_MAX_WORDS = 10;
export const POST_DEFAULT_WORDS = 3;

/** The size of every slide. */
export const POST_SLIDE = { width: 1080, height: 1350 } as const;

/** The texts the carousel starts with (owner, 01.12.2026). */
export const POST_DEFAULTS = {
  cover: 'Слова, яких тобі бракувало.',
  slogan: 'Тримай слово.',
  date: '15.12.2026',
} as const;

const letters = (text: string) => Array.from(text).length;

/** A Word slide's texts from the Entry, before its band. */
const PostWordTextsSchema = z.strictObject({
  word: z.string().trim().min(1).max(30),
  stress: z.int().min(0),
  /** Part of speech and gender, e.g. «іменник, чоловічий рід». */
  pos: z.string().trim().max(80),
  meaning: z.string().trim().min(1).max(400),
  example: z.string().trim().max(400),
  /** The example's author; empty when the source names none. */
  author: z.string().trim().max(80),
});

export type PostWordTexts = z.infer<typeof PostWordTextsSchema>;

const stressOnALetter = (word: { word: string; stress: number }) =>
  word.stress < letters(word.word);
const stressOffTheWord = {
  path: ['stress'],
  message: 'The Stress must fall on a letter of the word',
};

/** One Word slide: the Stress is the index of the one red letter. */
export const PostWordSchema = PostWordTextsSchema.extend({
  /** The red band's label, e.g. «РІДКІСТЬ 1 · 1 / 10» (`postBand`), edited by hand. */
  band: z.string().trim().min(1).max(40),
}).refine(stressOnALetter, stressOffTheWord);
export type PostWord = z.infer<typeof PostWordSchema>;

/** The whole carousel: what the owner edited on the page. */
export const WordPostCarouselSchema = z.strictObject({
  cover: z.string().trim().min(1).max(120),
  words: z.array(PostWordSchema).min(POST_MIN_WORDS).max(POST_MAX_WORDS),
  /** The end slide's line on the black wedge. */
  slogan: z.string().trim().min(1).max(40),
  /** The end slide's «App Store · …». */
  date: z.string().trim().min(1).max(40),
});
export type WordPostCarousel = z.infer<typeof WordPostCarouselSchema>;

/** The cover, a slide per Word and the end slide. */
export const postSlideCount = (carousel: Pick<WordPostCarousel, 'words'>) =>
  carousel.words.length + 2;

/** A Word's Rarity, 1 (most known) to 5. */
const RaritySchema = z.int().min(1).max(5);

/** The band a Word slide starts with: its Rarity and its place, «РІДКІСТЬ 2 · 3 / 10». */
export const postBand = (rarity: number, at: number, total: number) =>
  `РІДКІСТЬ ${String(rarity)} · ${String(at + 1)} / ${String(total)}`;

/**
 * `GET /posts/words/:wordId`: a Word slide filled from the Entry, its Rarity
 * and where it came from. The band is the page's: it knows the Word's place.
 */
export const PostWordDraftSchema = z.strictObject({
  wordId: z.string().min(1).max(100),
  rarity: RaritySchema,
  word: PostWordTextsSchema.refine(stressOnALetter, stressOffTheWord),
});
export type PostWordDraft = z.infer<typeof PostWordDraftSchema>;

/** `POST /posts/pick`: a theme, and how many of our Words to pick for it. */
export const PostPickRequestSchema = z.strictObject({
  theme: z.string().trim().min(2).max(200),
  count: z.int().min(POST_MIN_WORDS).max(POST_MAX_WORDS),
});
export type PostPickRequest = z.infer<typeof PostPickRequestSchema>;

/** What the writer picked: a cover title and the Words' drafts, in the order to post. */
export const PostPickSchema = z.strictObject({
  cover: z.string().trim().min(1).max(120),
  words: z.array(PostWordDraftSchema).min(POST_MIN_WORDS).max(POST_MAX_WORDS),
});
export type PostPick = z.infer<typeof PostPickSchema>;

/** One made carousel: its texts, its slides' PNGs and its group post. */
export const PostItemSchema = z.strictObject({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  carousel: WordPostCarouselSchema,
  /** A URL of each slide's PNG, in order. */
  slides: z.array(z.string().min(1)),
  /** A URL of every slide in one ZIP. */
  zip: z.string().min(1),
  /** `pending` never shows: the post is answered once Telegram answered. */
  group: z.enum(['sent', 'failed', 'off']),
});
export type PostItem = z.infer<typeof PostItemSchema>;

/** `GET /posts`: the latest carousels, newest first. */
export const PostListSchema = z.strictObject({ items: z.array(PostItemSchema) });
export type PostList = z.infer<typeof PostListSchema>;

/** The path `studio-render` draws a carousel's slides at. */
export const POST_STILLS_PATH = '/post-stills';

/** The slides of a carousel, a base64 PNG each, in order. */
export const PostStillsSchema = z.strictObject({
  stills: z
    .array(z.base64())
    .min(POST_MIN_WORDS + 2)
    .max(POST_MAX_WORDS + 2),
});
export type PostStills = z.infer<typeof PostStillsSchema>;
