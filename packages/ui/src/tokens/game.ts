/** The tokens of the Game and its modes. */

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
  node: { side: 52, radius: 16, ring: 2, depth: 4, plainDepth: 3, inkDepthOpacity: 0.35 },
  rowGap: 14,
  textsGap: 3,
  card: {
    padding: 16,
    radius: 20,
    depth: 4,
    gap: 6,
    button: { height: 46, paddingHorizontal: 22, radius: 13, marginTop: 6 },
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
 * The Game's result, from the design: the red panel's height, how far its
 * title sits over the slant; the gaps between the number tiles and inside
 * one, a tile's corner.
 */
export const resultLayout = {
  panelHeight: 400,
  panelFootBottom: 96,
  numbersGap: 10,
  numberGap: 6,
  numberRadius: 16,
} as const;

/** The mark that leads a Round of the Game Review: a square with ✓ or ✗. */
export const reviewMark = { side: 28, radius: 8 } as const;

/**
 * The Round's progress (board «slogo game last»): skewed segments in the
 * header's row, this far apart, filled as the Rounds pass towards the mode's
 * Round limit.
 */
export const roundProgress = { gap: 4, skew: '-20deg' } as const;

/**
 * Gaps and paddings of the Game's Round off the 4-pt grid, from the design:
 * between the options and between the header's parts, a tight one (the
 * progress label over its bar, «Далі» under the sheet), the sheet's own;
 * and how far
 * the largest text sizes of iOS may scale the Round's smaller text, so it
 * never breaks a word.
 */
export const roundLayout = {
  gap: 10,
  tightGap: 6,
  sheetGap: 14,
  textMaxFontScale: 1.5,
  /** The most lines a Round's prompt takes, stepping down the cards' title scale to fit. */
  promptLines: 4,
  /** The full-width tile of the Word in «Звідки слово» on the ground (board g4). */
  originTileMinHeight: 110,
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
 * A Quick Question's one card in the Feed (board f3): its corners, padding
 * and the gap between its parts; the ink tag of its label (padding and
 * slant); and its options' least height.
 */
export const quickQuestionCard = {
  radius: 24,
  paddingVertical: 22,
  paddingHorizontal: 20,
  gap: 16,
  tag: { paddingVertical: 7, paddingHorizontal: 10, skew: '-10deg' },
  optionMinHeight: 64,
} as const;

/**
 * A pick Round's option, board 07's answer tile (owner decision G6): its
 * least height, corners and side padding; how much an answered Round's other options fade, how far
 * a wrong choice drops and how a right one pops (`slPop`: its scale at the
 * start, 60 % and the end); the key at its left (side, corners, border, the
 * gap to the text and the side of the ✕ drawn on a wrong pick's key); and the most characters a sentence option has before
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
  key: { side: 30, radius: 9, border: 2, gap: 14, wrongMark: 12 },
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
  /** From the Word to its hint on the ground. */
  hintGap: 12,
  /** The red stress mark over a stressed vowel (board 06 «Наголос»): its bar, slant, rise over the tile and flight in. */
  mark: { width: 6, height: 20, skew: -15, rise: 4, flyX: 10, flyY: -30, duration: 400 },
} as const;

/**
 * The Game timer: the height of its skewed bar, from the design, and the
 * seconds' width, so the bar keeps its length as they count down.
 */
export const gameTimerLayout = { barHeight: 10, secondsWidth: 40 } as const;

/** A blank of the typed answer: its width and the thickness of the line it stands on. */
export const typedAnswerLayout = {
  blankWidth: 28,
  blankLine: 2,
  /** The field's thick ink frame on the ground (board g3). */
  frame: 2.5,
} as const;
