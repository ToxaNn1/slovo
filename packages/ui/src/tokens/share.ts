import { role, withTextSize, type TypeRoleSpec } from './type-role';

/** The tokens of the Share Card. */

/** The format of a Share Card's image: Story (9:16) or Square (1:1). */
export type ShareCardFormat = 'story' | 'square';

/** The share of the screen's height the Share Card's preview may take, so the sheet fits the SE. */
export const sharePreviewHeightShare = 0.58;

/**
 * A Share Card's image in pixels, by format: the Story a true 9:16
 * (the design's 9:16), the Square 1:1.
 */
export const shareImage = {
  story: { width: 1080, height: 1920 },
  square: { width: 1080, height: 1080 },
} as const satisfies Record<ShareCardFormat, { width: number; height: number }>;

/**
 * Each format's layout, from the design's share board, in its points: the
 * Story 270 by 480, the Square 300 by 300. The kicker tops the card under the
 * brand line, the headline follows it, the giant glyph sits behind them off
 * the right edge, and the slanted footer band holds the Mascot and the
 * watermark.
 */
export const shareCardLayout = {
  story: {
    padding: { horizontal: 20, vertical: 22 },
    kickerTop: 60,
    gap: 8,
    blockGap: 14,
    giant: { size: 320, right: -50, top: 120 },
    mascot: 96,
    footer: 120,
    /** Each stat chip's base width: two to a row. */
    statBasis: '40%',
    type: {
      kicker: 10,
      /** The headline of an Entry. */
      entryHeadline: 40,
      /** The headline of a Weekly Recap, a milestone or a Daily Crossword. */
      headline: 32,
      sub: 12,
      nonStandard: 22,
      stat: 18,
      label: 10,
      watermark: 10,
    },
  },
  square: {
    padding: { horizontal: 18, vertical: 18 },
    kickerTop: 14,
    gap: 8,
    blockGap: 10,
    giant: { size: 220, right: -30, top: 40 },
    mascot: 70,
    footer: 84,
    /** Three to a row, so a label keeps its word whole. */
    statBasis: '30%',
    type: {
      kicker: 10,
      entryHeadline: 30,
      headline: 24,
      sub: 12,
      nonStandard: 16,
      stat: 18,
      label: 10,
      watermark: 10,
    },
  },
} as const;

/** The Share Card's fixed measures, from the design's share board. */
export const shareCardDrawing = {
  /** The brand wedge before the kicker. */
  brand: { width: 9, height: 13 },
  /** The kicker's letter spacing, the headline's and the giant glyph's. */
  tracking: { kicker: 1.5, headline: -1, giant: -8 },
  /** What a giant number's size and its run off the edge are scaled by: two digits, then three or more, so each digit reads. */
  giantNumberScale: { two: 0.5, more: 0.32 },
  /** The raster's dots in the dark Theme, the ink at this opacity. */
  darkDotAlpha: 0.08,
  /** Secondary text over the card: the reading text and the watermark. */
  subOpacity: 0.9,
  watermarkOpacity: 0.8,
  /**
   * The giant glyph behind the text, at this opacity: a faint mark, as the
   * share board's subdued glyph, so the reading text that runs over it keeps
   * its contrast (QA 10.12, «ліщина»).
   */
  giantAlpha: 0.22,
  /** A stat's chip, over red and over the dark ground. */
  chipAlpha: { light: 0.55, dark: 0.1 },
  chipRadius: 9,
  chipPadding: 8,
  /** A goal-day dot across, as a part of the stat's number size. */
  weekDot: 0.42,
  /** The Mascot's whole width with its own padding, which the card scales to its size. */
  mascotBox: 162,
} as const;

/** The type roles only this area's screens set text in (`typeRoles` joins them). */
export const shareTypeRoles = {
  /*
   * The Share Card's roles at the Story's scale; the card scales each by its
   * width, keeping the role's line height as a share of its size.
   */
  /** The giant glyph behind a Share Card's text. */
  shareGiant: withTextSize('still', role('word', '900', 320, 320, -8)),
  /** The kicker over a Share Card's headline. */
  shareKicker: withTextSize('still', role('word', '800', 12, 15.6, 1.5, 'uppercase')),
  /** A Share Card's headline, with room above its glyphs for a Stress mark over a tall vowel. */
  shareHeadline: withTextSize('still', role('word', '900', 44, 48.4, -1)),
  /** A Share Card's reading text. */
  shareSub: withTextSize('still', role('ui', '500', 12, 16.8)),
  /** A label of a Share Card: over a form, under a stat. */
  shareLabel: withTextSize('still', role('ui', '600', 12, 16.8)),
  /** A form on a Share Card under its label, such as the non-standard form. */
  shareForm: withTextSize('still', role('word', '500', 19, 26.6)),
  /** A number of the Weekly Recap on its Share Card. */
  shareStat: withTextSize('still', role('word', '900', 19, 23.2)),
  /** The watermark at the foot of a Share Card. */
  shareWatermark: withTextSize('still', role('ui', '600', 12, 14.4)),
  /** A wallpaper's headline, at the Pro Max's size; the wallpaper sets each size from the screen. */
  wallpaperHeadline: withTextSize('still', role('word', '900', 45, 45, -1)),
  /** A wallpaper's pronunciation and meaning. */
  wallpaperLine: withTextSize('still', role('ui', '500', 19, 26.6)),
  /** What saving a wallpaper came to, under the share sheet's button; follows the reader's text size. */
  shareSheetNote: role('ui', '500', 15, 22),
} as const satisfies Record<string, TypeRoleSpec>;

/**
 * The wallpaper of a Word (mock-up 7.3), as shares of this phone's screen in
 * points, so one drawing fits the SE and the Pro Max. The top stays empty for
 * the clock; the text sits from `textTop` down to `textBottom`, above the
 * slanted band and clear of the two lock-screen buttons beside the Mascot.
 * `base` is the meaning's size as a share of the width; the headline, the
 * pronunciation and the gaps are parts of it.
 */
export const wallpaperDrawing = {
  base: 0.044,
  headline: 2.35,
  pronunciation: 0.8,
  pronunciationOpacity: 0.75,
  lineHeight: 1.4,
  gap: 0.55,
  side: 0.09,
  textTop: 0.47,
  textBottom: 0.8,
  giant: { size: 0.95, right: -0.09, top: 0.3, alpha: 0.2, tracking: -8 },
  band: { height: 0.18, rise: 0.45 },
  /** `bottom` is where Рупор stands at most, and `top` how far up its own width its cap reaches. */
  mascot: { size: 4.2, bottom: 0.065, top: 0.95 },
  /** The raster's dots: the ink at this opacity, lighter in the dark Theme. */
  dotAlpha: { light: 0.1, dark: 0.07 },
  /** A meaning's average letter as a share of its size, to count the letters a line holds. */
  letterShare: 0.5,
} as const;
