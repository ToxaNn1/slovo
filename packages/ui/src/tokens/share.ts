import { role, withTextSize, type TypeRoleSpec } from './type-role';

/** The tokens of the Share Card. */

/** The format of a Share Card's image: Story (9:16) or Square (1:1). */
export type ShareCardFormat = 'story' | 'square';

/** A format of the poster: a Share Card's, or the wallpaper of a Word. */
export type PosterFormat = ShareCardFormat | 'wallpaper';

/**
 * A Share Card's image in pixels, by format: the Story a true 9:16
 * (the design's 9:16), the Square 1:1.
 */
export const shareImage = {
  story: { width: 1080, height: 1920 },
  square: { width: 1080, height: 1080 },
} as const satisfies Record<ShareCardFormat, { width: number; height: number }>;

/**
 * The poster every Share Card and wallpaper is drawn as (redesign of 27.12,
 * board 15 Б), in points of a card 360 wide, whatever its format: the chip
 * with a quiet line beside it, the headline on a red band slanted up to the
 * right that runs off both edges, the reading text, and at the foot the brand
 * mark with the watermark and a slanted bar.
 */
export const poster = {
  width: 360,
  side: 24,
  chip: { vertical: 7, horizontal: 11, skew: '-8deg', inset: 3 },
  /** Between the chip and its line, and between their rows where both do not fit one. */
  head: { gap: 10, rowGap: 8 },
  /** From the chip down to the band. */
  headGap: 16,
  /** The room above and below the headline inside the band, and how far its edges climb. */
  band: { padding: 22, slant: 16 },
  /** From the band down to the text, and between the text's blocks. */
  textGap: 22,
  blockGap: 14,
  /** The sizes a headline of several words is tried at, the largest at which all fits first. */
  phraseSizes: [44, 38, 31, 24],
  /** The bar at the foot; its ends lean by `lean`. */
  bar: { width: 86, height: 8, lean: 3.6 },
  /** The brand mark's box, whose drawing is `splashMotion.logo`'s. */
  markBox: 100,
  /** A Weekly Recap's number tile, and a goal-day dot as a part of the number's size. */
  stat: { padding: 10, radius: 12, gap: 10, weekDot: 0.42 },
} as const;

/** What differs between the poster's formats, the shares being of the card's height. */
interface PosterFormatLayout {
  /** Where the content's place starts; a wallpaper leaves the clock its room above. */
  readonly top: number;
  /** Where the mark at the foot ends; a wallpaper leaves the lock screen's buttons their room below. */
  readonly foot: number;
  /** The least air between the text and the mark. */
  readonly footGap: number;
  /** The part of the free height that stays above the content. */
  readonly above: number;
  /** The largest a headline of one word gets. */
  readonly wordSize: number;
  readonly type: {
    readonly text: number;
    readonly label: number;
    readonly form: number;
    readonly stat: number;
  };
  /** Each number tile's least width: two to a row, or three. */
  readonly statBasis: `${number}%`;
  readonly mark: { readonly size: number; readonly gap: number; readonly watermark: number };
}

const tallPoster = {
  wordSize: 87,
  type: { text: 21, label: 15, form: 24, stat: 28 },
  statBasis: '40%',
  mark: { size: 43, gap: 10, watermark: 32 },
} as const;

export const posterFormats: Readonly<Record<PosterFormat, PosterFormatLayout>> = {
  story: { ...tallPoster, top: 48 / 640, foot: 601 / 640, footGap: 24, above: 0.38 },
  square: {
    top: 20 / 360,
    foot: 342 / 360,
    footGap: 20,
    above: 0.3,
    wordSize: 84,
    type: { text: 17, label: 13, form: 20, stat: 22 },
    // Three to a row, so a label keeps its word whole.
    statBasis: '28%',
    mark: { size: 32, gap: 7, watermark: 24 },
  },
  wallpaper: { ...tallPoster, top: 0.3145, foot: 0.856, footGap: 20, above: 0.12 },
};

/**
 * The share sheet (board 15 Б): its sides and gaps, the preview with its hair
 * outline, and the format tiles beside it, each with a miniature `thumb` tall
 * (the Square's `square` on each side). `preview` is the most of the screen's
 * height the preview takes. The compact sizes are the iPhone SE's.
 */
export const shareSheet = {
  regular: {
    side: 20,
    gap: 18,
    preview: 0.588,
    tile: { width: 108, height: 132 },
    thumb: { height: 84, square: 56 },
  },
  compact: {
    side: 16,
    gap: 12,
    preview: 0.495,
    tile: { width: 92, height: 108 },
    thumb: { height: 66, square: 46 },
  },
  previewGap: 16,
  frame: { radius: 18, line: 1, lineAlpha: { light: 0.14, dark: 0.16 } },
  tile: { gap: 8, radius: 16, border: 2.5, thumbRadius: 5 },
  /** How long the preview takes from one format's shape to another's. */
  morph: 260,
  save: { minHeight: 44 },
} as const;

/**
 * The lock screen drawn over a wallpaper's preview, never in its picture, as
 * parts of the screen's width (board 15 Б, on 440 points): the date, the clock
 * under it, and the two buttons at the bottom corners.
 */
export const lockScreen = {
  width: 440,
  /** Where the date starts, as a share of the screen's height. */
  top: 86 / 956,
  button: { size: 55, side: 53, bottom: 48, fill: 'rgba(120, 90, 80, 0.45)' },
} as const;

/** The type roles only this area's screens set text in (`typeRoles` joins them). */
export const shareTypeRoles = {
  /*
   * The poster's roles at 360 points wide; the poster scales each by its
   * width, keeping the role's line height as a share of its size.
   */
  /** The chip over a poster's headline. */
  posterChip: withTextSize('still', role('word', '800', 12, 14.4, 0.8, 'uppercase')),
  /** The quiet line beside the chip, such as a Word's grammar. */
  posterMeta: withTextSize('still', role('ui', '600', 15, 18)),
  /** A poster's headline on its band. */
  posterHeadline: withTextSize('still', role('word', '900', 44, 46.2, -0.44)),
  /** A poster's reading text. */
  posterText: withTextSize('still', role('ui', '600', 21, 28.98)),
  /** A label of a poster: over a form, under a number. */
  posterLabel: withTextSize('still', role('ui', '600', 15, 20)),
  /** A form on a poster under its label, such as the non-standard form. */
  posterForm: withTextSize('still', role('word', '600', 24, 31)),
  /** A number of the Weekly Recap on its poster. */
  posterStat: withTextSize('still', role('word', '900', 28, 34)),
  /** The watermark beside the brand mark. */
  posterWatermark: withTextSize('still', role('word', '900', 32, 32, -0.96)),
  /** The date and the clock over a wallpaper's preview, drawn to scale. */
  lockScreenDate: withTextSize('still', role('ui', '600', 20, 20)),
  lockScreenClock: withTextSize('still', role('ui', '700', 103, 108.15, -2.06)),
  /** The share sheet's title. */
  shareSheetTitle: role('word', '900', 23, 26.45),
  shareSheetTitleCompact: role('word', '900', 19, 21.85),
  /** A format tile's label. */
  shareFormat: withTextSize('number', role('ui', '700', 14, 17)),
  /** What saving a wallpaper came to, under the share sheet's button; follows the reader's text size. */
  shareSheetNote: role('ui', '500', 15, 22),
} as const satisfies Record<string, TypeRoleSpec>;
