import { role, withTextSize, type TypeRoleSpec } from './type-role';

/** The tokens of Settings and its panels. */

/**
 * A Settings row's drawing (design `SlovoApp`, Settings): its padding, the
 * gap between its parts, the sunken icon tile at its start with the slanted
 * shape inside, and the chevron that ends a row that opens a screen.
 */
export const settingsRowDrawing = {
  paddingVertical: 14,
  paddingHorizontal: 16,
  gap: 12,
  iconTile: 30,
  iconTileRadius: 9,
  icon: 14,
  chevronWidth: 8,
  chevronHeight: 13,
  /** The most of the row a trailing value takes, so a long email never squeezes the label. */
  trailingMaxWidth: '50%',
} as const;

/**
 * The About screen's panel (design `SlovoApp`, `subAbout`): its height,
 * corner and padding, where the giant letter sits off its top right, and the
 * wedge before the app's name with the gap after it.
 */
export const aboutPanel = {
  height: 150,
  radius: 20,
  padding: 18,
  giant: { right: -30, top: -40 },
  wedge: { width: 23, height: 34 },
  gap: 10,
} as const;

/** The widget guide's numbered steps: the square that holds the number. */
export const guideStep = { badge: 28, badgeRadius: 4 } as const;

/**
 * The drawing of the widgets in the widget guide. It is a picture of the
 * phone, so it does not follow the text size of iOS and its wallpaper is no
 * Edition token. Its widgets are about as wide as board 15's (158 and 346),
 * so its type roles take the board's sizes, scaled to the drawing's width.
 */
export const widgetDrawing = {
  wallpaper: '#3F3128',
  /** The white of the drawing's app icons and caption, with the opacity of each. */
  white: '#FFFFFF',
  iconOpacity: 0.16,
  captionOpacity: 0.7,
  /** The app icons are drawn in two rows of two. */
  iconRows: 2,
  iconRadius: 12,
  /** The widgets' corner radius, the Settings board's 26 (XWidgets: 24). */
  widgetRadius: 26,
  /** The widgets' padding and the gap between their texts, the Settings board's 12 and 6. */
  widgetPadding: 12,
  widgetGap: 6,
  /** The ink outline round a widget and its hard red shadow down and to the right (XWidgets `c`: 2 and 4). */
  border: 2,
  shadow: 4,
  /** The filled sticker of the mode's name: its padding, slant and the inset that keeps the slant inside. */
  sticker: { paddingVertical: 4, paddingHorizontal: 7, skew: '-8deg', inset: 2 },
  /** The red bar under the Lemma: its size, slant and inset. */
  bar: { width: 40, height: 4, skew: '-24deg', inset: 2 },
  /** The medium widget's width over its height, from the design's 364 × 170. */
  mediumAspectRatio: 364 / 170,
  /** The lock-screen widget's width over its height and its corner radius, from the board's 160 × 64 and 18. */
  lockScreenAspectRatio: 160 / 64,
  lockScreenRadius: 18,
  /** The medium and the large widget's sound, heart and share buttons: their square, icon, corner and
   * gap; the `heart` is larger, as its drawing leaves a margin round it. */
  button: { size: 22, icon: 11, heart: 16, radius: 6, gap: 6 },
  /** The pin beside the Pinned Word's sticker «МОЄ СЛОВО». */
  pin: 9,
  /** The Widget Quiz's four options, two by two: their corner, padding and gap. */
  quizOption: { radius: 10, padding: 6, gap: 6 },
} as const;

/**
 * The «Кольори» screen (CONTEXT.md, Colour Set, Word Font): the preview card
 * with its accent shadow, then the Colour Sets two to a row, each tile its
 * set's sunken fill with a slanted accent stripe on its right, then the Word
 * Font choice. On a narrow window (`compactWidth`, the iPhone SE) the tiles
 * are lower.
 */
export const colorSetDrawing = {
  previewBorder: 2.5,
  previewRadius: 20,
  previewShadow: 5,
  previewPadding: 18,
  previewGap: 10,
  /** The sample headword's line in every Word Font, so a font tapped never moves the tiles below. */
  previewHeadwordLine: 38,
  barWidth: 90,
  barHeight: 5,
  /** Room for the sample Definition whole at the largest text size. */
  definitionLines: 4,
  tilesGap: 12,
  tileHeight: 92,
  tileHeightCompact: 78,
  /** A Word Font's tile, its name alone. */
  fontTileHeight: 52,
  tileRadius: 16,
  tilePadding: 12,
  tileBorder: 2.5,
  /** The share of the tile's width the stripe takes, on its right. */
  stripeShare: 0.37,
  /** How far in from the stripe's top-left corner its bottom-left starts, a share of the stripe's width. */
  stripeSlant: 0.3,
  tick: 24,
  tickInset: 8,
  sectionGap: 24,
} as const;

/**
 * The Narrator Voice screen (design `XVoice`): the red scene of the sample
 * Word, its play button and the 16 bars beside it, and the 2×2 voice tiles.
 * The bars take their heights, as shares of `barsHeight`, in turn from the
 * pattern in `barShares` at the chosen voice's position (the board's seeds); while the voice reads, each swings between `barRest` and its full
 * height in `barSwing` ms plus `barSwingStep` for every third bar, a bar
 * `barDelay` ms after the one before it. Each syllable lifts by
 * `syllableLift` for `syllableLiftDuration` ms, `syllableStep` ms after the
 * one before it.
 */
export const narratorVoiceDrawing = {
  sceneRadius: 26,
  scenePaddingTop: 22,
  scenePaddingHorizontal: 20,
  scenePaddingBottom: 20,
  sceneGap: 16,
  syllableGap: 2,
  play: 64,
  playRadius: 18,
  playIcon: 22,
  playGap: 14,
  bars: 16,
  barsGap: 4,
  barsHeight: 40,
  barShares: [
    [0.58, 0.79, 0.69, 0.93, 0.72, 0.86, 0.65, 0.76, 0.62],
    [0.86, 0.965, 0.79, 1, 0.895, 0.72, 0.93, 0.825, 0.79],
    [0.51, 0.93, 0.58, 1, 0.545, 0.895, 0.65, 0.965, 0.58],
    [0.72, 0.825, 0.895, 0.79, 0.93, 0.86, 0.755, 0.825, 0.72],
  ],
  barRest: 0.3,
  barSwing: 420,
  barSwingStep: 80,
  barDelay: 40,
  syllableLift: 5,
  syllableLiftDuration: 500,
  syllableStep: 450,
  choosePaddingTop: 22,
  choosePaddingBottom: 10,
  tile: 64,
  tileRadius: 16,
  tileGap: 10,
  tilePaddingHorizontal: 14,
  /** The least room above and below a voice's name and note, so at the largest text sizes the tile grows round them. */
  tilePaddingVertical: 10,
  tileLineGap: 5,
  descriptionOpacity: 0.75,
} as const;

/**
 * «Мої Теми» (board XMix, variant E): the three setting tiles over the
 * Category groups, each tile with its small bars; a group's covers in two
 * columns while it holds `twoColumnsUpTo` Categories or fewer, else three,
 * each cover with its drawing over a halftone spot and the check box in its
 * corner. A group's button is a sunken plate in its heading.
 */
export const mixScreenDrawing = {
  tile: { height: 118, radius: 18, padding: 12, gap: 10, barsHeight: 22, barGap: 3 },
  /** A bar's height on a tile: the lowest, and how much each step adds. */
  bar: { base: 6, rarityStep: 4, levelStep: 5, radius: 3 },
  groupGap: 22,
  groupButton: { paddingHorizontal: 14 },
  twoColumnsUpTo: 4,
  cover: {
    radius: 20,
    check: {
      side: 24,
      radius: 7,
      inset: 8,
      border: 2,
      /** The empty box's fill, white through, as the board's. */
      emptyFill: 'rgba(255, 255, 255, 0.6)',
      mark: { width: 12, height: 10 },
    },
    /** The line over a cover's name. */
    nameRule: 2,
    offAlpha: 0.45,
    two: {
      gap: 12,
      height: 132,
      name: { x: 14, top: 12, bottom: 14 },
    },
    three: {
      gap: 8,
      height: 92,
      name: { x: 10, top: 9, bottom: 11 },
    },
  },
  sheetOption: { height: 56, radius: 14 },
  /** The dashed row of the kinds' sheet that opens the Categories of Corrections. */
  subRow: { radius: 12, border: 1.5 },
} as const;

/** A stepper's drawing (board 11, 90): the sunken track's padding and corner, and the − and + tiles. */
export const stepperDrawing = {
  padding: 10,
  radius: 20,
  tile: 64,
  tileRadius: 16,
  /** Takes back what the value's line stands taller than its digits, so the track keeps its height. */
  valueMargin: -8,
} as const;

/**
 * An option screen's drawing (board 11, 85): the padding of the card that
 * holds the sample and its explaining line, the gap between the two, the
 * narrowest the line gets beside the sample before it drops under it, and
 * the padding of an option's row.
 */
export const optionScreenDrawing = {
  samplePadding: 18,
  sampleGap: 16,
  explanationMinWidth: 140,
  optionPaddingVertical: 17,
} as const;

/** A code cell's drawing (board 11, 96): its height, corner and ring. */
export const codeCellDrawing = { height: 62, radius: 13, border: 2 } as const;

/** The Account card of the signed-in Account screen (board 11, 97): its corner. */
export const accountCardRadius = 20;

/**
 * The Rarity Range picker of Settings (owner's shots 16.11): five slanted bars
 * of rising height, the lowest `barBase` points tall and each next one
 * `barStep` taller, `gap` apart and leaning `skew` to the right; the number
 * sits `numberInset` above a bar's foot. A bar the range takes dips to
 * `dip` of its height and springs back with `spring`. A drag starts once the
 * finger moves `dragStart` points sideways and gives way to the page's scroll
 * after `scrollYield` points up or down.
 */
export const rarityRangeDrawing = {
  headerGap: 12,
  barBase: 34,
  barStep: 10,
  gap: 6,
  radius: 3,
  skew: '-12deg',
  numberInset: 6,
  dip: 0.82,
  spring: { dampingRatio: 0.45, duration: 520 },
  dragStart: 6,
  scrollYield: 12,
} as const;

/**
 * The daily wallpaper guide (board 16 Б). A pair is a size on the iPhone SE and on the
 * Pro Max; a phone between the two takes its share (`widths`).
 */
export const wallpaperGuide = {
  widths: [375, 440],
  side: [16, 20],
  gap: [12, 18],
  /** The header's room under the safe area, and the buttons' over it or, with none, over the screen's end. */
  top: 6,
  bottom: { overInset: 10, least: 18 },
  headerGap: 14,
  /** The bar of steps, one slanted segment each, filling in `fill` ms. */
  progress: { height: 9, gap: 5, skew: '-24deg', textGap: 12, fill: 240 },
  /** Between the bubble and the Mascot under it. */
  stageGap: [28, 40],
  /**
   * The Mascot's speech bubble: it grows out of its tail in `grow` ms, or fades in within
   * `fade` ms under Reduce Motion. The tail ends `right` points from the bubble's right edge
   * and hangs `drop` points under it, its tip `tip` points from the tail's left.
   */
  bubble: {
    border: 2.5,
    radius: 28,
    paddingVertical: [20, 26],
    paddingHorizontal: [16, 22],
    gap: 14,
    tail: { width: 46, height: 30, right: [96, 124], drop: 27, tip: 34 },
    grow: 220,
    fade: 150,
  },
  /** The Mascot under the bubble's tail; it hops `hop` points in `hopDuration` ms at each new line. */
  mascot: { width: [112, 190], right: [6, 14], hop: 10, hopDuration: 180 },
  /**
   * A button of Shortcuts drawn in a sentence, whose lines are `lineHeight` of the text's size;
   * `wordGap` is a word space as a share of it.
   */
  inline: {
    paddingVertical: [5, 6],
    paddingHorizontal: [9, 11],
    margin: 2,
    radius: 9,
    gap: 6,
    icon: [19, 22],
    wordGap: 0.26,
    lineHeight: 1.55,
  },
  /** The lines to look over on the last page, each after a ticked slanted box. */
  check: { gap: [16, 22], top: 6, box: 24, boxRadius: 6, skew: '-8deg', textGap: 12, tick: 18 },
  /** The buttons at the foot: the quiet one takes `quietShare` of the red one's width. */
  button: { height: 54, radius: 16, side: 6, gap: 10, inner: 9, arrow: 18, quietShare: 1.15 },
  /**
   * The first page: the lock screen, `aspect` times as tall as it is wide, under the panel
   * whose top edge climbs `rise` points to the right. A panel taller than `coversFrom` of the
   * screen would cut the meaning, so the drawing leaves it out. The headword's band on the
   * poster (`posterFormats.wallpaper`) ends `wordEnd` of the width down: where the panel climbs
   * past that, the drawing moves up.
   */
  intro: {
    aspect: [1.976, 2],
    rise: 30,
    paddingTop: 46,
    paddingBottom: [22, 40],
    gap: 12,
    buttonTop: 4,
    coversFrom: 0.35,
    wordEnd: 1.15,
    strip: { over: 10, height: 60 },
  },
  /** The day and the time over the wallpaper, as shares of its width. */
  clock: { top: 78 / 440, day: 20 / 440, time: 103 / 440 },
} as const;

/** The type roles only this area's screens set text in (`typeRoles` joins them). */
export const settingsTypeRoles = {
  /** `sub` that keeps its size at every phone text size. */
  widgetSub: withTextSize('still', role('ui', '500', 15, 21)),
  /** The name under an icon on the «Іконка застосунку» screen. */
  appIconName: role('ui', '600', 14, 15.4),
  /** `sub` whose text grows up to the number cap with the phone's text size. */
  widgetGuideSub: withTextSize('number', role('ui', '500', 15, 21)),
  /** The sample Word on the «Кольори» screen's preview card, in the Word Font in effect. */
  colorSample: role('word', '900', 30, 34, -0.8),
  /** A Colour Set's name on its tile. */
  colorSetName: role('word', '800', 15, 17),
  /** The Narrator Voice screen's sample Word, syllable by syllable. */
  voiceSample: withTextSize('still', role('word', '900', 44, 44, -1.5)),
  /** The caption under the sample Word: its syllables and part of speech. */
  voiceCaption: role('ui', '600', 15, 15),
  /** The «ЧИТАЄ · …» and «ОБЕРИ ГОЛОС» labels of the voice screen. */
  voiceLabel: role('word', '700', 12, 12, 1.5, 'uppercase'),
  /** The «РІДКІСТЬ» heading of the Rarity Range picker in Settings. */
  rangeTitle: role('word', '900', 15, 18, 0.5, 'uppercase'),
  /** The range the Rarity Range picker holds, «від 2 до 4». */
  rangeValue: role('ui', '700', 15, 18),
  /** The number on a bar of the Rarity Range picker. */
  rangeNumber: role('word', '900', 19, 19),
  /** The number of a step of the widget guide. */
  guideNumber: withTextSize('still', role('ui', '700', 15, 15)),
  /** The title of a step of the widget guide. */
  guideTitle: withTextSize('number', role('ui', '700', 19, 22.4)),
  /** The mode's name on the filled sticker of a drawn widget (XWidgets and the Settings board: 8, tracked 1). */
  widgetMode: withTextSize('still', role('word', '800', 8, 10, 1, 'uppercase')),
  /** The Lemma on a drawn small or lock-screen widget (the Settings board: 18). */
  widgetSmallLemma: withTextSize('still', role('word', '900', 18, 18)),
  /** The Lemma on a drawn medium or large widget (the Settings board: 18). */
  widgetLemma: withTextSize('still', role('word', '900', 18, 18)),
  /** The short line under the Lemma on a drawn medium or large widget (XWidgets: Onest 500, scaled). */
  widgetLine: withTextSize('still', role('ui', '500', 12, 16)),
  /*
   * The daily wallpaper guide (board 16 Б), at the iPhone SE's sizes; the guide sets each
   * between them and the Pro Max's (`wallpaperGuideSizes`).
   */
  /** The heading of the first page. */
  wallpaperGuideTitle: withTextSize('number', role('word', '900', 20, 22.8)),
  /** The text under it. */
  wallpaperGuideText: role('ui', '500', 16, 22.4),
  /** «1 з 4» beside the bar. */
  wallpaperGuideCount: withTextSize('number', role('word', '900', 14, 14)),
  /** What the Mascot says at a step. */
  wallpaperGuideLine: withTextSize('number', role('ui', '600', 21, 28.35)),
  /** A button of Shortcuts drawn in that line. */
  wallpaperGuideInline: withTextSize('number', role('ui', '700', 18, 20.7)),
  /** The heading of the last page. */
  wallpaperGuideCheckTitle: withTextSize('number', role('word', '900', 25, 28.5)),
  /** A line to look over under it. */
  wallpaperGuideCheck: withTextSize('number', role('ui', '700', 15.5, 19.4)),
  /** The label of the quiet button that opens Shortcuts. */
  wallpaperGuideQuiet: withTextSize('number', role('ui', '700', 14.5, 17.4)),
  /** The day and the time of the drawn lock screen, at the Pro Max's sizes. */
  wallpaperGuideDay: withTextSize('still', role('ui', '600', 20, 24)),
  wallpaperGuideTime: withTextSize('still', role('ui', '700', 103, 108.2, -2)),
  /** The name of a row on the Hidden screen. */
  hiddenName: withTextSize('number', role('ui', '700', 15, 18)),
  /** The kind label under a name on the Hidden screen: «запис», «категорія», «тип карток». */
  hiddenKind: role('ui', '500', 12, 12),
  /** A reminder's time on its Settings row. */
  reminderTime: role('word', '500', 19, 22.5),
  /** The giant letter behind the About screen's panel. */
  aboutGiant: withTextSize('still', role('word', '900', 220, 220)),
  /** The app's name on the About screen's panel. */
  aboutName: withTextSize('number', role('word', '900', 26, 26, -1)),
  /** What SLOVO is, on the About screen's card. */
  aboutDescription: role('word', '500', 19, 25.9),
  /** Settings' title beside its back tile (design `SlovoApp`, Settings). */
  settingsTitle: withTextSize('number', role('word', '800', 19, 19)),
  /** The large sample of an option screen, such as the Daily Goal's number (board 11, 85). */
  optionSample: withTextSize('number', role('word', '900', 56, 56)),
  /** An option's label in the list of an option screen. */
  optionLabel: role('ui', '600', 15, 15),
} as const satisfies Record<string, TypeRoleSpec>;

/** The daily wallpaper guide's type sizes on the iPhone SE and on the Pro Max. */
export const wallpaperGuideSizes = {
  wallpaperGuideTitle: [20, 25],
  wallpaperGuideText: [16, 18],
  wallpaperGuideLine: [21, 26],
  wallpaperGuideInline: [18, 21],
  wallpaperGuideCheckTitle: [25, 33],
  wallpaperGuideCheck: [15.5, 18],
  wallpaperGuideQuiet: [14.5, 16],
} as const satisfies Partial<Record<keyof typeof settingsTypeRoles, readonly [number, number]>>;

/**
 * The app icon screen («Іконка застосунку»), from the owner's mock-up of
 * 25.12: three icons to a row, each preview 92 points with a 23% corner, the
 * chosen one ringed in ink across a gap. `previewPixels` is the preview's
 * picture at 3×, and `iconPixels` the side iOS takes for an app icon.
 */
export const appIconDrawing = {
  preview: 92,
  previewPixels: 276,
  iconPixels: 1024,
  cornerShare: 0.23,
  ringGap: 4,
  ringWidth: 3,
  rowGap: 16,
  /** Three icons to a row fit the SE's 335 points: 3 × 106 + 2 × 8. */
  columnGap: 8,
  labelGap: 9,
} as const;

/**
 * The «Фон Стрічки» screen: three small Feeds to a row in the photos' shape
 * (`aspectRatio`), which share the whole width of the content, the chosen one
 * ringed in ink across a gap, each name under its own, and the gap over the
 * line that says whose photo it is.
 */
export const feedBackgroundDrawing = {
  columns: 3,
  aspectRatio: 330 / 715,
  radius: 14,
  ringGap: 3,
  ringWidth: 3,
  rowGap: 16,
  /** Between two rings; the photos themselves stand two rings further apart. */
  columnGap: 4,
  labelGap: 6,
  creditGap: 20,
} as const;
