import type { ColorTokens } from '@slovo/contracts';

import type { ColorScheme } from './base';
import { role, withTextSize, type TypeRoleSpec } from './type-role';

/** The tokens of the Game and its modes. */

/** The XP pill beside the Games screen's title: its height and corner radius. */
export const xpPill = { height: 32, radius: 10 } as const;

/** The Mascot's width beside a Round's question on the ground (board «slogo game last», D5). */
export const roundMascotWidth = 88;

/**
 * The Games hub of board «Таймлайн + клини» (02.12): a group's band, its top
 * cut by a slant that drops `slant` to the right, overlapping the band above
 * by `overlap`, its padding and the gap between its rows; the timeline's line
 * `lineLeft` from the band's left, `lineWidth` wide, drawn in the muted ink at
 * `lineOpacity`; a group title's indent past the nodes. A mode's node: its
 * side, corner, ring and depth (`plainDepth` for a node not chosen), and its
 * gap to the row's texts. The chosen mode's red card: padding, corner, depth,
 * the gap between its lines and its «ГРАТИ» button. A slanted tag
 * («нове», «Щодня нове»): its padding and slant; the slant of a loud title.
 */
export const gameHub = {
  band: {
    slant: 22,
    overlap: 6,
    paddingTop: 40,
    paddingBottom: 26,
    paddingLeft: 20,
    paddingRight: 16,
    gap: 14,
    lineLeft: 45,
    lineWidth: 2,
    lineOpacity: 0.35,
    titleIndent: 64,
    titleGap: 10,
    firstTop: 22,
  },
  node: { side: 52, radius: 16, ring: 2, depth: 4, plainDepth: 3 },
  rowGap: 14,
  textsGap: 3,
  card: {
    padding: 16,
    radius: 20,
    depth: 4,
    gap: 6,
    button: { height: 46, paddingHorizontal: 22, radius: 13, marginTop: 6 },
    /** The «i» that opens a mode's rules: a ring by the name, its tap area grown to 44. */
    rules: { side: 28, border: 2, hitSlop: 8 },
  },
  tag: { paddingHorizontal: 8, paddingVertical: 5, skew: '-8deg' },
  titleSkew: '-6deg',
} as const;

/**
 * The Daily Crossword's card on the Games hub (board «Таймлайн + клини»):
 * its red stripe at the left, padding, corner, depth and gaps, the room past
 * the stripe; its «РОЗГАДАТИ» button; the small grid's cell, corner, gap and
 * tilt.
 */
export const crosswordHubCard = {
  stripe: 8,
  padding: 20,
  radius: 24,
  depth: 5,
  gap: 16,
  lineGap: 8,
  textsIndent: 6,
  button: { height: 48, paddingHorizontal: 22, depth: 4 },
  mini: { cell: 18, radius: 4, gap: 3, tilt: '-6deg' },
} as const;

/**
 * The Vocabulary Size Test «Скільки слів ти знаєш?»: its red card on the
 * Games hub (padding, corner, depth, the gap between its lines, its ink
 * button), the smaller card once a result is kept; a list's bar of 4 (gap,
 * height, slant), the gap between its chips and between its blocks; the
 * result's slanted bar (height, slant) and the gap between its blocks.
 */
export const vocabularySizeLayout = {
  card: {
    padding: 20,
    compactPadding: 16,
    radius: 24,
    depth: 5,
    gap: 16,
    lineGap: 8,
    button: { height: 48, compactHeight: 40, paddingHorizontal: 22, depth: 4 },
  },
  bar: { gap: 6, height: 8, skew: '-20deg' },
  chipGap: 10,
  blockGap: 12,
  result: { barHeight: 18, barSkew: '-20deg', gap: 16 },
} as const;

/**
 * The Game's result, from the design: the panel's height, how far its
 * title sits over the slant; the gaps between the number tiles and inside
 * one, a tile's corner.
 */
export const resultLayout = {
  panelHeight: 400,
  /** The panel's height on a short window (iPhone SE) with a list under it. */
  shortPanelHeight: 214,
  panelFootBottom: 96,
  numbersGap: 10,
  numberGap: 6,
  numberRadius: 16,
} as const;

/**
 * Flashcards (board 07 А). The card: its corner, outline, red offset shadow,
 * padding and gaps, the front's rule; how far it tilts and how many points of
 * drag a degree takes; how long it flies off, turns over and, under Reduce
 * Motion, fades; the mark's tag on it. The two slanted buttons under it: their
 * corner, the lean of the cut between them, the gap of the cut, the lip under
 * a face, the share of the row the button a card heads for takes, how much the
 * other one fades, and how far a face runs past its half, so it covers its
 * corner as the cut moves. `side` is the room at the screen's sides. `short` is
 * a short window's (iPhone SE), its Lemma drawn at `lemma` of the reader's
 * Lemma size.
 */
export const flashcard = {
  radius: 30,
  outline: 2.5,
  shadow: 9,
  padding: 20,
  gap: 14,
  rule: { width: 120, height: 7 },
  hintBottom: 6,
  tilt: { most: 4, pointsPerDegree: 11 },
  flyMs: 260,
  flipMs: 300,
  fadeMs: 150,
  tag: { side: 22, paddingVertical: 12, paddingHorizontal: 16, turn: 8 },
  answers: {
    radius: 18,
    slant: 16,
    cut: 8,
    lip: 6,
    sink: 4,
    leadShare: 1.35 / 2.35,
    faded: 0.45,
    reach: 60,
    icon: 20,
    iconStroke: 3.2,
    labelGap: 9,
    top: 17,
    foot: 12,
    overIndicator: 8,
  },
  regular: {
    side: 20,
    lemma: { front: 50 / 44, back: 40 / 44 },
    tagTop: '50%',
    answersHeight: 68,
  },
  short: {
    side: 16,
    lemma: { front: 42 / 44, back: 34 / 44 },
    tagTop: '54%',
    answersHeight: 60,
  },
} as const;

/**
 * The Flashcards' guide (board 07 А, states 6 to 8): the scrim over the
 * screen, the picture's card and its tag, the finger, how far and how tilted
 * the card goes aside, how long a round of the tap and of a swipe takes and
 * the place in a round that Reduce Motion stands at; the panel at the foot
 * with its step marks. The card's size and place and the finger's differ on a
 * short window (iPhone SE).
 */
export const flashcardsGuide = {
  scrim: 'rgba(20, 12, 10, 0.6)',
  card: { radius: 24, outline: 2.5, shadow: 7, padding: 18, sideTop: 70 },
  frontRule: { width: 90, height: 6 },
  backRule: { width: 80, height: 6 },
  gap: 10,
  tag: { top: 18, side: 14, paddingVertical: 10, paddingHorizontal: 13, turn: 7 },
  finger: { side: 46, ring: 4, opacity: 0.92, fromX: 30, fromY: 50, pressed: 0.78 },
  aside: { x: 44, tilt: 6 },
  tapMs: 3000,
  swipeMs: 2600,
  still: 0.7,
  panel: { radius: 28, top: 20, gap: 18, foot: 22, headGap: 10 },
  step: { width: 34, height: 8, gap: 5, skew: '-24deg' },
  regular: {
    card: { width: 320, height: 400, top: 58 },
    tap: { right: 76, bottom: 106 },
    swipeBottom: 58,
    side: 20,
  },
  short: {
    card: { width: 270, height: 270, top: 12 },
    tap: { right: 57, bottom: 57 },
    swipeBottom: 24,
    side: 16,
  },
} as const;

/** The mark that leads a Round of the Game Review, a square with ✓ or ✗, and the flag that ends it. */
export const reviewMark = { side: 28, radius: 8, flag: 16 } as const;

/**
 * The Round's progress (board «slogo game last»): skewed segments in the
 * header's row, this far apart, filled as the Rounds pass towards the mode's
 * Round limit.
 */
export const roundProgress = { gap: 4, skew: '-20deg' } as const;

/**
 * Gaps and paddings of the Game's Round off the 4-pt grid, from the design:
 * between the options and between the header's parts, a tight one (the
 * progress label over its bar, «Далі» under the sheet), the sheet's own.
 */
export const roundLayout = {
  gap: 10,
  tightGap: 6,
  sheetGap: 14,
  /** The most lines a Round's prompt takes, stepping down the cards' title scale to fit. */
  promptLines: 4,
  /** The full-width tile of the Word in «Звідки слово» on the ground (board g4). */
  originTileMinHeight: 110,
} as const;

/**
 * The answer banner of a Round, compact on every phone (owner 08.12: on an iPhone SE «МИМО»
 * covered the right answer under a four-line question): the room over its verdict, how deep its
 * slant drops at its left edge, the gap between its lines and between its text and «Далі →», and
 * its height over its foot with a one-line answer and «Далі →», the room kept under a Round
 * before the Game has measured a banner; and the most characters a right answer has that the
 * banner repeats from the options, two lines beside «Далі →» on an iPhone SE.
 */
export const roundBanner = {
  top: 28,
  slant: 20,
  gap: 4,
  buttonGap: 12,
  room: 84,
  answerMost: 30,
  /**
   * How far the banner's slab reaches below the screen's foot: more than the toast's overshoot
   * (2.34 % of the slide) of the tallest banner, half a Pro Max's window, so the slide in shows
   * no strip of ground under it.
   */
  bleed: 16,
} as const;

/**
 * The Round's header (board 07): the gap between its row and the timer
 * under it, between the row's parts; the ✕'s glyph; the pop of a Life as it
 * is lost (`slPop`: its scale at the start, at 60 % and the end, and how
 * long it takes).
 */
export const roundHeader = {
  gap: 14,
  rowGap: 12,
  exitGlyph: 14,
  lostPop: { from: 0.6, peak: 1.12, duration: 400 },
  /** On the ground (board «slogo game last»): the ✕, the Lives as hexagons, the bar's height and the room from the row to the question. */
  ground: {
    exit: 44,
    exitRadius: 14,
    life: { width: 18, height: 20 },
    lifeGap: 5,
    segmentHeight: 8,
    kickerGap: 8,
  },
} as const;

/**
 * A Quick Question's one card in the Feed (board 03): its corners, border, padding
 * and the gap between its parts; the ink tag of its label (padding and
 * slant); and its options' least height.
 */
export const quickQuestionCard = {
  radius: 24,
  border: 1.5,
  tag: { paddingVertical: 6, paddingHorizontal: 10, skew: '-8deg', marginLeft: 3 },
  /** Its paddings and gaps on a phone, and on a short window (iPhone SE). */
  regular: { padding: 20, gap: 20, optionGap: 10, optionMinHeight: 56 },
  short: { padding: 14, gap: 12, optionGap: 8, optionMinHeight: 44 },
} as const;

/**
 * An option of a Quick Question (board 03): its corners and side padding, the
 * gap between its parts, its key, and its frame at rest, on a wrong choice
 * and on the right option; the ✕ of a wrong choice and the ✓ on its red
 * square, drawn on a 24-unit square.
 */
export const quickQuestionOption = {
  radius: 14,
  paddingHorizontal: 12,
  gap: 12,
  key: { side: 26, border: 2, radius: 8 },
  frame: { rest: 1.5, wrong: 2.5, right: 3 },
  mark: { side: 20, wrongStroke: 3.2, rightStroke: 3.6, box: 28, boxRadius: 8 },
} as const;

/**
 * The answer panel at the foot of the screen (board 03): how deep its slant
 * drops at its left edge, the room over its content, the gaps between its
 * parts and in its head, the most lines of an explanation it shows before
 * that scrolls (the half of a fifth line says there is more), its sides, its
 * foot over the home indicator and the Mascot's width, on a phone and on a
 * short window (iPhone SE).
 */
export const answerPanel = {
  slant: 24,
  top: 36,
  gap: 14,
  headGap: 12,
  titleGap: 4,
  lines: 4.5,
  regular: { side: 20, foot: 24, overIndicator: 8, mascot: 64 },
  short: { side: 16, foot: 24, overIndicator: 8, mascot: 52 },
} as const;

/** The fill of the answer panel (board 03): the sunken cream in the light Theme, the tile's brown in the dark one. */
export const answerPanelFill = (colors: ColorTokens, colorScheme: ColorScheme): string =>
  colorScheme === 'light' ? colors.surfaceSunken : colors.tile;

/** The fill of the right option of a Quick Question (board 03) and of a rule's picture (board 10A). */
export const rightOptionFill = (colors: ColorTokens, colorScheme: ColorScheme): string =>
  colorScheme === 'light' ? colors.background : colors.tile;

/**
 * A pick Round's option, board 07's answer tile (owner decision G6): its
 * least height, corners and side padding; how much an answered Round's other options fade, how far
 * a wrong choice drops and how a right one pops (`slPop`: its scale at the
 * start, 60 % and the end); the gap between
 * its text and its stamp; and the most characters a sentence option has before
 * it is a long text.
 */
export const answerOption = {
  minHeight: 66,
  radius: 16,
  paddingLeft: 16,
  paddingRight: 18,
  dimmedOpacity: 0.5,
  drop: 8,
  pop: [0.6, 1.12, 1],
  gap: 14,
  sentenceMost: 60,
} as const;

/**
 * A pick Round's option in the board's look (D6): the
 * most characters a short option has, which takes the large word tier; how
 * much the options left out of the answer fade and how far a wrong choice
 * drops; and the round ✓ stamp on the right option (its side, border and the
 * side of its ✓).
 */
export const answerOptionStamp = {
  shortMost: 14,
  dimmedOpacity: 0.45,
  drop: 3,
  stamp: { side: 30, border: 2, mark: 14 },
} as const;

/** The small grid of the Daily Crossword's solved poster: a cell's side, corner and edge, and the gap between cells. */
export const dailyCrosswordCard = {
  mini: { cell: 22, radius: 5, depth: 2, gap: 4 },
} as const;

/**
 * The crossing Daily Crossword's solved card on the hub, board 08: its
 * padding and the gaps between its parts, the progress bar's height and
 * slant, and the
 * solved card's small grid: a cell's side, corner and gap, how faint a block
 * shows on the ink, and how faint the time line is.
 */
export const crosswordDayCard = {
  padding: 18,
  gap: 14,
  lineGap: 6,
  bar: { height: 8, skew: '-20deg' },
  mini: { cell: 22, radius: 5, gap: 3 },
  solvedGap: 16,
  blockOpacity: 0.12,
  resultOpacity: 0.75,
} as const;

/**
 * The Daily Crossword, from the design: a cell's side and the gap between
 * cells (five of them fit the SE's width with the screen's margins), the
 * selected cell's ink ring, where a word's number sits in its first cell;
 * the clue bar's padding, the gap between its parts and its red number
 * badge (least width, height, corner radius and side padding); the
 * keyboard's key height and corner radius, the gaps between keys and between
 * rows, and how much wider the delete key is than a letter key.
 */
export const crosswordLayout = {
  cell: 62,
  cellGap: 8,
  ring: 3,
  cellNumberLeft: 6,
  cellNumberTop: 5,
  cluePadding: 12,
  clueGap: 10,
  clueNumber: { minWidth: 40, height: 34, radius: 9, paddingHorizontal: 6 },
  keyHeight: 46,
  keyRadius: 9,
  keyGap: 4,
  keyRowGap: 7,
  eraseKeyFlex: 1.5,
} as const;

/**
 * The crossing Daily Crossword (board 08): a grid cell's side, the
 * smallest side it shrinks to on a short screen (SE, 12 mini), small enough
 * that the grid alone gives up the room the Letter Wheel needs whole, and the gap between cells; how far a solved cell pops; the room above the clue
 * bar and above the path slot, and the slot's height, where the path chips or
 * the line on how to trace show; the Letter Wheel's side, the depth of its
 * disc's inner top edge, its tiles' side and corner radius, how far their
 * centres sit from the wheel's and how much of a tile, from its centre,
 * catches the finger; the red trace's width; a path chip's side; how far a
 * miss shakes and how long each beat takes (ms); the hand coach's fingertip
 * and how long one sweep between two tiles takes (ms).
 */
export const crossingCrosswordLayout = {
  cell: 54,
  minCell: 22,
  cellGap: 7,
  /** How much of a cell letter's size its capitals stand, a little over the word face's. */
  capHeight: 0.75,
  /** How wide the word face's widest capital (Ж) stands, as a share of its size, a little over its ink. */
  wideCapital: 1.43,
  /** The least room between a cell letter's ink and its face's edge or ring. */
  letterGap: 1,
  /** The least room between a cell's number and its letter's capitals. */
  numberGap: 1,
  /** How wide a digit of a cell's number stands, as a share of its size, a little over the ui face's. */
  digitWidth: 0.6,
  pop: 1.12,
  clueGap: 14,
  /** The least scale a clue draws at to fit whole in a short clue bar room. */
  clueLeastScale: 0.4,
  /** How far under the exact fit each try at a clue's scale lands, so it settles in a step or two. */
  clueFitMargin: 0.97,
  slotGap: 8,
  slot: 48,
  wheel: 260,
  discEdge: 6,
  tile: 62,
  tileRadius: 18,
  orbit: 88,
  hitRadius: 0.35,
  trace: 12,
  chip: 34,
  shake: 8,
  shakeBeat: 60,
  coach: 30,
  coachRing: 3,
  pathGap: 4,
  coachSweep: 1100,
  /**
   * A window under `below` points tall (iPhone SE, 667): the grid shrinks to
   * `minCell` at least, the clue bar's kept height and then the Letter Wheel
   * giving up the rest; a cell's number is `number` points at least, and its
   * corners round with the cell, so the number keeps to its top-left corner
   * clear of the letter and the selected cell's ring (app pass 06.12: cells of
   * 22 points carried numbers of about 4, on the ring or over a letter, over
   * free room).
   */
  short: { below: 700, minCell: 30, number: 8 },
} as const;

/**
 * The Ordered chips mode (board 07): a place of the answer line, the
 * design's slot, with its height and border; a chip among the shuffled
 * ones, the design's letter tile, with its height, width and corner; the gap
 * between the chips, and between the answer line and the chips.
 */
export const orderedChipsLayout = {
  slotHeight: 64,
  slotBorder: 3,
  chipHeight: 60,
  chipWidth: 54,
  chipRadius: 14,
  chipGap: 8,
  lineGap: 22,
} as const;

/**
 * The pairs grid: a cell's height and corner, the design's pairs tile,
 * above the 44 pt touch target, and the gap between the columns and between
 * the cells of a column, and how far a wrong pair drops.
 */
export const pairsGridLayout = {
  cellHeight: 70,
  cellRadius: 16,
  cellGap: 12,
  cellDrop: 8,
} as const;

/**
 * The vowel buttons: a tile's width, narrower than the touch target so a
 * long Word fits the SE (its hit slop makes up the rest), and its height,
 * the board's; the gap between the Word's letters, which leaves the buttons apart.
 */
export const vowelButtonsLayout = {
  width: 38,
  height: 62,
  /** On the ground every letter takes a cell of the tile's width, this far apart, and the cells shrink to keep a long Word on one line. */
  cellGap: 4,
  /** The room kept clear on each side of the Word, so a long Word's last tile never touches the edge (QA 10.12). */
  sideInset: 12,
  /**
   * A plain letter's cell as a share of a vowel's once a long Word narrows them: the plain letters
   * give up room first, so the tiles stay wide enough to read and tap (QA 10.12, «перлюстрація» on the SE).
   */
  consonantShare: 0.75,
  /** From the Word to its hint on the ground. */
  hintGap: 12,
  /** The red stress mark over a stressed vowel (board 06 «Наголос»): its bar, slant, rise over the tile and flight in. */
  mark: { width: 6, height: 20, skew: -15, rise: 4, flyX: 10, flyY: -30, duration: 400 },
} as const;

/**
 * The Game timer: the height of its skewed bar, from the design, and the
 * seconds' width, so the bar keeps its length as they count down.
 */
export const gameTimerLayout = { barHeight: 10, secondsWidth: 40, lostPadding: 4 } as const;

/** A blank of the typed answer: its width and the thickness of the line it stands on. */
export const typedAnswerLayout = {
  blankWidth: 28,
  blankLine: 2,
  /** The field's thick ink frame on the ground (board g3). */
  frame: 2.5,
} as const;

/**
 * «Грати зі списку» (boards QgC, variant В): a playbill of large names, each
 * after its accent sign, with no frame. `tall` is a phone, `short` a window
 * under `roundShort.below` (iPhone SE): the plate's size, the sheet's side and
 * what stays under the cancel button past the panel's own room, the gap
 * between the plate, the list and the button, the list's padding, the button's
 * height, and a row's least height and name. Up to `bigUpTo` choices stand in
 * the bigger rows. A `tall` list grows to `listMax`, which cuts a row through
 * to say that more lies below. Seven rows show whole in both.
 */
export const listPlay = {
  tall: {
    title: 20,
    side: 20,
    under: 6,
    gap: 14,
    listTop: 8,
    listMax: 534,
    cancelHeight: 54,
    row: { height: 68, name: 22, listBottom: 24 },
    bigRow: { height: 104, name: 26, listBottom: 24 },
  },
  short: {
    title: 18,
    side: 16,
    under: 4,
    gap: 10,
    listTop: 4,
    listMax: undefined,
    cancelHeight: 48,
    row: { height: 62, name: 20, listBottom: 22 },
    bigRow: { height: 92, name: 26, listBottom: 28 },
  },
  bigUpTo: 4,
  /** From the panel's own room above its content to the boards' 42 over the plate. */
  top: 4,
  plate: { vertical: 11, horizontal: 15, edge: 5, turn: '-4deg' },
  rowGap: 12,
  /** Keeps a row whose line wraps off its neighbours; a plain one stays at its least height. */
  rowPadding: 3,
  textGap: 5,
  line: { row: 15, bigRow: 16 },
  sign: {
    width: 58,
    turn: '-6deg',
    letters: { row: 33, bigRow: 43 },
    drawing: { row: { width: 42, height: 34 }, bigRow: { width: 55, height: 44 } },
  },
  chevron: { size: 18, stroke: 3.4 },
  fade: 28,
  cancel: { radius: 16, border: 2.5 },
} as const;

/** The type roles only this area's screens set text in (`typeRoles` joins them). */
export const gameTypeRoles = {
  /** The plate over «Грати зі списку», a name of a game in it, its one line and the letters of its sign. */
  listPlayTitle: withTextSize('number', role('word', '900', 20, 22, 0, 'uppercase')),
  listPlayName: withTextSize('number', role('word', '900', 22, 23.1, -0.4)),
  listPlayLine: role('ui', '500', 15, 18),
  listPlaySign: withTextSize('still', role('word', '900', 33, 33, -1.32)),
  /** The tap to flip, at the foot of a Flashcard's front (board 07 А). */
  flashcardsFlip: role('ui', '600', 15, 19.5),
  /** A Flashcards button's label. */
  flashcardsAnswer: withTextSize('number', role('word', '900', 14, 18)),
  /** The mark's tag on a Flashcard that goes aside. */
  flashcardsTag: withTextSize('still', role('word', '900', 22, 27.5, 0, 'uppercase')),
  /** The title of a step of the Flashcards' guide, on a phone and on a short window. */
  flashcardsGuideTitle: withTextSize('number', role('word', '900', 20, 25)),
  flashcardsGuideTitleShort: withTextSize('number', role('word', '900', 17, 21.3)),
  flashcardsGuideSkip: withTextSize('number', role('ui', '600', 16, 20)),
  /** The texts on the guide's picture, which keep their size as a drawing does. */
  flashcardsGuideFront: withTextSize('still', role('word', '900', 34, 42.5)),
  flashcardsGuideBack: withTextSize('still', role('word', '900', 28, 35)),
  flashcardsGuideMeaning: withTextSize('still', role('ui', '500', 16, 22.4)),
  flashcardsGuideTag: withTextSize('still', role('word', '900', 17, 21.3, 0, 'uppercase')),
  /** The Games screen's title. */
  gamesTitle: role('word', '900', 44, 44, -1, 'uppercase'),
  /** A Game Mode's Best result at the end of its row. */
  modeBest: role('word', '800', 12, 12),
  /** A group's title in its band of the Games hub, «Значення». */
  hubGroupTitle: role('ui', '800', 21, 23.1),
  /** A slanted tag of the Games hub, «нове» or «Щодня нове». */
  hubTag: withTextSize('number', role('ui', '700', 12, 12)),
  /** The glyph in a Game Mode's node on the hub's timeline. */
  hubNodeGlyph: withTextSize('fixed', role('word', '900', 19, 23.8)),
  /** A Game Mode's name in its row of the hub. */
  hubModeName: role('ui', '700', 17, 20.4),
  /** A Game Mode's line under its name, in its row or on its red card. */
  hubModeLine: role('ui', '400', 14, 18.9),
  /** «Рекорд: 12 з 15» or «Ще розминається» under a mode's line. */
  hubModeNote: role('ui', '700', 13, 16.9),
  /** The chosen Game Mode's name on its red card. */
  hubCardName: role('word', '900', 20, 25),
  /** The chosen mode's line on its red card. */
  hubCardLine: role('ui', '500', 14, 18.9),
  /** `hubCardLine` whose text grows up to the number cap with the phone's text size. */
  crosswordDayLine: withTextSize('number', role('ui', '500', 14, 18.9)),
  /** «ГРАТИ» and «РОЗГАДАТИ» on the hub. */
  hubButton: withTextSize('number', role('word', '800', 14, 14, 0, 'uppercase')),
  /** «Кросворд дня» on its card of the hub. */
  crosswordHubTitle: withTextSize('number', role('word', '900', 26, 32.5)),
  /** The Daily Crossword's name in its screen's header, beside the back tile. */
  crosswordHeader: withTextSize('number', role('word', '900', 19, 19, 0, 'uppercase')),
  /** The crossing Daily Crossword's name and day on its card of the hub. */
  crosswordCardTitle: withTextSize('number', role('word', '800', 15, 16.9)),
  /** The line under it, its grid size and count of Words, and the solved card's time line. */
  crosswordCardLine: withTextSize('number', role('ui', '500', 15, 19.6)),
  /** The solved card's red mark, «✓ Розвʼязано». */
  crosswordCardMark: withTextSize('number', role('word', '900', 19, 21.1)),
  /** «Скільки слів ти знаєш?» on its red card of the hub, slanted. */
  vocabularySizeCardTitle: withTextSize('number', role('word', '900', 26, 30)),
  /** The last result on the smaller red card, «Минулого разу — близько 7 000 слів». */
  vocabularySizeCardLast: withTextSize('number', role('word', '900', 18, 22.5)),
  /** A list's place, «СПИСОК 2 З 4». */
  vocabularySizeProgress: role('word', '800', 12, 12, 2, 'uppercase'),
  /** A list's ask, «Торкнись слів, які знаєш». */
  vocabularySizeAsk: role('word', '900', 28, 33.6),
  /** The estimate on the result, «7 000». */
  vocabularySizeNumber: withTextSize('number', role('word', '900', 72, 76, -2)),
  /** The lines around it: «Ти знаєш близько», «із 18 тисяч слів SLOVO». */
  vocabularySizeLead: role('word', '800', 20, 25),
  /** «Життів: 4 з 5» in its red label under the Round's header (board 07). */
  roundLives: role('ui', '600', 15, 15),
  /** A Round's head: its label and place, such as «НАГОЛОС · 6/10». */
  roundHead: role('word', '800', 12, 12, 2, 'uppercase'),
  /** A restyled Round's ask on its card (board 07 g3, g4), such as «Як сказати краще?» or the Word in «Звідки слово». */
  roundAsk: role('word', '900', 32, 40),
  /** A Round's question on the ground in the display face (owner 06.12: 32 read too big), such as «„бити байдики“ — це…». */
  roundQuestion: role('word', '900', 28, 35),
  /** The form a «Впиши слово» Round asks to replace, under its ask (board 07 g3): «замість «вірогідно»». */
  roundInstead: role('ui', '500', 15, 20.6),
  /** The Word of a «Звідки слово» Round whole on its full-width tile (board g4). */
  roundOriginWord: role('word', '900', 26, 26, -1),
  /** The Game Mode and the Round over the question on the ground (board «slogo game last»), such as «НАГОЛОС · 1/10». */
  roundKicker: role('word', '800', 12, 12, 2, 'uppercase'),
  /** A letter of the Word on its cell in «Наголос» on the ground (board «slogo game last»), a vowel's tile or a muted consonant; it keeps its size in its fixed cell at every text size. */
  vowelCell: withTextSize('fixed', role('word', '900', 26, 32.5, 0, 'uppercase')),
  /** The hint under the vowel buttons of «Наголос» (board 06): «Торкнись голосної, на яку падає наголос». */
  roundHint: role('ui', '500', 15, 21),
  /** A Quick Question's label on its ink tag (board f3), such as «ПОРАДА». */
  quickQuestionTag: role('word', '800', 10, 12, 0.8, 'uppercase'),
  /** A Quick Question's prompt on its card (board 03). */
  quickQuestionPrompt: role('ui', '500', 23, 30.4),
  /** The same prompt on a short window (iPhone SE). */
  quickQuestionPromptShort: role('ui', '500', 19, 25.1),
  /** A Quick Question's option (board 03), and the right one once answered; each on a short window too. */
  quickQuestionOption: role('ui', '600', 18, 21.6),
  quickQuestionOptionShort: role('ui', '600', 17, 20.4),
  quickQuestionRight: role('ui', '700', 20, 24),
  quickQuestionRightShort: role('ui', '700', 18, 21.6),
  /** The key of a Quick Question's option, such as «А»; it keeps its size in its fixed box. */
  quickQuestionKey: withTextSize('fixed', role('word', '800', 12, 15)),
  /** The non-standard form a Quick Question's Tip replaces, under its prompt (board f3): «замість «скіко»». */
  quickQuestionInstead: role('ui', '500', 15, 21),
  /** A Round's option on its tile when it is a Word. */
  roundOptionWord: role('word', '800', 19, 23.2),
  /** A Round's option on its tile when it is a long text. */
  roundOptionLong: role('ui', '500', 17, 22.9),
  /**
   * The verdict over the Round's answer sheet, right or wrong: the board's big uppercase banner title.
   * It grows only to the number cap, so the largest text sizes keep the banner off the options (app pass 07.12, A-17).
   */
  roundVerdict: withTextSize('number', role('word', '900', 22, 22, -0.5, 'uppercase')),
  /** The answer panel's verdict (board 03), «Влучно!» or «Мимо!», on a phone and on a short window. */
  answerVerdict: withTextSize('number', role('word', '900', 24, 30.2)),
  answerVerdictShort: withTextSize('number', role('word', '900', 21, 26.4)),
  /** The line under a wrong answer's verdict (board 03), «Тепер знатимеш.». */
  answerNote: withTextSize('number', role('ui', '600', 13.5, 16.9)),
  /** The answer panel's explanation (board 03), on a phone and on a short window. */
  answerExplanation: role('ui', '500', 16, 22.1),
  answerExplanationShort: role('ui', '500', 15, 20.7),
  /** A Round's explanation, and the Definition under its prompt. */
  roundExplanation: role('ui', '400', 19, 29.6),
  /** The same Definition on a short window (iPhone SE), so the options under it stay clear of the banner. */
  roundExplanationShort: role('ui', '400', 17, 23.6),
  /** The answer banner's line, the right answer: a line smaller than the explanation, growing only to the number cap (A-17). */
  roundBannerLine: withTextSize('number', role('ui', '400', 17, 23)),
  /** A round's question when it is a text, such as a Definition to guess the Word by. */
  roundPrompt: role('ui', '500', 26, 34),
  /** A letter in a blank of the typed answer. */
  blankLetter: role('word', '900', 19, 22.5),
  /** What the user types as a Round's answer. */
  typedAnswer: role('word', '800', 19, 22.8),
  /** The line on a solved Daily Crossword. */
  crosswordSolved: role('word', '500', 26, 29.7),
  /** A Word on its cell of the Pairs Game. */
  pairsWord: role('word', '800', 15, 17.1),
  /** A Definition on its cell of the Pairs Game, wrapping over as many lines as it needs. */
  pairsDefinition: role('ui', '600', 15, 19),
  /** A letter on a tile of the Daily Crossword's Letter Wheel. */
  crosswordLetter: withTextSize('number', role('word', '900', 26, 31.2, 0, 'uppercase')),
  /** A letter in its fixed cell of the Daily Crossword's grid, drawn at its own size. */
  crosswordCellLetter: withTextSize('fixed', role('word', '900', 26, 31.2, 0, 'uppercase')),
  /** The clue of the Daily Crossword's selected word, on its bar. */
  crosswordClue: withTextSize('clue', role('ui', '600', 15, 19.5)),
  /** The selected word's number and direction, such as «1→», on its red badge of the clue bar. */
  crosswordClueNumber: role('word', '900', 15, 15),
  /** The selected word's number on its red badge of the clue bar, kept to the badge. */
  crosswordClueBadge: withTextSize('number', role('word', '900', 15, 15)),
  /** A letter on a path chip over the Daily Crossword's Letter Wheel: uppercase, as the tiles. */
  crosswordPathLetter: withTextSize('number', role('word', '900', 15, 15, 0, 'uppercase')),
  /** A word's number in the corner of its first cell of the Daily Crossword. */
  crosswordCellNumber: withTextSize('number', role('ui', '700', 12, 12)),
  /** A rule's line of «Як грати» (board 10A), on a phone and on a short window. */
  rulesLine: role('ui', '700', 20, 26),
  rulesLineShort: role('ui', '700', 17, 22.1),
  /** The seconds on the picture of the time (board 10A), on a phone and on a short window; the pictures keep their size in their plates. */
  rulesSeconds: withTextSize('fixed', role('word', '900', 44, 54.6)),
  rulesSecondsShort: withTextSize('fixed', role('word', '900', 34, 42.2)),
  /** The time a mistake takes on its picture (board 10A), «−3 с», on a phone and on a short window. */
  rulesLost: withTextSize('fixed', role('word', '900', 25, 31)),
  rulesLostShort: withTextSize('fixed', role('word', '900', 20, 25)),
  /** The seconds left beside a timed Game's bar. */
  timerSeconds: role('word', '800', 15, 18.2),
  /** The Game Review's title. */
  reviewTitle: role('word', '800', 15, 15),
  /** The ✓ or ✗ on a Round's mark in the Game Review. */
  reviewMark: role('word', '900', 15, 15),
  /** A Round's Lemma in the Game Review; the line leaves room for the stress mark over «і». */
  reviewWord: role('ui', '700', 15, 21),
  /** The title on the panel of the Game's result. */
  resultTitle: role('word', '900', 44, 41.8, -1.5),
  /** `resultTitle` whose text grows up to the number cap with the phone's text size. */
  posterResultTitle: withTextSize('number', role('word', '900', 44, 41.8, -1.5)),
  /** The big number of the countdown before a Game, 3, 2, 1. */
  countdownNumber: withTextSize('number', role('word', '900', 140, 140)),
  /** The line under the title of the Game's result. */
  resultLine: role('ui', '700', 15, 18.8),
  /** The name of a setting tile on «Мої Теми», «РІДКІСТЬ». */
  mixSettingLabel: withTextSize('number', role('word', '800', 12, 12, 1.2)),
  /** The value of a setting tile on «Мої Теми», «1–5» or «3/4». */
  mixSettingValue: withTextSize('number', role('word', '900', 19, 19, -0.5)),
  /** A group's heading on «Мої Теми», «Світ навколо». */
  mixGroupName: withTextSize('number', role('word', '900', 19, 21, -0.4)),
  /** A Category's name under its cover in a two-column group. */
  mixCoverName: withTextSize('number', role('word', '800', 15, 17.3)),
  /** A Category's name under its cover in a three-column group. */
  mixCoverNameSmall: withTextSize('number', role('ui', '700', 12, 14.4)),
  /** A letter on its chip of a Round's chips form. */
  chipLetter: role('word', '900', 26, 30),
  /** A word on its chip of a Round's chips form, smaller so an expression of 8 words fits. */
  chipWord: role('word', '800', 19, 23.2),
} as const satisfies Record<string, TypeRoleSpec>;

/**
 * A Game on a window under `below` points tall (iPhone SE, 667): the
 * options' least height, the Round's padding and the gap between its parts,
 * and the answer banner's room under its text where no home
 * indicator is, so the question, every option and «МИМО» show together
 * (app pass 06.12).
 */
export const roundShort = {
  below: 700,
  optionMinHeight: 50,
  optionGap: 6,
  padding: 16,
  gap: 12,
  bannerBottom: 16,
} as const;

/**
 * «Як грати» (board 10A): the gap from a rule's picture to its line, the
 * picture's plate, and the drawing on each. The time: its digits, the
 * struck-out hexagon of the Lives and the slanted bar, `still` full under
 * Reduce Motion. The picked word: the two lines of a Definition, an option and
 * the right one with its ✓ (its stroke on a 24-unit square). The lost time: its
 * tilted label. The sizes that differ stand on a phone and on a short window
 * (iPhone SE).
 */
export const gameRulesLayout = {
  gap: 16,
  radius: 18,
  time: {
    left: 12,
    lives: { width: 26, height: 24, right: 10, stroke: 2.4, strike: 2.6 },
    bar: { side: 14, height: 9, skew: '-24deg', still: 0.64 },
  },
  picked: {
    padding: 12,
    gap: 5,
    line: { height: 6, radius: 3, opacity: 0.55, shorter: [10, 36] },
    option: { radius: 6, border: 1 },
    right: { radius: 7, paddingRight: 6 },
    tick: { side: 16, stroke: 4 },
  },
  lost: { paddingHorizontal: 12, tilt: '-6deg' },
  regular: {
    rowGap: 14,
    plate: { width: 136, height: 112 },
    secondsTop: 13,
    livesTop: 20,
    barBottom: 18,
    optionHeight: 20,
    rightHeight: 26,
    lostPadding: 6,
  },
  short: {
    rowGap: 10,
    plate: { width: 112, height: 84 },
    secondsTop: 8,
    livesTop: 14,
    barBottom: 13,
    optionHeight: 15,
    rightHeight: 20,
    lostPadding: 6.5,
  },
} as const;

/** A value a looping picture comes to at `at`, a fraction of its round. */
export interface LoopFrame {
  readonly at: number;
  readonly value: number;
}

/**
 * Motion of the pictures of «Як грати» (board 10A), over and over: the time's
 * bar empties in 4 s; every 2 s the right option pulses and the lost time
 * shakes sideways, in points.
 */
export const gameRulesMotion = {
  time: {
    duration: 4000,
    frames: [
      { at: 0, value: 1 },
      { at: 1, value: 0 },
    ],
  },
  picked: {
    duration: 2000,
    frames: [
      { at: 0, value: 1 },
      { at: 0.4, value: 1 },
      { at: 0.55, value: 1.08 },
      { at: 0.75, value: 1 },
      { at: 1, value: 1 },
    ],
  },
  lost: {
    duration: 2000,
    frames: [
      { at: 0, value: 0 },
      { at: 0.5, value: 0 },
      { at: 0.58, value: -6 },
      { at: 0.68, value: 6 },
      { at: 0.78, value: -3 },
      { at: 1, value: 0 },
    ],
  },
} as const satisfies Record<
  string,
  { readonly duration: number; readonly frames: readonly LoopFrame[] }
>;

/**
 * Motion of the Games (app pass 07.12): the «ФІНІШ» counts its right answers
 * up from 0 in `countUp`; a crossword hint's letter drops into its square in
 * `letterDrop`, from `letterDrop.rise` points above; the end poster of a Game
 * whose time ran out takes no tap for `endHold`, as the last one was meant for an option.
 */
export const gameMotion = {
  countUp: { duration: 500 },
  letterDrop: { duration: 180, rise: 10 },
  endHold: { duration: 700 },
} as const;
