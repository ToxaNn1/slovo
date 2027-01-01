import { z } from 'zod';

import { ColorSchema } from './shared';

/**
 * The colour roles of one colour scheme (`docs/design/README.md`). The
 * Core names the roles; an Edition supplies the values.
 */
export const ColorTokensSchema = z.strictObject({
  /** The screen. */
  background: ColorSchema,
  /** Cards, grouped lists and sheets. */
  surface: ColorSchema,
  /** Primary text. */
  ink: ColorSchema,
  /** Secondary labels: part of speech, captions. */
  muted: ColorSchema,
  /** The tagline under the splash's wordmark. */
  tagline: ColorSchema,
  /** The active tab, selected controls: fills, borders and large text, at 3:1 or more on every ground. */
  accent: ColorSchema,
  /**
   * The red of small text (below 18.66 bold or 24 regular) and small icons:
   * links, eyebrows, tags, field labels, problems, the Pronunciation button. Darker than the accent where it must be, so
   * it keeps 4.5:1 on every ground it sits on.
   */
  accentText: ColorSchema,
  /** Decor only; never carries text. */
  decor: ColorSchema,
  /** Category chips, the example-pair box, skeleton blocks. */
  surfaceSunken: ColorSchema,
  /** Card borders, list separators, the tab bar's top line. */
  line: ColorSchema,
  /**
   * A correct answer, as text in this scheme («Правильно!») and the ✓ of a
   * Correction's example pair; the light scheme's also fills the right option
   * under white text in both Themes. Never Decor.
   */
  correct: ColorSchema,
  /**
   * A wrong answer, as text in this scheme («Не цього разу»); the light
   * scheme's also fills the reader's wrong choice under white text in both
   * Themes. Never Decor.
   */
  wrong: ColorSchema,
  /** The filled heart of an Entry in Favorites; never Decor. */
  heart: ColorSchema,
  /** Delete and Clear actions, with white text on them; never Decor. */
  destructive: ColorSchema,
  /** The face of a tile or button. */
  tile: ColorSchema,
  /** The 3D edge of a tile, and its offset shadow. */
  tileEdge: ColorSchema,
  /** The red's edge and its pressed shadow. */
  accentEdge: ColorSchema,
  /** Text, marks and icons on the accent: white, or the ink where white is under 3:1 (ADR 0248). */
  onAccent: ColorSchema,
  /** The crossword's Word, the selected letter. */
  highlight: ColorSchema,
  /** The off track, the locked Badge, the empty tile. */
  silhouette: ColorSchema,
  /** The tab bar, drawn over a blur. */
  tabBar: ColorSchema,
});

export type ColorTokens = z.infer<typeof ColorTokensSchema>;

/** The name of one colour role. */
export const ColorRoleSchema = ColorTokensSchema.keyof();

export type ColorRole = z.infer<typeof ColorRoleSchema>;

const RadiusSchema = z.number().nonnegative();

/**
 * One colour set (CONTEXT.md, Colour Set): a full palette, a light and a dark
 * look, that the reader may draw the app in. A colour set is not a Theme: the
 * Theme picks the look, the colour set the palette.
 */
export const ColorSetSchema = z.strictObject({
  /** The set's id, kept as the reader's choice; its name is in the Edition strings. */
  id: z.string().regex(/^[a-z][a-zA-Z0-9]*$/),
  light: ColorTokensSchema,
  dark: ColorTokensSchema,
});

export type ColorSet = z.infer<typeof ColorSetSchema>;

/** The files that draw one of the app's two families in a Word Font, a file per weight. */
export const FontFilesSchema = z.strictObject({
  files: z
    .array(
      z.strictObject({
        weight: z.enum(['400', '500', '600', '700', '800', '900']),
        /** The file's name in `assets/word-fonts` without the extension, the family the app loads it under. */
        family: z.string().min(1),
      }),
    )
    .min(1),
  /** The share of the type role's tracking it keeps, for a face that needs less. */
  trackingScale: z.number().min(0).max(1),
});

export type FontFiles = z.infer<typeof FontFilesSchema>;

/**
 * One Word Font (CONTEXT.md, Word Font): the faces every text of the app is
 * drawn in, one for each of the Edition's families.
 */
export const WordFontSchema = z.strictObject({
  /** The font's id, kept as the reader's choice; its name is in the Edition strings. */
  id: z.string().regex(/^[a-z][a-zA-Z0-9]*$/),
  /** What draws the `word` and the `ui` family; left out by the default font alone, which is `fontFamilies`. */
  faces: z.strictObject({ word: FontFilesSchema, ui: FontFilesSchema }).optional(),
});

export type WordFont = z.infer<typeof WordFontSchema>;

/**
 * One Feed Background (CONTEXT.md, Feed Background): a photo the reader may
 * put behind the whole Feed.
 */
export const FeedBackgroundSchema = z.strictObject({
  /**
   * The photo's id, kept as the reader's choice, and its file's name in
   * `assets/feed-backgrounds` and its `previews`; its name is in the Edition
   * strings. `none` is «Без фону».
   */
  id: z
    .string()
    .regex(/^[a-z][a-zA-Z0-9]*$/)
    .refine((id) => id !== 'none', '`none` is the choice of no Feed Background'),
  /** Who took the photo, named under it when picked. */
  author: z.string().min(1),
  /**
   * How bright the photo gets: the 99th percentile of its pixels' WCAG
   * luminance. The scrim over it follows from this (ADR 0250).
   */
  brightest: z.number().min(0).max(1),
});

export type FeedBackground = z.infer<typeof FeedBackgroundSchema>;

/**
 * One Feed Music (CONTEXT.md, Feed Music): a piece the reader may have play
 * quietly while the Feed is in sight.
 */
export const FeedMusicSchema = z.strictObject({
  /**
   * The piece's id, kept as the reader's choice, and its file's name in
   * `assets/feed-music`; its name is in the Edition strings. `none` is «Без
   * музики».
   */
  id: z
    .string()
    .regex(/^[a-z][a-zA-Z0-9]*$/)
    .refine((id) => id !== 'none', '`none` is the choice of no Feed Music'),
  /** What its author called the piece, named under it with the author. */
  title: z.string().min(1),
  author: z.string().min(1),
});

export type FeedMusic = z.infer<typeof FeedMusicSchema>;

const sameColors = (first: ColorTokens, second: ColorTokens): boolean =>
  ColorTokensSchema.keyof().options.every((role) => first[role] === second[role]);

/**
 * The design tokens an Edition supplies: `editions/<edition>/tokens.json`.
 * Each group is optional; the Core's neutral tokens fill a group the Edition
 * leaves out. Layouts, sizes and touch targets are never tokens (ADR 0006).
 */
export const EditionTokensSchema = z
  .strictObject({
    colors: z.strictObject({ light: ColorTokensSchema, dark: ColorTokensSchema }).optional(),
    /**
     * The colour sets on «Кольори», in their order. The first is the default and
     * is the palette in `colors`; an id the reader kept that is not here draws
     * the default.
     */
    colorSets: z.array(ColorSetSchema).min(1).optional(),
    /**
     * The Word Fonts on «Кольори», in their order. The first is the default and
     * is `fontFamilies` as it is; an id the reader kept that is not here
     * draws the default.
     */
    wordFonts: z.array(WordFontSchema).min(1).optional(),
    /**
     * The Feed Backgrounds on «Фон Стрічки», in their order after «Без фону»,
     * the default; an id the reader kept that is not here draws none.
     */
    feedBackgrounds: z
      .array(FeedBackgroundSchema)
      .min(1)
      .refine(
        (all) => new Set(all.map(({ id }) => id)).size === all.length,
        'Two Feed Backgrounds share an id',
      )
      .optional(),
    /**
     * The Feed Music on «Музика Стрічки», in its order after «Без музики»,
     * the default; an id the reader kept that is not here plays none.
     */
    feedMusic: z
      .strictObject({
        pieces: z
          .array(FeedMusicSchema)
          .min(1)
          .refine(
            (all) => new Set(all.map(({ id }) => id)).size === all.length,
            'Two pieces of Feed Music share an id',
          ),
        /** Where the pieces come from, opened from their screen. */
        source: z.url({ protocol: /^https$/ }),
        /** The licence they are used under, opened from there too. */
        licence: z.url({ protocol: /^https$/ }),
      })
      .optional(),
    /** Font family names: `word` for Lemmas, Definitions and Examples, `ui` for the rest. */
    fontFamilies: z.strictObject({ word: z.string().min(1), ui: z.string().min(1) }).optional(),
    radii: z
      .strictObject({
        tile: RadiusSchema,
        card: RadiusSchema,
        chip: RadiusSchema,
        button: RadiusSchema,
        sheet: RadiusSchema,
      })
      .optional(),
  })
  .superRefine(({ colors, colorSets, wordFonts }, context) => {
    if (wordFonts !== undefined) {
      const fontIds = wordFonts.map(({ id }) => id);
      if (new Set(fontIds).size !== fontIds.length)
        context.addIssue({
          code: 'custom',
          path: ['wordFonts'],
          message: 'Two Word Fonts share an id',
        });
      wordFonts.forEach(({ faces }, index) => {
        if ((faces === undefined) === (index === 0)) return;
        context.addIssue({
          code: 'custom',
          path: ['wordFonts', index],
          message:
            index === 0
              ? 'The first Word Font is the default and must be `fontFamilies` as they are'
              : 'A Word Font besides the default must name its faces',
        });
      });
    }
    if (colorSets === undefined) return;
    const ids = colorSets.map(({ id }) => id);
    if (new Set(ids).size !== ids.length)
      context.addIssue({
        code: 'custom',
        path: ['colorSets'],
        message: 'Two colour sets share an id',
      });
    const [first] = colorSets;
    if (
      colors !== undefined &&
      first !== undefined &&
      !(sameColors(first.light, colors.light) && sameColors(first.dark, colors.dark))
    )
      context.addIssue({
        code: 'custom',
        path: ['colorSets', 0],
        message: 'The first colour set is the default and must be the palette in `colors`',
      });
  });

export type EditionTokens = z.infer<typeof EditionTokensSchema>;
