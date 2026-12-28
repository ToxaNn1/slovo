import type { ColorTokens, EditionTokens, MascotState, TextSize } from '@slovo/contracts';

import { role, withTextSize, type TypeRoleSpec } from './type-role';

/**
 * The design tokens from `docs/design/README.md`. The Core names every
 * token and holds the neutral values; an Edition supplies its own values in
 * `editions/<edition>/tokens.json` (ADR 0006). Sizes and spacing belong to the
 * layouts, so they stay in the Core.
 *
 * This file holds the shared base: the Theme's colours, the type roles, the
 * shadows, wedges and halftone, motion and the Mascot, the spacing grid and the
 * measures every screen shares.
 */

/** Light or dark: how the app is drawn right now. */
export type ColorScheme = 'light' | 'dark';

export interface DesignTokens {
  readonly colors: Readonly<Record<ColorScheme, ColorTokens>>;
  /** Font family names, or `undefined` for the platform's system font. */
  readonly fontFamilies: { readonly word: string | undefined; readonly ui: string | undefined };
  /** How an Entry's own headword is set where it is the display title: the Word Font in effect. */
  readonly headword: Headword;
  readonly radii: {
    readonly tile: number;
    readonly card: number;
    readonly chip: number;
    readonly button: number;
    readonly sheet: number;
  };
}

/**
 * The face of an Entry's own headword where it is drawn as the display title
 * (CONTEXT.md, Word Font): the Feed, the Entry's screen, the Word of the Day
 * hero, the preview and the Share Card.
 */
export interface Headword {
  /** The family it is set in; without one, the `word` family. */
  readonly family: string | undefined;
  /** The weight it is set in; without one, its type role's. */
  readonly weight: '800' | '900' | undefined;
  /** How much larger than its type role it is set. */
  readonly sizeScale: number;
  /** The share of its type role's tracking it keeps. */
  readonly trackingScale: number;
}

/** The headword as its type role sets it, in the `word` family. */
export const roleHeadword: Headword = {
  family: undefined,
  weight: undefined,
  sizeScale: 1,
  trackingScale: 1,
};

/**
 * The Core's neutral tokens, used for every group an Edition leaves out: greys
 * alone. A right answer and the heart take the accent, a wrong answer the ink,
 * and a destructive action a grey that carries white text in both Themes.
 */
export const coreTokens: DesignTokens = {
  colors: {
    light: {
      background: '#F4F4F2',
      surface: '#FFFFFF',
      ink: '#161616',
      muted: '#6A6A6A',
      tagline: '#6A6A6A',
      accent: '#161616',
      accentText: '#161616',
      decor: '#D6D6D2',
      surfaceSunken: '#EFEFEC',
      line: 'rgba(0, 0, 0, 0.1)',
      correct: '#161616',
      wrong: '#161616',
      heart: '#161616',
      destructive: '#6A6A6A',
      tile: '#FFFFFF',
      tileEdge: '#D6D6D2',
      accentEdge: '#000000',
      onAccent: '#FFFFFF',
      fill: '#161616',
      onFill: '#F4F4F2',
      fillEdge: '#6A6A6A',
      panel: '#161616',
      onPanel: '#F4F4F2',
      panelAccent: '#F4F4F2',
      panelButton: '#F4F4F2',
      onPanelButton: '#161616',
      highlight: '#E8E8E5',
      silhouette: 'rgba(0, 0, 0, 0.14)',
      tabBar: 'rgba(244, 244, 242, 0.94)',
    },
    dark: {
      background: '#111111',
      surface: '#1C1C1C',
      ink: '#F2F2F0',
      muted: '#9C9C9C',
      tagline: '#9C9C9C',
      accent: '#F2F2F0',
      accentText: '#F2F2F0',
      decor: '#3A3A3A',
      surfaceSunken: '#262626',
      line: 'rgba(255, 255, 255, 0.12)',
      correct: '#F2F2F0',
      wrong: '#F2F2F0',
      heart: '#F2F2F0',
      destructive: '#6A6A6A',
      tile: '#262626',
      tileEdge: '#000000',
      accentEdge: '#9C9C9C',
      onAccent: '#111111',
      fill: '#F2F2F0',
      onFill: '#111111',
      fillEdge: '#9C9C9C',
      panel: '#262626',
      onPanel: '#F2F2F0',
      panelAccent: '#F2F2F0',
      panelButton: '#F2F2F0',
      onPanelButton: '#161616',
      highlight: '#3A3A3A',
      silhouette: 'rgba(255, 255, 255, 0.1)',
      tabBar: 'rgba(17, 17, 17, 0.94)',
    },
  },
  fontFamilies: { word: undefined, ui: undefined },
  headword: roleHeadword,
  radii: { tile: 14, card: 22, chip: 11, button: 14, sheet: 22 },
};

/** The Edition's tokens over the Core's neutral ones, group by group. */
export function designTokens(edition: EditionTokens): DesignTokens {
  return {
    colors: edition.colors ?? coreTokens.colors,
    fontFamilies: edition.fontFamilies ?? coreTokens.fontFamilies,
    headword: roleHeadword,
    radii: edition.radii ?? coreTokens.radii,
  };
}

/**
 * The Edition's tokens in the reader's Colour Set and Word Font. An id the
 * Edition does not declare, or no choice, draws its default: today's look.
 */
export function appearanceTokens(
  edition: EditionTokens,
  choice: { readonly colorSet?: string | undefined; readonly wordFont?: string | undefined },
): DesignTokens {
  const tokens = designTokens(edition);
  const set = edition.colorSets?.find(({ id }) => id === choice.colorSet);
  const font = edition.wordFonts?.slice(1).find(({ id }) => id === choice.wordFont);
  return {
    ...tokens,
    colors: set === undefined ? tokens.colors : { light: set.light, dark: set.dark },
    headword:
      font === undefined
        ? tokens.headword
        : {
            family: font.family,
            weight: font.weight,
            sizeScale: font.sizeScale,
            trackingScale: font.trackingScale,
          },
  };
}

/**
 * The Core's type roles: a role carries its weight, so components
 * write none. The word family sets the loud roles, the UI family the reading
 * text and the meta.
 */
export const baseTypeRoles = {
  shout: withTextSize('number', role('word', '900', 96, 88, -5)),
  heroWord: withTextSize('still', role('word', '900', 44, 46, -1.3)),
  screenTitle: withTextSize('number', role('word', '900', 26, 26, -1, 'uppercase')),
  heading: role('word', '800', 19, 21.1, 0.5),
  eyebrow: role('word', '700', 12, 14.2, 2, 'uppercase'),
  buttonLabel: withTextSize('number', role('word', '900', 15, 15, 0, 'uppercase')),
  /** The label of «Далі →» on the answer panel (board 03), a little smaller. */
  buttonLabelPanel: withTextSize('number', role('word', '900', 14, 14, 0, 'uppercase')),
  /** Reading text: a Definition. */
  definition: role('ui', '500', 19, 27),
  /** Reading text: the line under a heading. */
  sub: role('ui', '500', 15, 21),
  meta: role('ui', '500', 15, 19.6),
  /** A Settings row's label. */
  rowLabel: role('ui', '600', 15, 17.8),
  /** The muted line under a Settings row's label, and its value. */
  rowSub: role('ui', '400', 15, 19.6),
  /** A Narrator Voice's name on its tile. */
  voiceName: role('word', '900', 15, 15),
  /** What a Narrator Voice sounds like, under its name. */
  voiceDescription: role('ui', '500', 12, 12),
  /** The title of a row of the gestures hint sheet, «Вправо — знаю». */
  hintRowTitle: role('word', '900', 15, 17),
  /** A toast's message. */
  toast: withTextSize('number', role('ui', '600', 15, 20.4)),
  /**
   * The Streak in its pill: digits alone, so set in the UI family at the digit face's size,
   * not swapped in inside a word-family line, which lifted them off the mark's centre.
   */
  streak: withTextSize('number', role('ui', '800', 16, 19)),
  /** An onboarding step's text under its title. */
  stepText: role('ui', '400', 15, 21.6),
  /** The number on a Daily Goal tile of the onboarding. */
  goalNumber: withTextSize('number', role('word', '900', 26, 26)),
  /** The text of a Feed Notice's card, under its title. */
  noticeText: role('ui', '400', 15, 22),
  /** The label under a number of the Weekly Recap. */
  recapLabel: role('ui', '500', 12, 14),
  /** The title of a group of Game Modes, after its red mark. */
  groupTitle: role('word', '800', 12, 12, 1.5, 'uppercase'),
  /** The glyph on a Game Mode's tile. */
  modeGlyph: role('word', '900', 15, 15),
  /** A Game Mode's name in its row. */
  modeName: role('ui', '700', 15, 16.9),
  /** A Game Mode's line under its name. */
  modeLine: role('ui', '400', 15, 18.5),
  /** The Daily Crossword's name on its red card. */
  crosswordTitle: role('word', '900', 19, 20, 0, 'uppercase'),
  /** A screen's own action at the far end of its header, as the Daily Crossword's «Підказка». */
  headerAction: withTextSize('number', role('ui', '700', 15, 15)),
  /** How far today's Daily Crossword has come, on its red card. */
  crosswordState: role('word', '800', 12, 12, 1, 'uppercase'),
  /** The day under the Daily Crossword's name on its red card. */
  crosswordDay: role('ui', '600', 15, 19.6),
  /** A letter in a cell of the small grid on the Daily Crossword's red card. */
  crosswordMiniLetter: role('word', '800', 12, 14.2, 0, 'uppercase'),
  /** The label over a Round's prompt, and a Quick Question's title. */
  roundLabel: role('word', '800', 12, 12, 1.5, 'uppercase'),
  /** A Round's option on its tile when it is a sentence. */
  roundOptionSentence: role('ui', '600', 19, 24.6),
  /** How many Entries a Collection holds, under its name on its card. */
  collectionCardCount: role('ui', '600', 12, 12),
  /** A letter on a key of the Daily Crossword's keyboard. */
  crosswordKey: role('ui', '700', 15, 18, 0, 'uppercase'),
  /** The capitalised label over a group of controls or a card's section. */
  sectionLabel: role('word', '800', 12, 12, 1, 'uppercase'),
  /** How far a run of questions has come, such as «4 з 10» of the Rarity Test. */
  progressCount: withTextSize('number', role('ui', '600', 15, 15)),
  /** A Badge's date or progress under its mark on the Badges screen. */
  badgeProgress: role('ui', '500', 12, 14.2),
  /** The Level and the XP to the next name under the Profile's Levels row. */
  ladderLine: role('word', '700', 12, 14.2, 1.5, 'uppercase'),
  /** What the reader types in a field. */
  fieldText: role('ui', '500', 15, 18.8),
  /** The label over a field, and a small label of a form. */
  fieldLabel: role('ui', '600', 15, 19.3),
  /** What is wrong with a field's value, under it. */
  fieldProblem: role('ui', '600', 15, 19.6),
  /** The title of a screen that a Settings row opens, beside its back tile. */
  settingsSubTitle: withTextSize('number', role('word', '800', 19, 20.9)),
  /** A hint under a control: why it is off, or what was refused. */
  hint: role('ui', '400', 15, 22),
  /** The text of a small label chip, such as a Correction Type. */
  labelChip: withTextSize('number', role('ui', '700', 12, 14.6)),
  /** The line under an Entry's action row that says where the Entry is kept. */
  actionHint: role('ui', '600', 15, 18),
  /** The Dashboard's giant «?» behind the hero while it is closed. */
  dashboardQuestion: role('word', '900', 560, 560),
} as const satisfies Record<string, TypeRoleSpec>;

/**
 * The hard offset shadow under a pressed tile or button: no blur, the edge
 * colour straight below. Pressed, the tile drops by the difference, so its
 * bottom edge stays where it was.
 */
export const offsetShadow = {
  rest: { depth: 5 },
  pressed: { depth: 1, translateY: 4 },
  /** A key of an on-screen keyboard: a shallower edge, pressed down to the same thin one. */
  key: { depth: 3, translateY: 2 },
  /** A big card, as the Daily Crossword's: a deeper edge, pressed down to the same thin one. */
  card: { depth: 6, translateY: 5 },
} as const;

/** The edge colour of a tile's offset shadow: `accentEdge` under red, `tileEdge` under the rest. */
export function shadowEdge(colors: ColorTokens, onAccent: boolean): string {
  return onAccent ? colors.accentEdge : colors.tileEdge;
}

/** The halftone raster: ink dots of this radius on a square grid of this cell. */
export const halftone = { dot: 'rgba(20, 12, 10, 0.22)', radius: 1.1, cell: 6 } as const;

/** A wedge shape as polygon points, each `[x, y]` a fraction of the box. */
export type Wedge = readonly (readonly [number, number])[];

/** The design's wedge cuts. */
export const wedges = {
  /** A right edge narrower than the left: the toast. */
  wedge: [
    [0, 0],
    [1, 0.3],
    [1, 0.7],
    [0, 1],
  ],
  /** The logo's wedge at the top of the Feed: a right edge narrower than the left. */
  logo: [
    [0, 0],
    [1, 0.22],
    [1, 0.78],
    [0, 1],
  ],
  /** The ink «ЗНАЮ» wedge at a swiped card's left edge: its right edge narrower. */
  swipeKnown: [
    [0, 0],
    [1, 0.18],
    [1, 0.82],
    [0, 1],
  ],
  /** The light «НЕ ЗНАЮ» wedge at a swiped card's right edge: its left edge narrower. */
  swipeUnknown: [
    [0, 0.18],
    [1, 0],
    [1, 1],
    [0, 0.82],
  ],
  /** The Streak's mark in its pill: a cut gem, pointed at the top. */
  streak: [
    [0.5, 0.04],
    [0.875, 0.54],
    [0.667, 0.96],
    [0.333, 0.96],
    [0.125, 0.54],
    [0.375, 0.38],
  ],
  /** The plates of the Community Word card, cut unevenly: its name's, the Entry's and the readers'. */
  communityTitle: [
    [0, 0.08],
    [1, 0],
    [0.97, 1],
    [0.03, 0.92],
  ],
  communityPlate: [
    [0, 0.03],
    [1, 0],
    [0.985, 1],
    [0.015, 0.96],
  ],
  /** The two chevrons under the end-of-Cycle card, which point down to swipe on. */
  swipeOn: [
    [0, 0],
    [0.5, 0.333],
    [1, 0],
    [1, 0.267],
    [0.5, 0.6],
    [0, 0.267],
  ],
  swipeOnLower: [
    [0, 0.4],
    [0.5, 0.733],
    [1, 0.4],
    [1, 0.667],
    [0.5, 1],
    [0, 0.667],
  ],
  /** The check mark on a swiped card's «ЗНАЮ» wedge; drawn on the design's 26 × 22 box. */
  check: [
    [0, 12 / 22],
    [4 / 26, 8 / 22],
    [10 / 26, 14 / 22],
    [22 / 26, 0],
    [1, 4 / 22],
    [10 / 26, 1],
  ],
  /** The loader's wedge: a right edge narrower than the left, from the middle. */
  loader: [
    [0, 0],
    [1, 0.25],
    [1, 0.75],
    [0, 1],
  ],
  /** The answer banner of a Round (board «slogo game last»): the whole foot of the screen, its top rising to the right. */
  answerBanner: [
    [0, 0.18],
    [1, 0],
    [1, 1],
    [0, 1],
  ],
  /** A slanted band: the toast's mark. */
  band: [
    [0, 0],
    [1, 0.25],
    [1, 1],
    [0, 0.75],
  ],
  /** A bar slanted forward: the rule under a Word's Lemma and the mark over the selected tab of an Entry card (board p1). */
  slant: [
    [0.03, 0],
    [1, 0],
    [0.97, 1],
    [0, 1],
  ],
  /** A box with its bottom right corner cut up. */
  cut: [
    [0, 0],
    [1, 0],
    [1, 0.8],
    [0, 1],
  ],
  /** A band whose top rises to the right: the Share Card's footer. */
  rise: [
    [0, 0.3],
    [1, 0],
    [1, 1],
    [0, 1],
  ],
  /** A Life in the Round's header on the ground (board «slogo game last»): an upright hexagon. */
  lifeHex: [
    [0.5, 0],
    [1, 0.3],
    [1, 0.62],
    [0.5, 1],
    [0, 0.62],
    [0, 0.3],
  ],
  /** A shield, pointed at the bottom. */
  shield: [
    [0, 0],
    [1, 0],
    [1, 0.64],
    [0.5, 1],
    [0, 0.64],
  ],
  /** A hexagon lying on its side: the Streak Badges. */
  hexagon: [
    [0.25, 0.03],
    [0.75, 0.03],
    [1, 0.5],
    [0.75, 0.97],
    [0.25, 0.97],
    [0, 0.5],
  ],
  /** A box whose bottom edge falls to the left: the red panel on top of Entry details. */
  panel: [
    [0, 0],
    [1, 0],
    [1, 0.86],
    [0, 1],
  ],
  /** The Dashboard hero's red ground: its bottom edge falls to the left from 90% of the right edge. */
  dashboardHero: [
    [0, 0],
    [1, 0],
    [1, 0.9],
    [0, 1],
  ],
  /** A spark from the Mascot's megaphone in the Dashboard's hero: a diamond whose top and bottom stand left of centre (the board's `slLeaf`). */
  spark: [
    [0, 0.5],
    [0.45, 0],
    [1, 0.5],
    [0.45, 1],
  ],
  /** The slanted chevron at the end of a row of «Попередні слова» and of a settings row that opens a screen. */
  chevron: [
    [0, 0],
    [0.4, 0],
    [1, 0.5],
    [0.4, 1],
    [0, 1],
    [0.6, 0.5],
  ],
  /** A diamond standing on its point: the Level Badges. */
  diamond: [
    [0.5, 0],
    [1, 0.5],
    [0.5, 1],
    [0, 0.5],
  ],
} as const satisfies Record<string, Wedge>;

/** A cubic Bézier easing curve, as CSS `cubic-bezier(x1, y1, x2, y2)` takes it. */
export type Easing = readonly [number, number, number, number];

/** CSS `ease`, for the motions the design gives no curve. */
const ease: Easing = [0.25, 0.1, 0.25, 1];

/** How long a button waits for its request before it shows a spinner, in milliseconds. */
export const busySpinnerDelay = 300;

/** The design's motions: durations in milliseconds and their curves. */
export const motion = {
  press: { duration: 80, easing: ease },
  screen: { duration: 500, easing: [0.2, 0.8, 0.2, 1] },
  fly: { duration: 600, easing: [0.2, 0.9, 0.25, 1.15] },
  toast: { duration: 350, easing: [0.2, 0.9, 0.3, 1.1] },
  /** The design's `slToast` of board 09 (XSaved): the plate toast rises in 400 ms. */
  plateToast: { duration: 400, easing: [0.2, 0.9, 0.3, 1] },
  /** The design's `slToastD` (XSettings m6): the offline plate drops in from above in 400 ms. */
  offlinePlate: { duration: 400, easing: [0.2, 0.9, 0.3, 1.1] },
  /**
   * A Badge's stamp (XBadges «Штамп»), once, after a short wait: the hit,
   * about 0.7 s, then the rest, about 1.1 s. The frames carry their own
   * spring, so the time runs even.
   */
  badgeStamp: { duration: 1800, easing: [0, 0, 1, 1], delay: 150 },
  /** The Level ring fills to the reader's progress. */
  ring: { duration: 1100, easing: [0.2, 0.8, 0.2, 1] },
  /**
   * A sheet rises `overshoot.distance` points past its place in the first
   * `overshoot.share` of its slide (`slSheet`), then settles; a drag on its top
   * past `close.distance` points, or a downward flick of `close.velocity`
   * points per second whatever its length, closes it.
   */
  sheet: {
    duration: 450,
    easing: [0.2, 0.9, 0.3, 1],
    overshoot: { distance: 10, share: 0.72 },
    close: { distance: 96, velocity: 800 },
    /** How long the sheet takes to ease to a new height when what it shows changes. */
    resize: 300,
  },
  pop: { duration: 300, easing: ease },
  /** One beat of the loader's wedges, from short to tall and back. */
  loader: { duration: 800, easing: [0.42, 0, 0.58, 1] },
  /** The toggle's knob slides over and overshoots. */
  switch: { duration: 280, easing: [0.3, 1.9, 0.5, 1] },
  /** Rows rise this far into place, one after another. */
  cascade: { duration: 400, easing: ease, rise: 16 },
  /** The tab indicator stretching in under the tab it moves to. */
  tab: { duration: 300, easing: [0.3, 1.6, 0.5, 1] },
  /** The indicator shrinking away over the tab left: a curve past its end would draw it mirrored, a red sliver (owner, 27.12). */
  leaveTab: { duration: 200, easing: [0.4, 0, 0.2, 1] },
  /** The red band sweeping over a screen as it enters. */
  sweep: { duration: 500, easing: [0.6, 0, 0.3, 1] },
  /** The Mood check-in folds to today's line, or opens its chips again, and the new part rises in. */
  collapse: { duration: 250, easing: ease, rise: 8 },
  /**
   * «Нагору»: a long list glides back to its top, slow enough to read the rows
   * passing by, easing in and out; the button fades in and out with `pop`.
   */
  scrollToTop: { duration: 650, easing: [0.45, 0, 0.25, 1] },
  /** A row taken out of its list folds to nothing as it fades, and the rows under it close the gap. */
  foldRow: { duration: 200, easing: [0.4, 0, 0.2, 1] },
  /** A tile taken out of its grid shrinks to `resize` of its size as it fades. */
  shrinkTile: { duration: 220, easing: [0.4, 0, 0.2, 1], resize: 0.8 },
  /** The answer banner slides down under the screen's foot over the next Round, which has started (owner, 27.12). */
  sinkBanner: { duration: 200, easing: [0.4, 0, 0.2, 1] },
  /** The answer panel rises from the screen's foot in 280 ms (board 03, `slUp`). */
  answerPanel: { duration: 280, easing: [0.2, 0.9, 0.3, 1] },
  /** Under Reduce Motion the answer panel fades in at its place (board 03). */
  answerPanelFade: { duration: 150, easing: ease },
  /** Under Reduce Motion every motion is this one fade. */
  reduceMotion: { duration: 300, easing: ease },
} as const satisfies Record<
  string,
  {
    readonly duration: number;
    readonly easing: Easing;
    readonly rise?: number;
    readonly delay?: number;
    readonly overshoot?: { readonly distance: number; readonly share: number };
    readonly close?: { readonly distance: number; readonly velocity: number };
    readonly resize?: number;
  }
>;

/**
 * A screen's entrance (the design's `slScr` and `slSweep`), in fractions of
 * the screen's width: the screen slides in by `shift` points while its
 * slanted left edge, `slant` wider at the bottom than at the top, wipes from
 * the right edge `travel` across; a red band of `band.width` sweeps over it,
 * slanted by `band.skewX`, from `band.from` to `band.to` of its own width.
 * Both the wipe and the slide start `start` of their way in, so the first frame
 * drawn, which the new screen's mount can hold for a few frames, already shows
 * the top right of the screen and never the bare background (owner pass 08.12).
 */
export const screenEnter = {
  start: 0.2,
  shift: 30,
  slant: 0.25,
  travel: 1.4,
  band: { width: 0.45, skewX: '-18deg', from: -1.7, to: 2.8 },
} as const;

/** The Mascot's width in points; its height follows the Edition's vector. */
export const mascotWidth = 130;

/**
 * Where the Mascot's figure stands at one point of its motion: `at` from 0 to
 * 1 through the cycle, a shift in points, a turn in degrees and a scale. What
 * a frame leaves out stays at rest.
 */
export interface MascotFrame {
  readonly at: number;
  readonly y?: number;
  readonly rotate?: number;
  readonly scaleX?: number;
  readonly scaleY?: number;
}

/**
 * The Mascot's motion in each state, from the design's keyframes (`rpBob`,
 * `rpBreath`, `rpShout`, `rpHop`, `rpPop`, `rpSquish`, `rpSway`), turning
 * about 30% across and 60% down the figure. As in CSS, `easing` eases each
 * step from one frame to the next, not the whole cycle. `loop` repeats, `alternate` goes
 * back and forth, `once` plays and holds its end. The hat-off state is still,
 * and under Reduce Motion every state is the one fade of `motion.reduceMotion`.
 */
export const mascotMotion = {
  waits: {
    duration: 2400,
    repeat: 'loop',
    easing: [0.42, 0, 0.58, 1],
    frames: [{ at: 0 }, { at: 0.5, y: -5 }, { at: 1 }],
  },
  sleeps: {
    duration: 3000,
    repeat: 'loop',
    easing: [0.42, 0, 0.58, 1],
    frames: [{ at: 0 }, { at: 0.5, scaleX: 1.04, scaleY: 0.97 }, { at: 1 }],
  },
  shouts: {
    duration: 320,
    repeat: 'alternate',
    easing: [0.42, 0, 0.58, 1],
    frames: [{ at: 0 }, { at: 1, scaleX: 1.07, scaleY: 1.07, rotate: -3 }],
  },
  happy: {
    duration: 800,
    repeat: 'loop',
    easing: ease,
    frames: [{ at: 0 }, { at: 0.4, y: -12, rotate: -4 }, { at: 1 }],
  },
  celebrates: {
    duration: 550,
    repeat: 'loop',
    easing: ease,
    frames: [{ at: 0 }, { at: 0.4, y: -12, rotate: -4 }, { at: 1 }],
  },
  surprised: {
    duration: 450,
    repeat: 'once',
    easing: ease,
    frames: [
      { at: 0, scaleX: 0.7, scaleY: 0.7 },
      { at: 0.6, scaleX: 1.15, scaleY: 1.15 },
      { at: 1 },
    ],
  },
  cringes: {
    duration: 500,
    repeat: 'once',
    easing: ease,
    frames: [{ at: 0 }, { at: 0.4, scaleX: 0.86, scaleY: 1.08 }, { at: 1, scaleX: 0.94 }],
  },
  sad: {
    duration: 3200,
    repeat: 'loop',
    easing: [0.42, 0, 0.58, 1],
    frames: [{ at: 0 }, { at: 0.5, rotate: 3 }, { at: 1 }],
  },
  hatOff: undefined,
} as const satisfies Record<
  MascotState,
  | {
      readonly duration: number;
      readonly repeat: 'loop' | 'alternate' | 'once';
      readonly easing: Easing;
      readonly frames: readonly MascotFrame[];
    }
  | undefined
>;

/**
 * How the rays of a shouting or celebrating Mascot flicker (`rpRay` in
 * `Rupor.dc.html`): down to a quarter and back in `duration`, each half in two
 * steps (`steps(2)`), so a cycle holds these four opacities in equal parts.
 */
export const mascotRayFlicker = { duration: 450, opacities: [1, 0.625, 0.25, 0.625] } as const;

/**
 * How the Core poses the Mascot's parts in some states: the turn of the whole
 * figure about the Edition's pivot, in degrees, and how far the hat drops.
 */
export const mascotPose = { sadTurn: 14, hatOffTurn: 26, cringeHatDrop: 4 } as const;

/**
 * How each mark of a sleeping Mascot drifts (`rpZ` in `Rupor.dc.html`): in a
 * `duration` cycle it fades in to the middle and out again, each half eased,
 * while it rises from `from` to `to` in the vector's units; the n-th mark
 * starts `delays[n]` late and stands still until then, as the design's does.
 */
export const mascotSleepMarks = {
  duration: 2400,
  delays: [0, 800],
  easing: ease,
  from: { x: 0, y: 6 },
  to: { x: 6, y: -8 },
} as const;

/**
 * How far, in the vector's units, the Mascot's parts may reach past its frame
 * without being cut, as the design's `overflow:visible` lets them: confetti,
 * a tall holiday hat, a star on a stick.
 */
export const mascotBleed = 24;

/** A `#RRGGBB` colour at the given opacity; any other colour as it is. */
export function withAlpha(color: string, alpha: number): string {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (hex === null) return color;
  const [r, g, b] = hex.slice(1).map((pair) => parseInt(pair, 16));
  return `rgba(${String(r)}, ${String(g)}, ${String(b)}, ${String(alpha)})`;
}

/** The scrim behind a bottom sheet, from the design: the key ink at 55% in both Themes. */
export const scrim = 'rgba(20, 12, 10, 0.55)';

/** The 4-pt spacing grid. */
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32 } as const;

/**
 * The Word card's type sizes at each step of the three-step text size ladder,
 * before the OS text size: «Як у системі» at the base step, the
 * hero word and the reading text at their base size, «Більший» and
 * «Найбільший» at 1.15 and 1.3 times it. The OS text size scales
 * them within `fontScaleCap.text`.
 */
export const textSizeSteps: Readonly<
  Record<
    TextSize,
    { readonly lemma: number; readonly definition: number; readonly example: number }
  >
> = {
  system: { lemma: 44, definition: 19, example: 17 },
  larger: { lemma: 51, definition: 22, example: 20 },
  largest: { lemma: 57, definition: 25, example: 22 },
};

/**
 * The Word card's line heights, as multiples of the type size: the Lemma's
 * leaves room above the glyphs so the Stress mark over a capital or tall
 * vowel isn't clipped; the Definition and the Example take the body's.
 */
export const wordLineHeight = { lemma: 1.3, body: 1.5 } as const;

/** Below this window width the cards take the design's compact iPhone SE layout. */
export const compactWidth = 390;

/** Vertical padding of a row in a list, off the 4-pt grid (the design's 14); also the space under a screen's header or over its list. */
export const rowPadding = 14;

/** The gap between the blocks of a Word card, a result or an empty state, off the 4-pt grid (the design's 18). */
export const blockGap = 18;

/**
 * A meaning's tile in a quiz of three meanings, Yesterday's (board f5) and
 * the Due Quiz's (board 09): its height, radius, padding, gap and border,
 * the check and the cross, the opacity of a faded one, the pop of the right
 * one (from, peak and when it peaks) and the sink and shake of a wrong pick.
 */
export const quizOption = {
  height: 50,
  radius: 14,
  padding: 16,
  /** The room above and below a meaning, so a long one wrapped on lines clears the tile's edges. */
  paddingVertical: 12,
  gap: 10,
  border: 1,
  check: { width: 16, height: 14 },
  cross: 13,
  dimmedOpacity: 0.5,
  /**
   * The right meaning's pop once picked, Yesterday's: it eases down to `from` of its size by
   * `dipAt` of `duration` (at once, here), up to `peak` by `peakAt`, then back. The Due Quiz pops
   * by its own, slighter `dueQuiz.pop`.
   */
  pop: { duration: 350, from: 0.6, peak: 1.12, dipAt: 0, peakAt: 0.6 },
  wrong: { sink: 3, shake: [-8, 7, -4, 3, 0], duration: 400 },
} as const;

/**
 * The empty state (board 09): the Mascot's width, the gap between its blocks,
 * and the space over and under it in the list's room, more under so it sits
 * a little above the middle.
 */
export const emptyState = {
  mascotWidth: 140,
  gap: 16,
  paddingTop: 40,
  paddingBottom: 120,
} as const;

/** The text size scale above which a row puts its value, button or switch under its label, so no word breaks. */
export const STACK_AT_FONT_SCALE = 1.3;

/** The width of a tile of the Dashboard's Correction Types rail, so two and a part show on a phone. */
export const railTileWidth = 152;

/** The smallest side of anything the user taps. */
export const minTouchTarget = 44;

/** How much a button that takes no press is dimmed. */
export const disabledOpacity = 0.5;

/** The opacity a pressed tile fades to where its face does not sink: under Reduce Motion, or with no edge. */
export const pressedFade = 0.7;

/** The heights of a button's face: the boards' 62 pt main button, the share sheet's 54 pt one (board 15 Б) and as tall a one under the covers of «До колекції» (board 14B), the answer panel's 50 pt one (board 03), a 48 pt one on a card (the Due Quiz's «ПОЧАТИ»), and a small one as tall as a tap area. */
export const buttonHeight = {
  large: 62,
  share: 54,
  covers: 54,
  panel: 50,
  medium: 48,
  small: 44,
} as const;

/** The room at each side of a button's label: a narrower one on the answer panel (board 03). */
export const buttonSide = {
  large: 20,
  share: 14,
  covers: 14,
  panel: 18,
  medium: 20,
  small: 20,
} as const satisfies Record<keyof typeof buttonHeight, number>;

/** The main button's height inside a sheet, a little lower than on a screen. */
export const buttonHeightInSheet = 60;

/** The side of the icon before a button's label. */
export const buttonIcon = 16;

/** The side of the design's square icon button, and of the icon inside it. */
export const iconButton = { side: 44, icon: 20 } as const;

/** The text on a filled option of the Game and on a destructive swipe action, white in both Themes. */
export const onFill = '#FFFFFF';

/** The colour of a shadow, black in both Themes. */
export const shadowColor = '#000000';
