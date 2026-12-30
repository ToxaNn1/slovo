import type { Wedge } from './base';
import { role, withTextSize, type TypeRoleSpec } from './type-role';

/** The tokens of the Profile and Saved: Level, Badges, the calendar and Collections. */

/** The marks of the Collection cards of the Collections screen, in turn by the card's place. */
export const collectionMarks = [
  [
    [0, 0],
    [1, 0],
    [1, 1],
  ],
  [
    [0, 0],
    [1, 0.3],
    [1, 1],
    [0, 0.7],
  ],
  [
    [0.5, 0],
    [1, 1],
    [0, 1],
  ],
  [
    [0, 0],
    [1, 0],
    [0.6, 1],
    [0, 1],
  ],
  [
    [0, 0.3],
    [1, 0],
    [1, 0.7],
    [0, 1],
  ],
  [
    [0.3, 0],
    [1, 0],
    [0.7, 1],
    [0, 1],
  ],
] as const satisfies readonly Wedge[];

/**
 * The Profile (`docs/design/export/2026-12-28`, `Uphone`, `Ufull`, `Userie`):
 * the head's bottom (its top is `tabTitleTop`), the slant of its bars, the
 * room over the tabs, under them and over the last buttons, and the gaps of
 * a tab's blocks. Under `compactBelow` wide, a phone narrower than the
 * board's, the big number, the Badges' marks and the calendar's legend take
 * their compact sizes.
 */
export const profileScreen = {
  headBottom: 6,
  compactBelow: 428,
  barSkew: '-28deg',
  tabsTop: 20,
  tabTop: 24,
  gap: 22,
  footTop: 30,
  footGap: 12,
  /** An edge or a rule drawn as a line this wide. */
  rule: 2,
} as const;

/**
 * The Profile's card: the Mascot looking out over its top edge, its outline
 * and hard accent shadow, the Level's slanted label and the share button,
 * the reader's name over a slanted bar, the Level's segments, and under a
 * rule the Streak with the Best Streak's tile.
 */
export const profileCard = {
  /** The card's top under the head, where the Mascot stands; without the Mascot the head's own room. */
  top: 56,
  mascot: { width: 104, right: 60, top: -28 },
  border: 2.5,
  radius: 30,
  padding: 20,
  shadow: 8,
  headGap: 12,
  chip: { paddingX: 14, paddingY: 10, inset: 4, skew: '-10deg' },
  share: { width: 50, height: 46, radius: 12, skew: '-6deg', icon: 22 },
  nameTop: 20,
  bar: { width: 160, height: 9, top: 12, inset: 4 },
  segments: { count: 10, height: 12, gap: 5, top: 22, inset: 4 },
  leftTop: 12,
  streakTop: 20,
  streakGap: 14,
  /** Between a long Streak and its words under it on a narrow phone. */
  stackedGap: 8,
  record: { padX: 12, padY: 13, radius: 16, gap: 7, edge: 5 },
} as const;

/** The Profile's two tabs: their height, and the slanted accent bar over the rule under the open one. */
export const profileTabs = { height: 52, bar: { height: 8, inset: '14%', bottom: -5 } } as const;

/**
 * The Profile's plain cards: a tile over its edge, its corner, and the
 * progress bar; the next Badge's card, the freeze row and the goal's card
 * with their paddings and gaps.
 */
export const profileCards = {
  radius: 20,
  bar: 12,
  next: {
    paddingX: 18,
    paddingTop: 16,
    paddingBottom: 18,
    gap: 16,
    lines: 10,
    mark: 124,
    compactMark: 100,
  },
  freeze: {
    paddingX: 18,
    paddingY: 14,
    gap: 14,
    icon: { width: 44, height: 40, radius: 12, glyph: 22 },
  },
  goal: { padding: 18, gap: 14, headGap: 8 },
} as const;

/** The Badges on the Profile: three to a row, each mark over its name and its date or progress. */
export const badgeShelf = {
  columns: 3,
  gap: 12,
  rowGap: 24,
  mark: 108,
  compactMark: 92,
  nameTop: 9,
  noteTop: 6,
  headTop: 32,
  headBottom: 18,
  allTop: 30,
} as const;

/**
 * The Badge stamp, from board XBadges «Штамп» (decision 13): under the giant
 * cream kicker the earned Badge's mark in its family's shape lands on red.
 * It flies in from `from`, presses to `press` at the blow, under a dotted
 * ink ring and a light shake, springs to `bounce` and rests at `turn`: the
 * hit, about 0.7 s. Then the ribbon flies in from the left and the button
 * comes in, and the stamp rests, about 1.1 s.
 */
export const badgeStamp = {
  markSide: 120,
  /** The name's line: a Word Font's capital «Д» hangs under its line and never touches the next one. */
  nameLine: 32,
  /** The mark flies in from this scale and turn. */
  from: { scale: 2.6, turn: -26 },
  /** The scale of the mark at the blow. */
  press: 0.9,
  /** The turn of the kicker and of the mark at rest. */
  turn: -8,
  bounce: 1.06,
  /** The dotted ink ring round the mark: it grows from `from` to 1 at the blow, then to `to` as it fades. */
  ring: { side: 180, width: 6, from: 0.6, to: 1.35 },
  /** The light shake at the blow, in points, one step per `frames.shake` share. */
  shake: { x: [0, -3, 3, -1, 0], y: [0, 2, -2, 1, 0] },
  /**
   * Where each frame ends, as a share of the motion: the mark lands pressed
   * at `fly`, springs at `bounce` and rests at `rest`, which ends the hit;
   * the ribbon and the button are in by `ribbon`; the rest of the motion is
   * the stamp at rest.
   */
  frames: {
    fly: 0.21,
    bounce: 0.3,
    rest: 0.39,
    ribbon: 0.51,
    ring: { in: 0.18, blow: 0.27, out: 0.63 },
    shake: [0.19, 0.22, 0.25, 0.28, 0.33],
  },
  /** The depth of the hard ink edge under the stamped mark. */
  drop: 6,
  /**
   * The height of the board's phone. On a shorter screen the vertical gaps,
   * the mark and its ring and the Mascot are drawn smaller by the ratio, so
   * «ЗАБРАТИ» stays on screen; the rest scrolls above it at large text.
   */
  boardHeight: 844,
  padding: { top: 90, horizontal: 28, bottom: 40 },
  /** The ring round the mark overlaps the giant word's foot. */
  markTop: -18,
  nameTop: 16,
  lineTop: 6,
  /** The ink ribbon at the bottom left, over the button: it flies in from `from` points to the left. */
  ribbon: { top: 18, turn: -6, from: -30, padding: { vertical: 7, horizontal: 10 } },
} as const;

/** The toast of a Badge earned during a Game: the mark, its name and the stamp's line, on the Theme's ink. */
export const badgeToast = {
  markSide: 40,
  gap: 12,
  padding: 12,
  radius: 16,
  /** The toast is this wide at most, with `horizontal` free on each side. */
  width: 340,
  /**
   * Under the top safe area, above the question: never over the Game's
   * answers (sim bug 01.12).
   */
  top: 8,
  horizontal: 16,
  /** The space between the name and the line. */
  linesGap: 4,
  /** The line is a little quieter than the name. */
  lineOpacity: 0.85,
  /** A hard shadow under the toast. */
  shadow: '0 6px 0 rgba(0, 0, 0, 0.3)',
} as const;

/** The Badge's mark on its Share Card, as on the poster. */
export const badgeShareMark = { side: 28 } as const;

/**
 * The Badge grid: marks in rows of their Badge family under its name, five
 * to a row of the Profile (`side`), three with their texts on the Badges
 * screen (`screen`).
 */
export const badgeGrid = {
  side: 48,
  columns: 5,
  gap: 10,
  familyGap: 14,
  headGap: 10,
  pressedScale: 0.88,
  /**
   * The Badges screen (`Uall`): three marks to a row, `mark` wide at most,
   * each over its name and status, under a family's name beside a slanted bar.
   */
  screen: {
    columns: 3,
    mark: 108,
    familyGap: 32,
    headGap: 18,
    rowGap: 24,
    columnGap: 12,
    textGap: 9,
    statusTop: -3,
    nameLines: 3,
    bar: { width: 9, height: 20, gap: 10, skew: -14 },
  },
} as const;

/**
 * The Badge families overview heading the Badges screen (`XBadges` fams): a
 * card of `width` for each family in a row that scrolls sideways, its mark
 * at `mark` beside the name and count, the description, and the shape under
 * a rule.
 */
export const badgeFamilies = {
  width: 260,
  mark: 96,
  padding: 22,
  radius: 22,
  gap: 18,
  headGap: 18,
  nameGap: 6,
  shapeGap: 10,
  shapeTop: 14,
  rule: 1,
  edge: 5,
  cardGap: 14,
  /** The lines a family's name may take, such as «Перші перемоги» at a large text size. */
  nameLines: 2,
} as const;

/**
 * A Badge's mark (`XBadges`): the family's shape in its tone's ring, the face
 * set inside it by `ring` of the side, over a drop shadow `drop.large` deep
 * above `drop.over` and `drop.small` at it and below. A locked face is the
 * ring's grey at `lockedFace`; a Badge in progress fills its face in red at
 * `progress`.
 */
export const badgeMark = {
  ring: 0.07,
  lockedFace: 0.5,
  progress: 0.38,
  drop: { over: 40, large: 4, small: 2 },
} as const;

/** The square tile shape of a Badge family, its corners cut. */
export const badgeTile = [
  [0.14, 0],
  [0.86, 0],
  [1, 0.14],
  [1, 0.86],
  [0.86, 1],
  [0.14, 1],
  [0, 0.86],
  [0, 0.14],
] as const satisfies Wedge;

/** The checker tile shape of a Badge family, two corners cut by 10% of the side: top left and bottom right. */
export const badgeChecker = [
  [0.1, 0],
  [1, 0],
  [1, 0.9],
  [0.9, 1],
  [0, 1],
  [0, 0.1],
] as const satisfies Wedge;

/** The wedge shape of the Рівні Badge family: its left edge short, its right edge full height. */
export const badgeWedge = [
  [0, 0.18],
  [1, 0],
  [1, 1],
  [0, 0.82],
] as const satisfies Wedge;

/**
 * The face of a `checker` Badge in place of its symbol: a square of
 * `cells` by `cells`, `side` of the mark's side, centred on the cream inset.
 */
export const badgeCheckerFace = { cells: 3, side: 0.48 } as const;

/**
 * A drawn Badge (`Usheet`), in the units of its drawing, `box` to the mark's
 * side with the hard shadow inside: the outline, the rim of an ink card and
 * the shadow's offset; the line and dashes of a card not yet earned; its
 * dots; and how much of one colour is mixed into another. `bleed` is the room
 * the vector gets past the mark's side, so no tip is cut.
 */
export const badgeDrawn = {
  box: { left: -6, top: -8, side: 218, bleed: 4 },
  outline: 6,
  shadow: 9,
  rim: { line: 5, transform: 'translate(100 97) scale(0.9) translate(-100 -97)' },
  unearned: { line: 5, dash: [13, 9] },
  dots: { line: 3.4, dash: [0.01, 11], opacity: 0.16 },
  mix: { ground: 0.2, figure: 0.1, rays: 0.18 },
  /** The slanted window through which a locked Badge shows its colours. */
  gleam: 'M118 -20H178L82 220H22Z',
  /** The slanted top of the colour in progress: its middle at nothing and at the whole, and its rise to each side. */
  progress: { empty: 193, height: 190, slant: 8, left: -10, right: 220, bottom: 230 },
} as const;

/**
 * The slanted «НОВА» tag over an earned Badge's top right corner (`Usheet`):
 * `large` on a mark `large.over` wide or wider, standing out by its share of
 * the side; the small one on a smaller mark.
 */
export const badgeNewTag = {
  skew: -10,
  top: -10,
  /** Stands out past a small mark's right edge less than the gap to the next mark, so tags in a row never touch (app pass 06.12). */
  right: -8,
  /** How far left of the mark the tag may spread, so it never wraps over a small mark. */
  reach: 60,
  paddingHorizontal: 6,
  paddingVertical: 5,
  large: { over: 96, right: -1 / 6, paddingHorizontal: 9, paddingVertical: 6 },
  /**
   * How far the tag stands above its mark's top; a row of marks keeps this
   * room above it, so the tag covers no heading over the row (app pass 29.11).
   */
  rise: 10,
} as const;

/** Spacing the design draws between the steps of the 4-pt grid on the field that names a Collection. */
export const cardSpace = {
  /** Around the content of the field that names a Collection. */
  collectionPadding: 18,
} as const;

/** The Collection menu's group of rows (board 09): its corner and the padding of a row. */
export const collectionMenu = {
  radius: 16,
  rowPaddingVertical: 17,
  rowPaddingHorizontal: 16,
} as const;

/**
 * The name sheet of a Collection (board 09): the field's height, corner,
 * border and side padding, the gap between the input and the counter, the
 * inset of the refusal and the shake of a refused name.
 */
export const collectionNameField = {
  height: 60,
  radius: 16,
  border: 2,
  paddingHorizontal: 16,
  gap: 10,
  /** The refusal under the field sits in this far. */
  refusalInset: 4,
  shake: [-8, 7, -4, 3, 0],
  shakeDuration: 400,
} as const;

/**
 * A Collection's screen (board 09): the chevron that ends a row, the gap
 * between the header's tiles and the title, between the title and its count,
 * the space around the «Поділитися посиланням» button at the foot and its
 * red wedge.
 */
export const collectionScreen = {
  chevron: { width: 10, height: 16 },
  titleTop: 18,
  countGap: 6,
  footerPadding: 20,
  /** The least room under «Поділитися» on a phone with no home indicator. */
  footerBottom: 16,
  /** How far the list fades into the ground above «Поділитися», so its last row reads as going on. */
  fade: 24,
  /** The red wedge before the button's label. */
  mark: { width: 12, height: 14 },
} as const;

/** A Collection's card on the Collections screen (design `SlovoApp`, the Collections tab). */
export const collectionCard = {
  height: 150,
  /** The corner of a card and of the dashed «Нова колекція» card (board 09). */
  radius: 18,
  /** The dashed outline of the «Нова колекція» card. */
  newBorder: 2.5,
  /** The red «+» tile of the «Нова колекція» card: its side, its corner, the depth of its edge and its glyph. */
  plus: { side: 40, radius: 12, depth: 4, glyph: 18 },
  padding: 14,
  /** Between the cards, across and down. */
  gap: 12,
  mark: 34,
  /** Between the name and the count. */
  textGap: 6,
  /** The most lines a Collection's name takes, and the least share of its size it shrinks to. */
  nameLines: 3,
  nameFloor: 0.8,
  countOpacity: 0.85,
} as const;

/**
 * The shapes in the corner of a Collection's cover, in turn (board 14B): a big one at the
 * edge and a small one at its left foot, a wedge or a circle.
 */
export const coverShapes = [
  {
    big: [
      [0.5, 0],
      [1, 0.4],
      [1, 1],
      [0, 1],
      [0, 0.4],
    ],
    small: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
  },
  {
    big: [
      [0, 0.2],
      [1, 0],
      [1, 0.8],
      [0.4, 0.8],
      [0.2, 1],
      [0.2, 0.8],
      [0, 0.8],
    ],
    small: [
      [0, 0],
      [1, 0.5],
      [0, 1],
    ],
  },
  {
    big: [
      [0.5, 0],
      [0.6, 0.3],
      [1, 0.4],
      [0.65, 0.6],
      [0.75, 1],
      [0.5, 0.75],
      [0.25, 1],
      [0.35, 0.6],
      [0, 0.4],
      [0.4, 0.3],
    ],
    small: [
      [0, 0],
      [1, 0],
      [0.5, 1],
    ],
  },
  {
    big: [
      [0.5, 0],
      [1, 0.25],
      [1, 0.75],
      [0.5, 1],
      [0, 0.75],
      [0, 0.25],
    ],
    small: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
  },
  {
    big: [
      [0.5, 1],
      [0, 0.35],
      [0.2, 0],
      [0.5, 0.2],
      [0.8, 0],
      [1, 0.35],
    ],
    small: [
      [0, 0],
      [1, 0],
      [0.5, 1],
    ],
  },
  {
    big: [
      [0, 0.6],
      [0.3, 0.2],
      [0.6, 0.45],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    small: 'circle',
  },
] as const satisfies readonly { readonly big: Wedge; readonly small: Wedge | 'circle' }[];

/**
 * The covers of the «До колекції» sheet (board 14B). A cover's `art` is its big shape's side,
 * its small one's and how far that stands out to the left. The name starts `rest` under the
 * cover's padding, or under the art when its first line would run into it. A filed cover wears
 * a `ring` this far out and a `check`, which come in over `appear` milliseconds. The
 * `preview` short of room shrinks its name to `nameFloor` at most, by `nameMargin` more than its area asks. `compact` is the iPhone SE's.
 */
export const collectionCover = {
  compact: { height: 92, rest: 18, art: { side: 40, small: 17, out: 7 } },
  regular: { height: 112, rest: 34, art: { side: 50, small: 21, out: 8 } },
  preview: {
    compact: { width: 130, height: 84, rest: 0, art: { side: 38, small: 16, out: 6 } },
    regular: { width: 176, height: 120, rest: 0, art: { side: 54, small: 23, out: 9 } },
    nameFloor: 0.6,
    nameMargin: 0.95,
    refusedOpacity: 0.6,
  },
  radius: 18,
  padding: 12,
  textGap: 5,
  /** Between the art and a name that starts under it, whose letters iOS draws high in their line. */
  artGap: 8,
  gap: { across: 12, down: 14 },
  ring: { out: 6, width: 3 },
  check: { side: 30, inset: 9, radius: 9, icon: 20, stroke: 3.8 },
  add: { border: 2.5, gap: 8, icon: 26, stroke: 3 },
  appear: 180,
} as const;

/**
 * The «До колекції» sheet (board 14B): its blocks' gaps, the room its scroll leaves around the
 * covers for their rings, the most of the window its content takes, the dashed frame of a reader
 * with no Collections yet, and the step that names a new one. The sheet's sides are `compactOut`
 * nearer the edges on a compact phone.
 */
export const collectionSheet = {
  gap: 12,
  looseGap: 18,
  compactOut: 4,
  ringRoom: 8,
  tallest: { compact: 0.765, regular: 0.725 },
  empty: {
    height: { compact: 200, regular: 250 },
    radius: 22,
    gap: 14,
    mascot: { compact: 100, regular: 130 },
  },
  labelGap: 8,
  refusalTop: 10,
  field: { height: 54, radius: 15, border: 2.5, padding: 16 },
  refusal: { gap: 8, side: 22, skew: '-8deg' },
} as const;

/**
 * A day of the Active Days calendar: a tile of this height and corner over a
 * hard edge this deep, `gap` apart in a week and `rowGap` between weeks, a
 * day to come outlined by a dashed line this wide, and the mark on it. The
 * `legend` under it draws the same tiles small.
 */
export const calendarDay = {
  height: 46,
  radius: 14,
  gap: 7,
  rowGap: 9,
  edge: 4,
  futureBorder: 2,
  glyph: 20,
  legend: {
    width: 26,
    height: 24,
    radius: 7,
    edge: 2,
    glyph: 13,
    textGap: 8,
    gap: 12,
    top: 20,
  },
  /** A square day of the Break card's strip (`XSaved` p1): its corner and its edge. */
  square: { radius: 9, edge: 3 },
  /** The frost over a frozen day of a strip: diagonal stripes this wide, this far apart, in this ink. */
  frost: { stripe: 2, step: 7, color: 'rgba(20, 12, 10, 0.25)' },
} as const;

/**
 * The Profile's Break card (p1), from board 10: the card's padding, corner
 * and gap, the ghost number's place and opacity, the two slanted bars before
 * «ПЕРЕРВА», the width the paused line wraps in, the strip's card and the
 * inset of the next Break's line.
 */
export const breakCard = {
  padding: { vertical: 22, horizontal: 20 },
  radius: 24,
  gap: 12,
  ghost: { right: -6, top: -30, opacity: 0.35 },
  bar: { width: 7, height: 24, gap: 4, skew: '-14deg' },
  kickerGap: 10,
  pausedWidth: 230,
  strip: { padding: 16, radius: 20, gap: 6 },
} as const;

/**
 * The Profile's Streak freeze card (p2): an ink card with its chip and its
 * 7-day strip of square days, and under it a row of two sunken tiles.
 */
export const freezeCard = {
  padding: 20,
  radius: 24,
  gap: 14,
  chip: { height: 30, paddingX: 10, radius: 9 },
  strip: { gap: 6 },
  day: { radius: 9 },
  /** The card's line under its title, a little faded. */
  textOpacity: 0.8,
  tiles: { gap: 12, padding: 16, radius: 20, inside: 8 },
} as const;

/**
 * The new Level screen (board 10, p6): the small turned cream «РІВЕНЬ» in
 * the corner, the Level's giant number stamped on red under it, then the
 * title and the line.
 */
export const newLevelStamp = {
  /**
   * The height of the board's phone. On a shorter screen the vertical gaps,
   * the number and the Mascot are drawn smaller by the ratio of the heights,
   * so «ГОТОВО» stays on screen; the rest scrolls above it at large text.
   */
  boardHeight: 844,
  padding: { top: 120, horizontal: 28, bottom: 40 },
  /** The cream kicker sits in the top corner, turned on its left edge. */
  kicker: { left: 20, top: 92 },
  /**
   * The number lands as the design's `slStamp`: hidden until `delay`, then over
   * `duration` from 3× at −26° through .92× at −8° (70 %, fully shown) to rest,
   * each step on `easing`. The kicker keeps the rest's `turn`.
   */
  land: {
    delay: 200,
    duration: 600,
    easing: [0.3, 1.4, 0.5, 1],
    from: { scale: 3, turn: -26 },
    press: { at: 0.7, scale: 0.92 },
  },
  turn: -8,
  numberTop: 96,
  titleTop: 30,
  lineTop: 12,
  mascotBottom: 22,
  mascotWidth: 120,
} as const;

/** The Profile's Level ladder, from board 10.8: a card per Level name in two columns, and the bar to the next name. */
export const levelLadder = {
  gap: 10,
  /**
   * The six cards in one row, each `width` wide; the row scrolls when the screen is narrower.
   * Wide enough that the names, all at the size «Мовознавець» fits at, stay above their captions.
   */
  card: { width: 148, padding: 12, radius: 16, border: 1, gap: 8 },
  /** The Level wedge holding a range's first Level, its fill inset by `inset` of the side. */
  wedge: {
    width: 56,
    height: 44,
    inset: 0.07,
    shape: [
      [0, 0.18],
      [1, 0],
      [1, 1],
      [0, 0.82],
    ] as const satisfies Wedge,
  },
  /** The bar under the row to the next name, slanted by `skew` degrees. */
  bar: { height: 14, skew: -20, gap: 10 },
} as const;

/**
 * The Badge sheet, from the design (`XSaved` p3/p4): the mark at `markSide`
 * under the «ВІДЗНАКА» plate, the name, the condition and the date or
 * progress under it, and while not earned a bar slanted by `barSkew`
 * degrees, `barHeight` tall, over the button; the board's gap is 14.
 */
export const badgeSheet = {
  markSide: 150,
  markTop: 20,
  nameTop: 14,
  conditionTop: 14,
  statusTop: 6,
  barTop: 14,
  barHeight: 10,
  barSkew: -20,
  doneTop: 14,
} as const;

/**
 * The Due Quiz «Перевір себе» of the «Вчу» list (board 09, screen 73): the
 * red card's padding (more on the left), the gap between its text and its
 * button, the big count's place from the card's right edge and its drop, the room kept
 * clear of it, its size (smaller at three digits) and its opacity; the sheet's segments (one per Word, slanted), the gap between
 * them, an option's height, the sheet's fades, its options' pop and the height of a short screen.
 */
export const dueQuiz = {
  card: { padding: 18, paddingLeft: 20, gap: 14, textGap: 6 },
  /**
   * The count's room from the right edge, its drop to the card's middle, the room the text keeps
   * clear of one digit and of more, its size, its size at three digits and its opacity.
   */
  count: { right: 14, drop: 46, room: 150, wideRoom: 172, size: 112, longSize: 74, opacity: 0.85 },
  segment: { width: 26, height: 6, gap: 4, skew: '-20deg' },
  optionHeight: 54,
  /**
   * The sheet's next question cross-fades in where the answered one fades out, and «Далі» fades
   * in once a meaning is picked, each in place, so the sheet never jumps to a new height
   * (owner's screen recording, 10.12). Under Reduce Motion too: a fade is its one motion.
   */
  fade: { duration: 180, easing: [0.25, 0.1, 0.25, 1] },
  /**
   * The right meaning's pop once picked, as `quizOption.pop` reads it: slight, never a jump, since
   * Yesterday's pop from 0.6 in no time showed a tile shrunk to ~2/3 for a frame (owner's screen
   * recording, 10.12). Yesterday keeps its own.
   */
  pop: { duration: 320, from: 0.97, peak: 1.03, dipAt: 0.2, peakAt: 0.6 },
  /**
   * Below this window height (iPhone SE, 667) the sheet has no room for «Далі» in its content
   * over the cancel button: «Скасувати» turns into an X at the top right and «Далі» stands
   * where it was, clear of the content's fade (owner, 10.12).
   */
  shortBelow: 700,
} as const;

/**
 * The stats sheet's cards, in the look of XSaved's Streak screens (owner,
 * 17.11): the Streak on an ink card, each count on a sunken card two by two,
 * the knowledge and Mood lines on a sunken card.
 */
export const statsSheetLayout = {
  /** The room between the cards. */
  gap: 12,
  /** The ink card of the Streak. */
  streakCard: { radius: 24, padding: 20, gap: 16 },
  /** A count's card. */
  countCard: { radius: 20, padding: 16, gap: 8 },
  /** The card of the knowledge and Mood lines. */
  linesCard: { radius: 20, padding: 16, gap: 8 },
} as const;

/** The Mascot's width on the ink card of the sheet «Є нова версія!». */
export const updateSheetMascot = 88;

/** The type roles only this area's screens set text in (`typeRoles` joins them). */
export const profileTypeRoles = {
  /** The title plate of «Де показувати», and on a compact phone (boards QdA). */
  placesTitle: withTextSize('number', role('word', '900', 19, 21, 0, 'uppercase')),
  placesTitleCompact: withTextSize('number', role('word', '900', 17, 19, 0, 'uppercase')),
  /** «Твої слова поки ніде не зʼявляться.» under it (boards QdA). */
  placesNone: role('ui', '600', 15, 20.25),
  /** A place's name in its row, and on a compact phone (boards QdA). */
  placeName: role('word', '800', 16, 17.6),
  placeNameCompact: role('word', '800', 15, 16.5),
  /** What turning the place on does, and on a compact phone (boards QdA). */
  placeLine: role('ui', '500', 15, 20.25),
  placeLineCompact: role('ui', '500', 14, 18.9),
  /** The reader's word in a place's picture, and the clock of the locked phone (boards QdA). */
  placePictureWord: withTextSize('still', role('word', '800', 10, 12)),
  placePictureClock: withTextSize('still', role('ui', '700', 22, 22)),
  placePictureClockCompact: withTextSize('still', role('ui', '700', 18, 18)),
  /** The Due Quiz card's big count behind its text (board 09, screen 73). */
  dueQuizCount: withTextSize('still', role('word', '900', 140, 140)),
  /** The Due Quiz card's title, «Перевір себе» (board 09). */
  dueQuizTitle: role('word', '900', 19, 20.9),
  /** The Due Quiz card's line, «2 слова на сьогодні» (board 09). */
  dueQuizLine: role('ui', '600', 15, 15),
  /** The Due Quiz sheet's place, «1 з 2» (board 09). */
  dueQuizProgress: role('word', '700', 12, 12, 1.5, 'uppercase'),
  /** The Lemma on the Due Quiz sheet (board 09). */
  dueQuizLemma: withTextSize('number', role('word', '900', 26, 26, -0.5)),
  /** «Що це означає?» on the Due Quiz sheet (board 09). */
  dueQuizQuestion: role('ui', '500', 15, 19.5),
  /** The XP earned in all, in its pill beside the Games screen's title. */
  xpPill: withTextSize('number', role('word', '800', 15, 15)),
  /** The count beside a Collection's title. */
  collectionCount: role('word', '500', 19, 19),
  /** The text button that clears the history of the Saved screen, smaller than a title (board 09). */
  historyClear: role('ui', '600', 15, 18.2),
  /** A Collection's name on its card of the Collections screen. */
  collectionCardName: role('word', '800', 15, 18.2),
  /** «До колекції» over the covers, on the iPhone SE and wider (board 14B). */
  collectionSheetTitleCompact: withTextSize('number', role('word', '900', 20, 22)),
  collectionSheetTitle: withTextSize('number', role('word', '900', 24, 26.4)),
  /** «Нова колекція» beside the back tile of the naming step (board 14B). */
  collectionStepTitleCompact: withTextSize('number', role('word', '900', 18, 19.8)),
  collectionStepTitle: withTextSize('number', role('word', '900', 21, 23.1)),
  /** A Collection's name and count on its cover, and the label of the tile that makes one (board 14B). */
  collectionCoverNameCompact: role('word', '800', 14, 15.7),
  collectionCoverName: role('word', '800', 16, 17.9),
  collectionCoverCount: role('ui', '600', 13, 13),
  collectionCoverAdd: role('ui', '700', 15, 18),
  /** The name on the cover of the Collection being named, a picture that keeps its size (board 14B). */
  collectionPreviewNameCompact: withTextSize('still', role('word', '800', 13, 14.6)),
  collectionPreviewName: withTextSize('still', role('word', '800', 17, 19)),
  /** «Колекцій ще немає» (board 14B). */
  collectionSheetEmpty: role('ui', '600', 16, 19.2),
  /** The label over the name field, the name typed and why it is refused (board 14B). */
  collectionFieldLabel: role('ui', '700', 14, 16.8),
  collectionFieldText: role('ui', '600', 18, 22),
  collectionRefusal: role('ui', '700', 15, 18),
  collectionRefusalMark: withTextSize('fixed', role('word', '900', 14, 14)),
  /** A Collection's name over its rows, and its count of Words under it (board 09). */
  collectionTitle: withTextSize('number', role('word', '900', 26, 26, -1)),
  collectionWordCount: role('ui', '500', 15, 18.2),
  /** The line under the plate of a Collection's delete sheet (board 09). */
  collectionSheetMessage: role('ui', '500', 15, 21.6),
  /** The muted line of a Collection's share sheet (board 09). */
  collectionSheetNote: role('ui', '500', 15, 22),
  /** The «soon» tag of a Settings row that a later version brings. */
  soonTag: withTextSize('number', role('ui', '700', 12, 14.2, 1.5, 'uppercase')),
  /** A Badge's symbol on its mark, at a 156-wide mark; the mark scales it to a third of its side. */
  badgeSymbol: role('word', '900', 52, 62),
  /** The «НОВА» tag on an earned Badge the reader has not opened. */
  badgeNewTag: withTextSize('fixed', role('word', '900', 11, 11, 1, 'uppercase')),
  /** The «НОВА» tag on a large mark (`Usheet`). */
  badgeNewTagLarge: withTextSize('fixed', role('word', '900', 14, 14, 0, 'uppercase')),
  /** The big Streak at the top of the stats sheet. */
  statsStreak: role('word', '900', 64, 64),
  /** The words beside the big Streak of the stats sheet. */
  statsStreakLabel: withTextSize('number', role('word', '900', 19, 20.9)),
  /** A count's number on the stats sheet's grid. */
  statsCount: role('word', '900', 26, 26),
  /** The «ЗНАЮ» over the stats sheet's Known counts. */
  statsKicker: role('word', '800', 15, 15, 1.5),
  /** A Known count of the stats sheet, over the name of its kind of Entry. */
  statsKnownCount: role('word', '900', 26, 26),
  /** The words under a count of the stats sheet, on its card. */
  statsCountLabel: role('ui', '500', 15, 18.5),
  /** The words under a count of the stats sheet, and the Best Streak. */
  statsNote: role('ui', '400', 15, 19.3),
  /** A line of the stats sheet's Known and due counts. */
  statsLine: role('ui', '700', 19, 26.8),
  /** A Badge's name under its title on the stamp of a newly earned Badge. */
  stampName: role('ui', '500', 15, 19.7),
  /** The ink ribbon of a Badge's stamp, «ТЕПЕР ТВОЯ». */
  stampRibbon: role('word', '900', 12, 12, 1, 'uppercase'),
  /** The name of a Badge on its toast, as written. */
  badgeToastName: role('word', '900', 15, 16.2),
  /** The line of a Badge's toast. */
  badgeToastLine: role('ui', '500', 15, 19.6),
  /** The Badges screen's title (`Uall`). */
  badgesTitle: withTextSize('number', role('word', '900', 26, 28.6, -0.52, 'uppercase')),
  /** How many Badges are earned, beside the Badges screen's title. */
  badgesEarned: withTextSize('number', role('word', '900', 20, 24)),
  /** The words after that count, and a family's count on the Badges screen. */
  badgesTotal: withTextSize('number', role('ui', '500', 16, 20)),
  /** A Badge family's name over its Badges on the Badges screen. */
  badgeScreenFamily: withTextSize('number', role('word', '900', 19, 21.9)),
  /** A Badge's name under its mark on the Badges screen. */
  badgeCardName: withTextSize('number', role('ui', '600', 15, 18.3)),
  /** A Badge's status under its name: its date, «12 з 30» or «Закрита». */
  badgeCardStatus: withTextSize('number', role('ui', '500', 14, 15.4)),
  /** A Badge family's name on its card of the families overview. */
  badgeFamilyName: withTextSize('number', role('word', '900', 19, 21.1)),
  /** A Badge family's description on its card of the families overview. */
  badgeFamilyText: role('ui', '500', 15, 21.4),
  /** The «ФОРМА» label before a Badge family's shape in the families overview. */
  badgeFamilyLabel: withTextSize('number', role('word', '700', 12, 12, 1.5)),
  /** A Badge's name under its mark in the Badge sheet (`XSaved` p3/p4). */
  badgeSheetName: withTextSize('number', role('word', '900', 26, 28.6)),
  /** The name and the count over a Badge family's row of marks on the Profile (`SlovoApp` profile). */
  badgeFamily: withTextSize('number', role('ui', '600', 12, 12)),
  /** A line of the Profile with no card of its own, such as all XP while the Levels are off. */
  profileText: role('ui', '400', 15, 22),
  /** The turned cream word in the corner of the new Level screen, «РІВЕНЬ» (board 10). */
  newLevelKicker: withTextSize('number', role('word', '900', 44, 40, -1.5)),
  /** The stamped number of the new Level screen (board 10). */
  newLevelNumber: withTextSize('fixed', role('word', '900', 220, 198, -10)),
  /** «Рівень N — назва» under the stamped number of the new Level screen. */
  newLevelTitle: withTextSize('number', role('word', '900', 26, 28.6)),
  /** The line under the title of the new Level screen. */
  newLevelLine: role('ui', '600', 15, 21),
  /** The first Level of a range in the wedge of a card in the Profile's Levels row. */
  ladderNumber: withTextSize('fixed', role('word', '900', 26, 26)),
  /** A Level name on a card in the Profile's Levels row. */
  ladderName: withTextSize('number', role('word', '900', 15, 17.1)),
  /** A range of Levels on a card in the Profile's Levels row, such as «Рівні 5–9». */
  ladderCaption: withTextSize('number', role('ui', '600', 12, 14)),
  /** The Level on the Profile card's slanted label, «РІВЕНЬ 7 · ЧИТАЧ». */
  profileLevelChip: withTextSize('fixed', role('word', '900', 15, 15, 0.6, 'uppercase')),
  /** The reader's name on the Profile's card, and the invitation to add one in its place. */
  profileName: withTextSize('fixed', role('word', '900', 57, 60, -1.1)),
  profileInvitation: withTextSize('fixed', role('word', '900', 26, 29, -0.5)),
  /** The XP left to the next Level on the Profile's card, and its amount. */
  profileLevelLeft: role('ui', '500', 17, 22),
  profileLevelLeftXp: role('ui', '700', 17, 22),
  /** The Profile's giant red Streak, set solid: by its digits and the phone's width. */
  profileStreak: withTextSize('fixed', role('word', '900', 76, 66, -3.8)),
  profileStreakMedium: withTextSize('fixed', role('word', '900', 56, 50, -2.8)),
  profileStreakSmall: withTextSize('fixed', role('word', '900', 40, 36, -2)),
  /** The words beside the Profile's giant Streak. */
  profileStreakLabel: withTextSize('fixed', role('word', '900', 18, 20.2)),
  /** The Best Streak's number in its tile, and the word under it, which keep the tile's box. */
  profileRecordNumber: withTextSize('fixed', role('word', '900', 21, 21)),
  profileRecordLabel: withTextSize('fixed', role('word', '800', 10.5, 11.6, 0.5, 'uppercase')),
  /** A tab of the Profile, and the open one. */
  profileTab: withTextSize('number', role('ui', '500', 17, 20)),
  profileTabOpen: withTextSize('number', role('ui', '700', 17, 20)),
  /** The next Badge's card: the label over it, its name and its progress. */
  nextBadgeLabel: withTextSize('number', role('word', '800', 12, 13.2, 1.2, 'uppercase')),
  nextBadgeName: withTextSize('number', role('word', '900', 20, 22.4)),
  /** A muted note on the Profile's cards: a Badge's progress, the freezes held, the goal's Words. */
  profileNote: role('ui', '500', 16, 19.2),
  /** A heading over the Profile's Badges, «Зібрано». */
  shelfHeading: withTextSize('number', role('word', '900', 21, 23.1)),
  /** A Badge's name under its mark on the Profile, and its date or progress. */
  shelfName: withTextSize('number', role('ui', '600', 15, 18.3)),
  shelfNote: withTextSize('number', role('ui', '500', 14, 15.4)),
  /** The name of the Profile's freeze row and of its goal's card, and the goal's Words seen. */
  profileCardTitle: role('ui', '700', 17, 20.4),
  goalSeen: role('word', '900', 18, 19.2),
  /** The paused Streak's ghost number in the corner of the Profile's Break card (p1). */
  breakGhost: withTextSize('fixed', role('word', '900', 170, 170)),
  /** «ПЕРЕРВА» on the Break card. */
  breakKicker: role('word', '800', 15, 15, 1.5),
  /** «Серія N на паузі» on the Break card. */
  breakPaused: withTextSize('number', role('word', '900', 26, 27)),
  /** The Break's last day on the Break card. */
  breakUntil: role('ui', '500', 15, 21),
  /** The next Break's date under the Break card's strip. */
  breakNext: role('ui', '500', 15, 20.8),
  /** «Заморозка серії» over the Streak freeze card (p2). */
  freezeTitle: role('word', '900', 19, 20.9),
  /** The cream chip of the freezes held on the Streak freeze card. */
  freezeChip: withTextSize('number', role('word', '800', 12, 12)),
  /** What a freeze does, on the Streak freeze card. */
  freezeText: role('ui', '400', 15, 22),
  /** The number of a day in the Streak freeze card's strip. */
  freezeDay: withTextSize('number', role('ui', '700', 15, 18.5)),
  /** The big number of a tile under the Streak freeze card. */
  freezeNumber: withTextSize('tile', role('word', '900', 26, 26)),
  /** The caption under a tile's big number, declined by it. */
  freezeCaption: role('ui', '500', 15, 18.5),
  /** A weekday's letters over a column of the Active Days calendar. */
  calendarWeekday: withTextSize('number', role('ui', '500', 14, 14)),
  /** A day's number on its tile of the Active Days calendar. */
  calendarDay: withTextSize('number', role('word', '800', 14, 17)),
  /** What a day's look means, under the calendar. */
  calendarLegend: withTextSize('number', role('ui', '500', 14, 17)),
} as const satisfies Record<string, TypeRoleSpec>;

/**
 * Favorites' tools (`favoritesSelect`): the small chevron after the order
 * above the list, as the mock-up of 25.12 draws it, and the bar of the
 * ticked rows' actions under the list.
 */
export const favoritesTools = {
  chevron: { width: 11, height: 7, stroke: 2 },
  barGap: 10,
} as const;

/**
 * An Own Word's form and screen (`ownWords`): the gap between the form's
 * chips, the notice of a Word the Edition has, which is as tall as a tap
 * area, and on the word's screen the room over its card, over the Review day
 * at the card's foot and over the mark switch, past the card's shadow.
 */
export const ownWordDrawing = {
  chipGap: 8,
  notice: { radius: 14, paddingVertical: 11, paddingHorizontal: 14, gap: 12 },
  cardTop: 14,
  footTop: 14,
  marksTop: 18,
  addBottom: 14,
} as const;

/**
 * The sheet «Де показувати» (boards QdA of 28.12.2026), on a phone and on a
 * compact one: the title plate on its accent edge, the Mascot beside it, the
 * rows and the button. `sideOut` brings the sheet's sides nearer the edges,
 * `foot` is the room under the button past the sheet's own, and `rowsBottom`
 * the room under the last row, which scrolls with the rows.
 */
export const ownWordPlaces = {
  plate: { paddingVertical: 11, paddingHorizontal: 15, edge: 5, turn: -4 },
  row: { line: 2, gap: 14, headGap: 6 },
  /** How strong the ink of the line over a row and of a picture's text bars is. */
  lineAlpha: { light: 0.16, dark: 0.2 },
  barAlpha: { light: 0.2, dark: 0.24 },
  button: { radius: 16 },
  regular: {
    top: 4,
    sideOut: 0,
    gap: 16,
    mascot: 68,
    rowPadding: 14,
    textGap: 8,
    button: 56,
    foot: 6,
    rowsBottom: 0,
  },
  compact: {
    top: 4,
    sideOut: 4,
    gap: 12,
    mascot: 60,
    rowPadding: 10,
    textGap: 5,
    button: 50,
    foot: 4,
    rowsBottom: 24,
  },
} as const;

/** The switch of a row of «Де показувати»: a slanted track in a ring, with a tick or a cross on its knob. */
export const placeSwitch = {
  width: 58,
  height: 34,
  radius: 12,
  ring: 2.5,
  slant: -8,
  inset: 5,
  knob: 24,
  knobRadius: 8,
  mark: 16,
  markStroke: 4,
} as const;

/**
 * The pictures of «Де показувати», in points from each picture's top left:
 * the word's own tile (`own`) with its accent edge or, while the place is off,
 * its dashed border; the Feed's cards, cut by the picture's edge, with their
 * text bars; the icons under a widget; the tiles around a word of «Пари»; and
 * the clock and the home bar of a locked phone.
 */
export const placePicture = {
  radius: 14,
  /** How strong the ink of the picture's ground is over the dark Theme's sheet. */
  darkGroundAlpha: 0.16,
  own: { edge: 3, dash: 2, paddingLeft: 7, paddingRight: 3 },
  block: { left: 8, right: 8, radius: 6 },
  bar: { left: 15, height: 5, thinHeight: 4, radius: 3 },
  regular: {
    width: 112,
    height: 108,
    feed: {
      own: { left: 5, right: 8, top: 35, height: 39, borderRadius: 7 },
      blockHeight: 26,
      blockTops: [-11, 88],
      barWidth: 45,
      thinBarWidth: 31,
    },
    games: {
      own: { left: 6, right: 8, top: 39, height: 30, borderRadius: 7 },
      tile: { width: 46, height: 24 },
      tileLefts: [8, 58],
      tileTops: [8, 77],
    },
    widget: {
      own: { left: 7, right: 9, top: 8, height: 57, borderRadius: 12 },
      icon: { top: 71, width: 29, height: 29, borderRadius: 8 },
      iconLefts: [8, 41, 74],
    },
    notifications: {
      own: { left: 6, right: 8, top: 48, height: 30, borderRadius: 9 },
      clockTop: 11,
      homeBar: { left: 34, top: 98, width: 45 },
    },
  },
  compact: {
    width: 100,
    height: 92,
    feed: {
      own: { left: 5, right: 8, top: 29, height: 33, borderRadius: 7 },
      blockHeight: 22,
      blockTops: [-10, 75],
      barWidth: 40,
      thinBarWidth: 28,
    },
    games: {
      own: { left: 6, right: 8, top: 33, height: 26, borderRadius: 7 },
      tile: { width: 40, height: 19 },
      tileLefts: [8, 52],
      tileTops: [8, 65],
    },
    widget: {
      own: { left: 7, right: 9, top: 8, height: 45, borderRadius: 12 },
      icon: { top: 59, width: 25, height: 25, borderRadius: 7 },
      iconLefts: [8, 37, 66],
    },
    notifications: {
      own: { left: 6, right: 8, top: 40, height: 26, borderRadius: 9 },
      clockTop: 9,
      homeBar: { left: 30, top: 82, width: 40 },
    },
  },
} as const;
