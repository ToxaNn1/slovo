import { role, withTextSize, type TypeRoleSpec } from './type-role';

/** The tokens of the Feed: its header and Feed Notices. */

/**
 * The gestures hint's demo (board XSwipeV): how long one round takes, how far
 * the card and the finger travel to a side and how far the card tilts there,
 * how far the Feed lifts for the next card, how low the finger presses for
 * the lift and how high it rises, where the finger rests (its ring's top, a
 * share of the screen's height), the finger's size and the ring around it,
 * and the size, corner and border of a key.
 */
export const gesturesHint = {
  period: 8400,
  fingerTravel: 118,
  cardTilt: 8,
  lift: 150,
  fingerDrop: 40,
  fingerRise: 110,
  fingerTop: '43.7%',
  fingerSize: 52,
  fingerRing: 8,
  keySize: 40,
  keyRadius: 11,
  keyBorder: 2,
} as const;

/**
 * The scrim between a Feed Background and what is drawn over it (ADR 0250), in
 * the dark background of the Colour Set: `still` covers the whole photo, and
 * wherever a text may stand the cover grows to at least `underText`, and
 * further until the photo's bright parts are no lighter than the WCAG
 * luminance `ground` (`photoScrim`). `fade` is how tall the edge between the
 * two is.
 */
export const feedBackgroundScrim = { still: 0.13, underText: 0.6, ground: 0.1, fade: 56 } as const;

/**
 * The Feed over a Feed Background, drawn calmer (mock «А», owner 31.12): the
 * side of the logo's mark; the thin mark under the chosen tab and how far under
 * its name; the least room between two Word Chips, which holds their dot; how
 * far the glow of a chip reaches past its text; and the side of the speaker.
 */
export const calmLook = {
  logo: 28,
  tabMark: { height: 3, gap: 6 },
  dot: 14,
  glow: { horizontal: 6, vertical: 4 },
  speaker: 22,
} as const;

/**
 * The Feed's header, from the design (board XFeed): the side of the mark
 * (the red wedge with the cream S), the gap between
 * today and the Streak pill, and how tall the fade at its lower edge is,
 * where a scrolled card passes under it.
 */
export const feedHeader = {
  mark: 38,
  endGap: 10,
  fade: 16,
} as const;

/** The note in a Feed's header that silences the Feed Music: as high as the Stats pill beside it. */
export const feedMusicButton = { side: 34, icon: 18, hitSlop: 5 } as const;

/**
 * The Stats pill in the Feed's and the Dashboard's header, one pill cut on a
 * slant (owner, 28.12): its height and corner radius, the padding of the
 * Streak's part and of the goal's, each wider at the cut, and of the flame
 * alone, the gap after a mark, the marks' boxes, the cut (how far it leans
 * from the pill's top to its foot, the same as an angle, and the gap it
 * leaves) and the slanted bar under the goal's numbers that fills with it: its
 * height, how far over the pill's foot it lies, how much of the text's colour
 * its unfilled part takes, and the least it shows once a Word counts.
 */
export const statsPill = {
  height: 34,
  radius: 10,
  streak: { left: 9, right: 11, cut: 15 },
  goal: { right: 10, cut: 14 },
  gap: 5,
  mark: { width: 14, height: 16 },
  check: { width: 13, height: 11 },
  cut: { lean: 9, skew: '-14.8deg', gap: 4 },
  progress: { height: 3, bottom: 4, rest: 0.28, least: 4 },
} as const;

/**
 * The Community Word's card (owner, 28.12): its padding and the least gap
 * between its parts; the rays behind them, `count` from `centre` in a box
 * cut to the card, in the deep red at `opacity`; the ink plate of its name;
 * the cream plate of the Entry, turned a little, which grows into place from
 * `from` of its size; the ink note under it, over the plate's foot; the
 * Mascot, as wide as the room left under them lets it be, and none under
 * `least`; and how many readers must have saved the Entry for their number to
 * be told.
 */
export const communityWordCard = {
  padding: { top: 20, horizontal: 16, bottom: 16 },
  gap: 14,
  rays: {
    count: 14,
    box: { width: 369, height: 644 },
    centre: { x: 184.5, y: 270 },
    reach: 1200,
    opacity: 0.42,
  },
  title: { maxWidth: 264, padding: { vertical: 12, horizontal: 22 } },
  plate: { padding: { top: 26, horizontal: 20, bottom: 28 }, gap: 12, turn: '-2deg', from: 0.86 },
  note: { padding: { vertical: 10, horizontal: 16 }, gap: 8, star: 14, over: 10, turn: '1.5deg' },
  mascot: { width: 190, least: 84 },
  countFrom: 10,
} as const;

/**
 * The card of a Feed Notice, from the design: its corner radius, padding
 * and the gap between its parts; the notification mark's box, corner radius
 * and wedge; and the Weekly Recap's grid of numbers, three to a row, each number and
 * label kept clear of its tile's edges and the goal days as seven dots
 * `weekDot` across (owner, 07.12).
 */
export const noticeCard = {
  radius: 24,
  padding: 20,
  gap: 14,
  mark: { box: 40, radius: 11, wedge: { width: 12, height: 18 } },
  recap: {
    columns: 3,
    gap: 8,
    padding: { vertical: 10, horizontal: 12 },
    lineGap: 3,
    weekDot: 8,
  },
} as const;

/**
 * «Твій тиждень» on its Feed page (board f5): the gap between the card's
 * parts and between the title, «Готово» and Share; the gap between the title
 * and its dates under it; how far the title may shrink to stay on one line;
 * the gap to the Yesterday under it; «Готово»'s height and side padding.
 * The card is kept low, «Готово» beside the title, so the Yesterday under it
 * shows all its options (owner, 30.11). It enters as the board's `slCasc`
 * (`enter`, after `enter.delay`), its tiles pop in one after another
 * (`slPop`: from `pop.from` of their size to `pop.peak` at `pop.peakAt` of
 * `pop.duration`, the first `pop.delay` in, each next `pop.stagger` after).
 * «Готово» folds it (`wkOut`): in the first `fold.share` of `fold.duration`
 * it fades, rises by `fold.rise`, turns by `fold.turn` degrees and shrinks to
 * `fold.scale`, then its room closes, which carries the Yesterday under it
 * up into its place.
 */
export const weeklyRecapPage = {
  gap: 8,
  titleGap: 10,
  datesGap: 0,
  titleMinScale: 0.8,
  pageGap: 10,
  doneHeight: 36,
  donePadding: 12,
  enter: { delay: 100, duration: 400 },
  pop: { delay: 200, stagger: 60, duration: 350, from: 0.6, peak: 1.12, peakAt: 0.6 },
  fold: {
    duration: 500,
    easing: [0.4, 0, 0.2, 1],
    share: 0.4,
    rise: -30,
    turn: -2,
    scale: 0.96,
  },
} as const;

/** How long a filled Feed Notice's card stays overrun by its parts before it counts, in ms. */
export const noticeOverrunSettles = 200;

/**
 * Yesterday's quiz «Памʼятаєш учорашнє слово?» (board f5): the gap between
 * its parts and between its options (each a `quizOption`), the room the
 * verdict under them keeps, how long after a wrong pick the right one
 * lights, and its entrance as the board's `slCasc`, `enter`.
 */
export const yesterdayCard = {
  gap: 14,
  /** The clear gap between one option's edge and the next option. */
  optionGap: 10,
  verdictHeight: 15,
  /** The right meaning lights this long after a wrong pick. */
  lightDelay: 400,
  enter: { delay: 250, duration: 400 },
} as const;

/**
 * «Твій тиждень» and the Yesterday on a window under `below` points tall
 * (iPhone SE, 667): the cards' `padding`; the recap's title keeps `titleGap`
 * from «Готово» and may shrink to `titleMinScale`, its parts `gap` apart; the
 * Yesterday's parts `gap` apart and its options `optionGap` (app pass 06.12:
 * the title touched «ГОТОВО» and the second option was cut).
 */
export const feedShort = {
  below: 700,
  padding: 16,
  recap: { titleGap: 16, titleMinScale: 0.7, gap: 6 },
  yesterday: { gap: 8, optionGap: 6 },
} as const;

/**
 * The end-of-Cycle card, from the design: the ∞ behind it (its size and how
 * far it reaches past the left edge and below the top), the gap between its
 * parts and the chevrons' box.
 */
export const endOfCycleCard = {
  infinity: { size: 330, left: -40, top: 30 },
  gap: 18,
  chevrons: { width: 22, height: 30 },
} as const;

type Shape = readonly (readonly [number, number])[];

/**
 * The Dashboard of the «SLOVO 02 Feed» board: the header's
 * padding and the logo's ink plate, the side padding of the blocks and the
 * hero's margin, the room above each block and under its title, and the
 * Word of the Day hero (its height, top corners, where its slanted bottom
 * starts on the right, the giant «?» and letter, its texts' places, the
 * button's place and size, the rarity bars and the Mascot).
 */
export const dashboard = {
  header: { top: 8, side: 20, bottom: 14 },
  side: 20,
  heroMargin: 12,
  blockTop: {
    mood: 22,
    previousWords: 26,
    categories: 26,
    curatedCollections: 26,
    correctionTypes: 18,
  },
  titleGap: 12,
  /** How far above a rail's title button its tap area reaches, so it is a full touch target. */
  titleSlop: 14,
  previousTitleGap: 6,
  /** The room under a rail's tiles. */
  railBottom: 8,
  bottom: 32,
  hero: {
    height: 470,
    radius: 30,
    cutAt: 0.9,
    question: { right: -70, top: -90 },
    kicker: { left: 22, top: 24 },
    shout: { left: 20, top: 58 },
    subtitle: { left: 22, top: 170, width: 190 },
    lemma: { left: 18, top: 52, right: 18 },
    /**
     * The open hero's cream card under the Lemma, its top left corner cut
     * `cut` points down: its place, padding and the gap between its lines.
     */
    card: {
      left: 14,
      right: 14,
      top: 116,
      paddingTop: 30,
      paddingHorizontal: 18,
      paddingBottom: 20,
      cut: 14,
      gap: 12,
      rowGap: 10,
      bars: { gap: 3, width: 12, height: 10, skew: '-20deg' },
      /**
       * The lines the Definition may take, drawn smaller to fit them: the most
       * that keep the card above «Ще про слово →» with the card's other lines
       * at their largest text size.
       */
      definitionLines: 4,
      /** How small the Definition may draw to fit its lines, before it ends in an ellipsis. */
      definitionMinScale: 0.75,
    },
    button: {
      right: 20,
      /** The open hero's «Ще про слово →». */
      bottom: 76,
      /** The closed hero's «Розкрий слово», higher. */
      revealBottom: 132,
      /** The hero's own ink button, 58 as the walkthrough board draws it, not the shared Button's height. */
      height: 58,
      paddingHorizontal: 24,
      toCardPaddingHorizontal: 22,
      radius: 16,
      /**
       * The open hero's «Ще про слово →» stays right of this line, the Mascot's
       * right edge, and draws its label smaller to fit, so at the largest text
       * sizes it never runs onto the Mascot (app pass 06.12).
       */
      toCardLeft: 140,
    },
    mascot: { left: 4, top: 334, width: 136 },
    /**
     * How the hero opens: the Mascot shouts for `shouts` ms; each
     * letter of the Lemma flies in `stagger` ms after the one before, from
     * `entryReveal.from` moved `shift` points left per letter; the card and
     * then the button rise in.
     */
    reveal: {
      shouts: 1200,
      letters: { delay: 120, stagger: 60, duration: 550, shift: 44 },
      card: { delay: 600, duration: 450 },
      button: { delay: 900, duration: 400 },
    },
    /**
     * The sparks the Mascot throws from its megaphone, as the
     * board's `slLeaf`: each leaves `from` points right of and below the
     * Mascot's figure and flies `travel` away, turning `turn` degrees; it
     * shows over the first `showsBy` of its flight and fades out to its end.
     * The sparks alternate the key ink and the cream; spark `i` flies for
     * `duration + i × durationStep` ms, `i × delayStep` ms after the first,
     * and again, endlessly.
     */
    sparks: {
      count: 5,
      from: { x: 136, y: 32 },
      width: 13,
      height: 9,
      travel: { x: 90, xStep: 40, y: 40, yStep: 14 },
      turn: 320,
      showsBy: 0.15,
      duration: 3000,
      durationStep: 400,
      delayStep: 700,
    },
    /** The empty rarity bar: the key ink at a fifth. */
    emptyBar: 0.2,
    questionOpacity: 0.9,
  },
} as const;

/**
 * The Mood tiles of the Dashboard: two to a row, their height, corner
 * radius and gap, and the red mark before each name, one shape per tile.
 */
export const moodTile = {
  columns: 2,
  height: 52,
  radius: 14,
  gap: 10,
  markGap: 8,
  /** The least room between the mark or the name and the tile's sides, so a name grown with the text size never touches them (app pass 06.12). */
  paddingHorizontal: 12,
  mark: { width: 10, height: 14 },
  marks: [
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
  ],
} as const satisfies { marks: readonly Shape[] } & Record<string, unknown>;

/**
 * A row of «Минулі Слова дня»: its padding, the line under it, the date
 * column's width, the gaps, the chevron, and how the rows rise in one after
 * another.
 */
export const previousWordRow = {
  cascade: { delay: 150, stagger: 60, duration: 450 },
  padding: 14,
  border: 1,
  gap: 14,
  textGap: 4,
  dateWidth: 38,
  chevron: {
    width: 10,
    height: 16,
    points: [
      [0, 0],
      [0.4, 0],
      [1, 0.5],
      [0.4, 1],
      [0, 1],
      [0.6, 0.5],
    ],
  },
} as const satisfies { chevron: { points: Shape } & Record<string, unknown> } & Record<
  string,
  unknown
>;

/**
 * A tile of the Categories rail (Curated Collections): its box, corner
 * radius and padding, the gap between tiles, the two shapes of its
 * pictogram (a big one at the top right, a small one under it), the gap
 * over its count and its count's opacity. A shape is a polygon or a
 * `circle`; the tiles take the shapes in turn.
 */
export const categoryTile = {
  width: 124,
  height: 156,
  radius: 18,
  padding: 12,
  gap: 10,
  countGap: 6,
  countOpacity: 0.85,
  big: { side: 78, right: -6, top: -4 },
  small: { side: 30, right: 46, top: 46 },
  shapes: [
    [
      [
        [0, 0.6],
        [0.3, 0.2],
        [0.6, 0.45],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
      'circle',
    ],
    [
      [
        [0.5, 1],
        [0, 0.35],
        [0.2, 0],
        [0.5, 0.2],
        [0.8, 0],
        [1, 0.35],
      ],
      [
        [0, 0],
        [1, 0],
        [0.5, 1],
      ],
    ],
    [
      [
        [0.5, 0],
        [1, 0.4],
        [1, 1],
        [0, 1],
        [0, 0.4],
      ],
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    ],
    [
      [
        [0, 0],
        [1, 0],
        [1, 1],
      ],
      [
        [0, 0],
        [1, 0],
        [1, 1],
      ],
    ],
    [
      [
        [0.4, 0],
        [0.6, 0],
        [0.6, 0.6],
        [1, 0.6],
        [1, 0.8],
        [0, 0.8],
        [0, 0.6],
        [0.4, 0.6],
      ],
      [
        [0.5, 0],
        [1, 0.5],
        [0.5, 1],
        [0, 0.5],
      ],
    ],
    [
      [
        [0, 0.4],
        [1, 0.4],
        [0.85, 1],
        [0.15, 1],
      ],
      [
        [0.3, 0],
        [0.7, 0],
        [0.6, 1],
        [0.4, 1],
      ],
    ],
    [
      [
        [0.5, 0],
        [1, 1],
        [0, 1],
      ],
      [
        [0.5, 0],
        [1, 1],
        [0, 1],
      ],
    ],
    [
      [
        [0, 0.3],
        [0.3, 0.3],
        [0.6, 0],
        [0.6, 1],
        [0.3, 0.7],
        [0, 0.7],
      ],
      [
        [0, 0],
        [1, 0.4],
        [1, 0.6],
        [0, 1],
      ],
    ],
    [
      [
        [0, 0.7],
        [1, 0],
        [0.7, 1],
      ],
      [
        [0, 0],
        [1, 0.3],
        [1, 1],
        [0, 0.7],
      ],
    ],
    [
      [
        [0.5, 1],
        [0, 0.4],
        [0.25, 0],
        [0.5, 0.25],
        [0.75, 0],
        [1, 0.4],
      ],
      'circle',
    ],
    [
      [
        [0.3, 0],
        [0.7, 0],
        [0.7, 0.7],
        [0.4, 1],
        [0.1, 0.85],
        [0.3, 0.6],
      ],
      [
        [0, 0],
        [1, 0],
        [1, 0.3],
        [0, 0.3],
      ],
    ],
    [
      [
        [0, 0],
        [1, 0],
        [1, 0.35],
        [0.4, 0.35],
        [0.4, 1],
        [0, 1],
      ],
      [
        [0.5, 0],
        [1, 1],
        [0, 1],
      ],
    ],
    [
      [
        [0.2, 0],
        [0.8, 0],
        [1, 1],
        [0, 1],
      ],
      [
        [0, 0],
        [1, 0],
        [1, 1],
      ],
    ],
    [
      [
        [0.5, 0],
        [0.62, 0.38],
        [1, 0.5],
        [0.62, 0.62],
        [0.5, 1],
        [0.38, 0.62],
        [0, 0.5],
        [0.38, 0.38],
      ],
      'circle',
    ],
    [
      [
        [0, 0.2],
        [1, 0],
        [1, 0.8],
        [0.4, 0.8],
        [0.2, 1],
        [0.2, 0.8],
        [0, 0.8],
      ],
      [
        [0, 0],
        [1, 0.5],
        [0, 1],
      ],
    ],
    [
      [
        [0.5, 0],
        [1, 0.25],
        [1, 0.75],
        [0.5, 1],
        [0, 0.75],
        [0, 0.25],
      ],
      [
        [0.4, 0],
        [0.6, 0],
        [0.6, 1],
        [0.4, 1],
      ],
    ],
  ],
} as const satisfies { shapes: readonly (readonly [Shape, Shape | 'circle'])[] } & Record<
  string,
  unknown
>;

/**
 * The grid of Categories (board 05.2 «XCats», k1): the screen's padding,
 * the gap between tiles, and a tile's height, corner radius and padding,
 * the two shapes of its pictogram (a big one at the top right, a small one
 * under it), its entrance (each tile rises in 0.3 s after the one before
 * by `stagger`), and the board's 16 shape pairs, which the tiles take by
 * position and wrap past (spec #1604). A shape is a polygon or a `circle`.
 */
export const categoryGrid = {
  padding: { top: 60, side: 14, bottom: 30 },
  titleGap: 18,
  /**
   * The room after the title's last letter: the title's tight tracking pulls
   * the box in, and iOS cut the right dot of a closing «ї» (owner 15.11).
   */
  titleTail: 4,
  gap: 8,
  height: 132,
  radius: 16,
  tilePadding: 10,
  big: { side: 58, right: -4, top: -2 },
  small: { side: 22, right: 38, top: 34 },
  cascade: { duration: 300, stagger: 25 },
  shapes: [
    [
      [
        [0.4, 0],
        [0.6, 0],
        [0.62, 0.3],
        [0.9, 0.4],
        [0.8, 1],
        [0.2, 1],
        [0.1, 0.4],
        [0.38, 0.3],
      ],
      'circle',
    ],
    [
      [
        [0.5, 1],
        [0, 0.35],
        [0.2, 0],
        [0.5, 0.2],
        [0.8, 0],
        [1, 0.35],
      ],
      [
        [0, 0],
        [1, 0],
        [0.5, 1],
      ],
    ],
    [
      [
        [0, 0.6],
        [0.3, 0.2],
        [0.6, 0.45],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
      'circle',
    ],
    [
      [
        [0.5, 0],
        [1, 0.4],
        [1, 1],
        [0, 1],
        [0, 0.4],
      ],
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    ],
    [
      [
        [0.4, 0],
        [0.6, 0],
        [0.6, 0.2],
        [1, 0.2],
        [1, 0.8],
        [0.6, 0.8],
        [0.6, 1],
        [0.4, 1],
        [0.4, 0.8],
        [0, 0.8],
        [0, 0.2],
        [0.4, 0.2],
      ],
      'circle',
    ],
    [
      [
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
      [
        [0, 0],
        [1, 0.5],
        [0, 1],
      ],
    ],
    [
      [
        [0, 0.3],
        [0.3, 0.3],
        [0.6, 0],
        [0.6, 1],
        [0.3, 0.7],
        [0, 0.7],
      ],
      [
        [0, 0],
        [1, 0.4],
        [1, 0.6],
        [0, 1],
      ],
    ],
    [
      [
        [0.2, 0],
        [0.8, 0],
        [1, 1],
        [0, 1],
      ],
      [
        [0, 0],
        [1, 0],
        [1, 1],
      ],
    ],
    [
      'circle',
      [
        [0, 0],
        [1, 0],
        [1, 1],
      ],
    ],
    [
      [
        [0, 0.2],
        [1, 0],
        [1, 0.8],
        [0.4, 0.8],
        [0.2, 1],
        [0.2, 0.8],
        [0, 0.8],
      ],
      [
        [0, 0],
        [1, 0.5],
        [0, 1],
      ],
    ],
    [
      [
        [0, 0.4],
        [1, 0.4],
        [0.85, 1],
        [0.15, 1],
      ],
      [
        [0.3, 0],
        [0.7, 0],
        [0.6, 1],
        [0.4, 1],
      ],
    ],
    [
      [
        [0, 0.7],
        [1, 0],
        [0.7, 1],
      ],
      [
        [0, 0],
        [1, 0.3],
        [1, 1],
        [0, 0.7],
      ],
    ],
    [
      [
        [0.5, 1],
        [0, 0.4],
        [0.25, 0],
        [0.5, 0.25],
        [0.75, 0],
        [1, 0.4],
      ],
      'circle',
    ],
    [
      [
        [0.3, 0],
        [0.7, 0],
        [0.7, 0.7],
        [0.4, 1],
        [0.1, 0.85],
        [0.3, 0.6],
      ],
      [
        [0, 0],
        [1, 0],
        [1, 0.3],
        [0, 0.3],
      ],
    ],
    [
      [
        [0.2, 0],
        [0.8, 0],
        [0.8, 1],
        [0.2, 1],
      ],
      [
        [0, 0.45],
        [1, 0.45],
        [1, 0.55],
        [0, 0.55],
      ],
    ],
    [
      [
        [0.5, 0],
        [1, 0.25],
        [1, 0.75],
        [0.5, 1],
        [0, 0.75],
        [0, 0.25],
      ],
      [
        [0.4, 0],
        [0.6, 0],
        [0.6, 1],
        [0.4, 1],
      ],
    ],
  ],
} as const satisfies {
  shapes: readonly (readonly [Shape | 'circle', Shape | 'circle'])[];
} & Record<string, unknown>;

/**
 * The grid of Categories of Corrections (board 05.2 «XCats», k2): the k1
 * grid's padding, gap, radius and tile padding, with taller tiles, a bigger
 * big shape, the small one at 60/60, a slower cascade (40 ms apart) and the
 * board's 7 shape pairs, which the tiles take by position and wrap past
 * (spec #1604).
 */
export const correctionGrid = {
  height: 150,
  big: { side: 84, right: -4, top: -2 },
  small: { side: 22, right: 60, top: 60 },
  stagger: 40,
  shapes: [
    [
      [
        [0, 0],
        [1, 0],
        [1, 0.7],
        [0.4, 0.7],
        [0.2, 1],
        [0.2, 0.7],
        [0, 0.7],
      ],
      'circle',
    ],
    [
      [
        [0.5, 0],
        [1, 0.45],
        [0.85, 0.45],
        [0.85, 1],
        [0.15, 1],
        [0.15, 0.45],
        [0, 0.45],
      ],
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    ],
    [
      [
        [0, 0.25],
        [1, 0.25],
        [1, 1],
        [0, 1],
      ],
      [
        [0.3, 0],
        [0.7, 0],
        [0.7, 0.3],
        [0.3, 0.3],
      ],
    ],
    [
      [
        [0.1, 0.3],
        [0.9, 0.3],
        [0.8, 1],
        [0.2, 1],
      ],
      [
        [0, 0],
        [1, 0.5],
        [0, 1],
      ],
    ],
    [
      [
        [0, 0.2],
        [1, 0.2],
        [1, 0.75],
        [0, 0.75],
      ],
      'circle',
    ],
    [
      [
        [0, 0.15],
        [0.5, 0],
        [1, 0.15],
        [1, 1],
        [0.5, 0.85],
        [0, 1],
      ],
      [
        [0, 0],
        [1, 0.3],
        [1, 0.7],
        [0, 1],
      ],
    ],
    [
      [
        [0, 0],
        [1, 0.5],
        [0, 1],
      ],
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    ],
  ],
} as const satisfies {
  shapes: readonly (readonly [Shape | 'circle', Shape | 'circle'])[];
} & Record<string, unknown>;

/**
 * A tile of the Corrections rail (Correction Types): its box, corner radius
 * and padding, the gap between tiles, and the red glyph at its top right,
 * one shape per tile in turn.
 */
export const correctionTile = {
  width: 124,
  height: 96,
  radius: 16,
  padding: 12,
  gap: 10,
  glyph: { side: 30, right: 10, top: 10 },
  glyphs: [
    [
      [0, 0],
      [1, 0],
      [1, 0.3],
      [0.3, 0.3],
      [0.3, 0.7],
      [1, 0.7],
      [1, 1],
      [0, 1],
    ],
    [
      [0.45, 0],
      [1, 0],
      [0.4, 1],
      [0, 1],
    ],
    [
      [0, 0],
      [0.45, 0],
      [0.45, 1],
      [0, 1],
      [0, 0],
      [0.55, 0],
      [1, 0],
      [1, 1],
      [0.55, 1],
    ],
    [
      [0, 0],
      [1, 0],
      [1, 0.2],
      [0, 0.2],
      [0, 0.4],
      [1, 0.4],
      [1, 0.6],
      [0, 0.6],
      [0, 0.8],
      [0.6, 0.8],
      [0.6, 1],
      [0, 1],
    ],
    [
      [0, 0],
      [0.4, 0.5],
      [0, 1],
      [0.6, 1],
      [1, 0.5],
      [0.6, 0],
    ],
    [
      [0, 1],
      [0, 0.6],
      [1, 0],
      [1, 0.4],
    ],
    [
      [0, 0.55],
      [0.15, 0.4],
      [0.4, 0.65],
      [0.85, 0],
      [1, 0.15],
      [0.4, 0.95],
    ],
  ],
} as const satisfies { glyphs: readonly Shape[] } & Record<string, unknown>;

/**
 * The screen a rail's tile opens, a Correction Type's or a Curated
 * Collection's (board `SlovoApp`, «fix» and «cat»): the red halftone hero,
 * its height under the board's status bar and its bottom cut, the back tile,
 * the add button, the icon tile with its glyph, the column of kicker, title
 * and description, the progress label and skewed bar, the Mascot, and the
 * cards under it with their chip, struck form, button and revealed block.
 */
export const railScreen = {
  /** The board's status bar: the hero's places are measured from the screen's top. */
  statusBar: 54,
  height: 392,
  /** The hero's bottom: the left corner at the bottom, the right one at 88%. */
  cut: [
    [0, 0],
    [1, 0],
    [1, 0.88],
    [0, 1],
  ],
  back: { left: 12, top: 54, side: 44, radius: 14, icon: 18 },
  add: {
    right: 12,
    top: 54,
    height: 44,
    paddingHorizontal: 16,
    radius: 14,
    gap: 8,
    icon: 14,
    edge: 3,
    edgeAlpha: 0.35,
    /** The tick's pop once the button turns on, the board's `slPop .35s`, in ms. */
    popDuration: 350,
  },
  /** The add button's plus and the tick it turns into, in a 26 × 22 box. */
  addIcons: {
    plus: [
      [11 / 26, 0],
      [15 / 26, 0],
      [15 / 26, 9 / 22],
      [1, 9 / 22],
      [1, 13 / 22],
      [15 / 26, 13 / 22],
      [15 / 26, 1],
      [11 / 26, 1],
      [11 / 26, 13 / 22],
      [0, 13 / 22],
      [0, 9 / 22],
      [11 / 26, 9 / 22],
    ],
    tick: [
      [0, 12 / 22],
      [4 / 26, 8 / 22],
      [10 / 26, 14 / 22],
      [22 / 26, 0],
      [1, 4 / 22],
      [10 / 26, 1],
    ],
  },
  column: { left: 22, top: 116, right: 22, gap: 12, kickerGap: 10, descriptionWidth: 220 },
  icon: { side: 34, radius: 10, glyph: 18 },
  progress: { left: 22, top: 292, width: 170, gap: 8, bar: 8, skew: '-20deg', empty: 0.2 },
  /**
   * The room under the progress bar to the hero's bottom: 392 − (292 + 11 + 8 + 8).
   * A title or description longer than the board's pushes the bar and the
   * hero's bottom down by as much, so they flow instead of overlapping.
   */
  bottom: 73,
  mascot: { right: 20, top: 238, width: 124 },
  list: { top: 4, side: 16, gap: 12, wordGap: 10, bottom: 40 },
  /** A card's box; `line` is the 1-point border round its face. */
  card: { radius: 18, padding: 16, gap: 12, wordGap: 8, edge: 4, labelGap: 6, line: 1 },
  /** The cards rise in one after another (the board's `slCasc`): each lasts `duration`, `stagger` after the one before. */
  cascade: { duration: 450, stagger: 70 },
  /** The cards after the first `cascadeCap` rise in together, so a long list does not keep the last ones waiting. */
  cascadeCap: 8,
  /** A Correction Type's cards start rising `cascadeDelay` ms after the screen opens (the board's `slCasc .45s ${.2+i*.07}s`). */
  cascadeDelay: 200,
  chip: { paddingHorizontal: 9, paddingVertical: 5, radius: 8 },
  /**
   * The struck form's red line: `at` is where its middle falls, as a share of
   * the line's height. It crosses the middle of the lowercase letters, as the
   * board's line-through does: on the app's 19/24.7 line that middle sits
   * 13.45 points below the line's top, a share of 0.545. Higher, the bar
   * covers the letters' tops and the word reads as cut off.
   */
  strike: { thickness: 3, at: 0.545 },
  /** The card's own ink button, 52 as its board draws it on the card, not the shared Button's height. */
  button: { height: 52, radius: 14, paddingHorizontal: 18 },
  /** The revealed block: red, its top falling 8 points to the left, a little wider than the card. */
  revealed: {
    padding: 14,
    paddingTop: 20,
    gap: 8,
    overhang: 4,
    slant: 8,
    /**
     * The block pops in as it shows (the board's `slPop .35s`): from `from`
     * of its size to `peak` at `peakAt` of `duration` ms, then to its size,
     * each leg on the board's `ease`.
     */
    pop: { duration: 350, from: 0.6, peak: 1.12, peakAt: 0.6 },
    /** The slanted top strip: its left end `slant` lower than its right. */
    topCut: [
      [0, 1],
      [1, 0],
      [1, 1],
    ],
  },
  known: { paddingHorizontal: 8, paddingVertical: 5, turn: '-3deg' },
  bars: { width: 9, height: 8, gap: 2, skew: '-20deg' },
} as const;

/**
 * The quiet variant (k3) of a Category's screen, for a quiet Category (spec
 * #1604): the hero on the sunken surface with no halftone, cut at the
 * bottom as the loud one, its padding, back tile, name and description
 * widths and the mourning Mascot's place; the plain rows under it, each
 * fading in `fade.duration`, `fade.stagger` after the one before.
 */
export const quietScreen = {
  height: 360,
  cut: railScreen.cut,
  padding: { top: 110, side: 22 },
  back: { left: 16, top: 58, side: 40, radius: 12, icon: 16 },
  gap: 10,
  titleWidth: 260,
  descriptionWidth: 250,
  mascot: { right: 14, bottom: 56, width: 130 },
  row: { paddingVertical: 14, gap: 4 },
  fade: { duration: 600, stagger: 120 },
} as const;

/**
 * A Category's tile with its picture, on the Dashboard's Categories rail and
 * in k1: each one's height, the line over the name and the room around it, as
 * on a small cover of «Мої Теми».
 */
export const categoryCover = {
  rail: { width: categoryTile.width, height: categoryTile.height, radius: categoryTile.radius },
  grid: { height: 136, radius: categoryGrid.radius },
  rule: 2,
  name: { x: 10, top: 9, bottom: 11 },
} as const;

/** The box of a tile on the Dashboard's Curated Collections rail. */
export const categoryRailBox = {
  width: categoryTile.width,
  height: categoryTile.height,
  radius: categoryTile.radius,
  padding: categoryTile.padding,
  big: categoryTile.big,
  small: categoryTile.small,
  name: 'categoryName',
} as const;

/**
 * The box of a Curated Collection's or a Subcategory's grid tile, in the style
 * of board 05.2; its width is the column's, and it has room for the count
 * line, so a three-line name and its count stay under the
 * pictogram on a narrow column (QA 10.12, iPhone SE).
 */
export const curatedGridBox = {
  height: categoryGrid.height,
  radius: categoryGrid.radius,
  padding: categoryGrid.tilePadding,
  big: categoryGrid.big,
  small: categoryGrid.small,
  name: 'gridTileName',
} as const;

/**
 * The box of a k2 grid tile (board 05.2): the k1 tile's corners and padding,
 * taller, with its own shapes' places; its width is the column's.
 */
export const correctionGridBox = {
  height: correctionGrid.height,
  radius: categoryGrid.radius,
  padding: categoryGrid.tilePadding,
  big: correctionGrid.big,
  small: correctionGrid.small,
  name: 'gridTileName',
} as const;

/**
 * The goal-reached card's entrance (board XFeed f4), each part's wait from the
 * card's mount and its length in milliseconds and its curve. The card rises
 * `rise` points with an `overshoot` past its place at `turn` of its motion as
 * it is uncovered from its foot up, its cut edge from `edge` of its height,
 * lower at its left than at its right, to `top`, past its top (`fgIn`); the band rises `rise` points into its place (`fgBand`); the title
 * settles from `scale` times its size and a `turn` of degrees (`fgTitle`); each
 * Word plate, one `stagger` after the one before, slides in from `behind` times
 * its width to its left with a `turn` of degrees (`fgWord`); the Mascot rises
 * `rise` points with a `turn` of degrees (`fgMascot`); the other parts rise in
 * as a cascade (`slCasc`, `motion.cascade`) each after its `cascade` wait.
 * The shards leave from `origin` (shares of the card), each one `stagger`
 * after the one before, grow from `scale`, show in the first `peak` of their
 * flight and fade by its end, flying to `x`, `y` points with a `turn` of
 * degrees (`fgShard`); each is a triangle of `width` by `height` points,
 * its corners `shape` as shares of its box. Under Reduce Motion nothing moves.
 */
const goalReachedEnter = {
  card: {
    delay: 0,
    duration: 700,
    easing: [0.2, 0.9, 0.25, 1],
    rise: 40,
    overshoot: 6,
    turn: 0.6,
    edge: { left: 1, right: 0.88 },
    top: -0.1,
  },
  band: { delay: 250, duration: 800, easing: [0.2, 0.9, 0.25, 1], rise: 160 },
  title: { delay: 400, duration: 600, easing: [0.3, 1.4, 0.5, 1], scale: 1.6, turn: -4 },
  words: {
    delay: 800,
    stagger: 160,
    duration: 500,
    easing: [0.3, 1.5, 0.5, 1],
    behind: 1.2,
    turn: -14,
  },
  mascot: { delay: 1200, duration: 700, easing: [0.3, 1.5, 0.5, 1], rise: 60, turn: -10 },
  cascade: { top: 300, message: 600, caption: 700, streak: 1350, button: 1500 },
  shards: {
    delay: 550,
    stagger: 30,
    duration: 900,
    easing: [0.15, 0.8, 0.3, 1],
    origin: { x: 0.5, y: 0.44 },
    scale: 0.4,
    peak: 0.2,
    shape: [
      [0, 0],
      [1, 0.3],
      [0.7, 1],
    ],
    flights: [
      { width: 22, height: 12, x: -150, y: -120, turn: -180 },
      { width: 14, height: 22, x: 140, y: -140, turn: 150 },
      { width: 22, height: 12, x: 170, y: 30, turn: 360 },
      { width: 14, height: 22, x: -170, y: 40, turn: -300 },
      { width: 22, height: 12, x: -60, y: -190, turn: 60 },
      { width: 14, height: 22, x: 90, y: -200, turn: -90 },
    ],
  },
} as const;

/**
 * The app's flame, the Streak's icon: its outline as an SVG path in a box of
 * `width` by `height`. The Goal Reached card draws it, and the widget's
 * Streak takes it as an image at prebuild.
 */
export const flameIcon = {
  width: 20,
  height: 26,
  path: 'M10 0c1 5 7 8 7 15a7 7 0 0 1-14 0c0-4 2-6 4-8 0 3 1 4 3 5-1-4 0-8 0-12z',
} as const;

/**
 * The goal-reached card, from the design: the width of the board's card,
 * which the card lays its content out at and scales to its page, so its
 * words break and its parts sit as the board draws them; its corner radius
 * and padding; the darker band across its foot (its height,
 * how far it reaches past the sides and below, its turn); the gaps between
 * its parts; the plate's skew; each Word plate's turn, left step and cut, the
 * Mascot's width, the flame's box, the button's height and radius, and the
 * card's entrance.
 */
export const goalReachedCard = {
  width: 382,
  radius: 28,
  padding: { top: 26, horizontal: 22, bottom: 22 },
  band: { height: 300, outside: 40, below: 60, turn: '-9deg' },
  titleGap: 22,
  textGap: 14,
  wordsGap: 22,
  wordGap: 8,
  buttonGap: 16,
  plate: { padding: { vertical: 7, horizontal: 10 }, skew: '-10deg' },
  word: {
    padding: { vertical: 10, horizontal: 16 },
    /** Each plate's turn, in degrees. */
    turns: [-3, 2, -1.5],
    steps: [0, 14, 4],
    /**
     * The plate's cut corners, its outline as shares of its width and height,
     * clockwise from the top left. The cut also hides the design's shadow.
     */
    cut: [
      [0, 0],
      [1, 0.06],
      [0.98, 1],
      [0.02, 0.94],
    ],
  },
  textWidth: 260,
  mascot: 150,
  flame: { width: 26, height: 32, gap: 8 },
  streakGap: 6,
  footGap: 12,
  /** The card's own button, drawn at the board's 60 and scaled with the card, not the shared Button. */
  button: {
    height: 60,
    radius: 16,
    shadow: 5,
    shadowColor: 'rgba(20, 12, 10, 0.45)',
    gap: 10,
    arrow: { width: 14, height: 18 },
  },
  enter: goalReachedEnter,
} as const;

/**
 * The Feed's loading state (board XSettings m5): the card's placeholder, its
 * top corners round and its bottom slanting up to the right, the red wedges
 * at its middle, and three skeleton bars under it, each the share of the
 * width it takes; the room from the status bar to the card, the side margin
 * and the gap between the pieces; and the `slSkel` pulse, the card first and
 * each bar a beat later.
 */
export const feedLoading = {
  top: 60,
  side: 12,
  gap: 14,
  card: { height: 430, radius: 30, slant: 0.1 },
  bars: [
    { height: 22, width: '60%' },
    { height: 16, width: '85%' },
    { height: 16, width: '70%' },
  ],
  barRadius: 6,
  pulse: { duration: 1400, low: 0.55, delays: [0, 200, 300, 400] },
} as const;

/**
 * The art of the error state «Нитка урвалася» (board XSettings m7): an ink
 * thread torn in two with a red wedge at each end of the break, drawn on a
 * 220 × 60 box with a 5 pt stroke; and the room between the art, the title
 * and the message, and the extra room over the button.
 */
export const tornThread = {
  width: 220,
  height: 60,
  stroke: 5,
  gap: 16,
  buttonGap: 8,
} as const;

/** The type roles only this area's screens set text in (`typeRoles` joins them). */
export const feedTypeRoles = {
  /** Today in the Feed's header. */
  headerDate: withTextSize('number', role('ui', '600', 13, 13)),
  /** The title of a Feed Notice's card. */
  noticeTitle: role('word', '900', 19, 20.7),
  /** A number of the Weekly Recap. */
  recapNumber: role('word', '900', 20, 20),
  /** The week's dates beside the Weekly Recap's title, «26.10–1.11». */
  recapDates: role('ui', '500', 15, 15),
  /** The Weekly Recap's «Готово». */
  recapDone: withTextSize('number', role('word', '900', 13, 13, 0, 'uppercase')),
  /** The title of Yesterday's quiz, «Памʼятаєш учорашнє слово?» (board f5). */
  yesterdayTitle: role('word', '900', 19, 22),
  /** The red Lemma of Yesterday's quiz (board f5). */
  yesterdayLemma: withTextSize('number', role('word', '800', 26, 26)),
  /** «Влучно!» or «Майже. Наступне вийде.» under the options of Yesterday's quiz (board f5). */
  yesterdayVerdict: role('word', '800', 15, 15),
  /** The name of the Community Word card on its ink plate. */
  communityTitle: withTextSize('number', role('word', '900', 17, 22, -0.3)),
  /** The Word on the Community Word card's plate. */
  communityWord: withTextSize('number', role('word', '900', 40, 44, -0.8)),
  /** The Definition under the Word of the Community Word card. */
  communityDefinition: role('ui', '500', 17, 23.5),
  /** How many readers saved the Community Word. */
  communityNote: role('ui', '700', 15, 18),
  /** The title of the end-of-Cycle card. */
  endOfCycleTitle: withTextSize('number', role('word', '900', 26, 29)),
  /** «Денна ціль» over the goal-reached card. */
  goalReachedLabel: role('word', '800', 12, 12, 2),
  /** The slanted plate of the goal-reached card, «3 / 3 слова». */
  goalReachedPlate: role('word', '800', 12, 12, 1),
  /** «Ціль дня виконано!». */
  goalReachedTitle: withTextSize('number', role('word', '900', 44, 42, -1.8, 'uppercase')),
  /** The line under the goal-reached card's title. */
  goalReachedText: role('ui', '600', 19, 25.7),
  /** «Сьогодні ви зібрали» and the label under the Streak on the goal-reached card. */
  goalReachedCaption: role('word', '800', 12, 14.2, 1.5),
  /** A Word Seen today on its plate of the goal-reached card. */
  goalReachedWord: role('word', '900', 19, 19, -0.4),
  /** The Streak's number on the goal-reached card. */
  goalReachedStreak: withTextSize('number', role('word', '900', 44, 44)),
  /** The goal-reached card's button. */
  goalReachedButton: role('word', '900', 15, 15),
  /** The giant ∞ behind the end-of-Cycle card. */
  endOfCycleInfinity: withTextSize('fixed', role('word', '900', 330, 330)),
  /** The title of the Feed's error state. */
  errorTitle: withTextSize('number', role('word', '900', 26, 28.6)),
  /** What went wrong, under the title of the Feed's error state. */
  errorText: role('ui', '400', 15, 21.8),
  /** The label under a number on a tile of the Weekly Recap. */
  recapLabelMarked: role('ui', '600', 12, 14),
  /** The Dashboard hero's kicker, such as «СЛОВО ДНЯ · 2.11». */
  dashboardKicker: withTextSize('number', role('word', '800', 12, 12, 2, 'uppercase')),
  /** The Dashboard hero's shout, «ЛОВИ СЛОВО!», on two lines. */
  dashboardShout: withTextSize('fixed', role('word', '900', 50, 47.5, -2, 'uppercase')),
  /** The Lemma in capitals on the open Dashboard hero. */
  dashboardLemma: withTextSize('fixed', role('word', '900', 50, 50, -1.5, 'uppercase')),
  /** The line under the shout or the Lemma on the Dashboard hero. */
  dashboardSubtitle: withTextSize('number', role('ui', '600', 15, 20.25)),
  /** The Stress and part of speech on the open Dashboard hero's card. */
  dashboardWordLine: withTextSize('number', role('ui', '600', 15, 15)),
  /** «РІДКІСТЬ 3 З 5» at the foot of the open Dashboard hero's card. */
  dashboardRarity: withTextSize('number', role('word', '700', 12, 12, 1.5, 'uppercase')),
  /** The short Definition on the open Dashboard hero's card. */
  dashboardDefinition: withTextSize('fixed', role('ui', '600', 19, 26.6)),
  /** The closed Dashboard hero's ink button, «РОЗКРИЙ СЛОВО». */
  dashboardButton: withTextSize('number', role('word', '900', 15, 15, 0.5, 'uppercase')),
  /** The open Dashboard hero's «ЩЕ ПРО СЛОВО →», a size under «РОЗКРИЙ СЛОВО». */
  dashboardToCardButton: withTextSize('number', role('word', '900', 15, 15, 0.5, 'uppercase')),
  /** A block's title on the Dashboard, such as «Як настрій?». */
  blockTitle: withTextSize('number', role('word', '800', 15, 15)),
  /** The count or note at the end of a block's title on the Dashboard. */
  blockNote: withTextSize('number', role('ui', '500', 15, 15)),
  /** `blockNote` whose text grows up to the text cap with the phone's text size. */
  moodNote: role('ui', '500', 15, 15),
  /** A Mood's name on its tile. */
  moodName: withTextSize('number', role('ui', '700', 15, 15)),
  /** The date column of «Попередні слова», «31» over «жов». */
  previousDate: withTextSize('number', role('ui', '600', 12, 14.4)),
  /** The Lemma of a row of «Попередні слова». */
  previousWord: role('word', '800', 19, 20.9),
  /** The short Definition of a row of «Попередні слова». */
  previousDefinition: role('ui', '400', 15, 19.5),
  /** A Curated Collection's name on its tile of the Categories rail. */
  categoryName: withTextSize('number', role('word', '800', 12, 13.8)),
  /** «24 слова» on a tile of the Categories rail. */
  categoryCount: withTextSize('number', role('ui', '500', 12, 12)),
  /** A grid screen's title, «Категорії» (board 05.2 k1). */
  gridTitle: withTextSize('number', role('word', '900', 26, 26, -1)),
  /** The count on a grid screen title's baseline, «16». */
  gridCount: role('ui', '600', 15, 15),
  /** A Category's name on its tile of the k1 grid, hyphenated. */
  gridTileName: withTextSize('number', role('word', '800', 12, 13.8)),
  /** A Correction Type's name on its tile of the Corrections rail. */
  correctionName: role('word', '800', 15, 17.3),
  /** The kicker beside the icon tile on a rail screen's hero, «ВИПРАВЛЕННЯ · 4 приклади». */
  railKicker: role('word', '700', 12, 12, 2),
  /** A rail screen's title on its hero, «Суржик». */
  railTitle: withTextSize('number', role('word', '900', 44, 44.9, -1)),
  /** The line under a rail screen's title. */
  railDescription: role('ui', '500', 15, 21),
  /** «РОЗІБРАНО 0 З 4» over a rail screen's progress bar. */
  railProgress: role('word', '800', 12, 12, 1.5, 'uppercase'),
  /** The add button on a Curated Collection's hero, «ДОДАТИ». */
  railAdd: role('word', '900', 12, 12, 0.5, 'uppercase'),
  /** The type chip on a Correction's card, «суржик». */
  railChip: role('word', '700', 12, 12, 0.5),
  /** A small label on a card: «ТАК ЧАСТО КАЖУТЬ», «УКРАЇНСЬКОЮ КРАЩЕ». */
  railLabel: role('word', '700', 12, 12, 1.5, 'uppercase'),
  /** The struck non-standard form on a Correction's card. */
  railStruck: role('ui', '600', 19, 24.7),
  /** The ink button on a Correction's card, «ВІДПОВІДЬ». */
  railButton: role('word', '900', 12, 12, 0, 'uppercase'),
  /** The standard form in a Correction card's revealed block. */
  railStandard: role('word', '900', 19, 22.8, -0.3),
  /** The explanation in a Correction card's revealed block. */
  railNote: role('ui', '500', 15, 21),
  /** «Категорія» over a quiet Category's name on its hero (k3). */
  quietLabel: role('ui', '600', 15, 20.3),
  /** A quiet Category's name on its hero (k3). */
  quietTitle: withTextSize('number', role('word', '800', 26, 28.1, -0.5)),
  /** The line under a quiet Category's name (k3). */
  quietDescription: role('ui', '400', 15, 21.75),
  /** The Lemma of a plain row on a quiet Category's screen (k3). */
  quietWord: role('word', '800', 19, 20.9),
  /** The short Definition under it, the gloss. */
  quietGloss: role('ui', '400', 15, 19.5),
  /** The Lemma on a word card of a Curated Collection's screen. */
  railWord: role('word', '800', 19, 20.9),
  /** The «ЗНАЮ» stamp on a known word's card. */
  railKnown: role('word', '800', 12, 12, 1, 'uppercase'),
  /** The Stress and part of speech on a word card: the line is taller than the size, so the mark over «і», above its dot, is not cut off. */
  railMeta: role('ui', '500', 15, 21),
  /** The Definition on a word card. */
  railMeaning: role('ui', '400', 15, 21),
} as const satisfies Record<string, TypeRoleSpec>;
