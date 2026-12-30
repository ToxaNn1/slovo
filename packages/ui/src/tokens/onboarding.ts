import { role, withTextSize, type TypeRoleSpec } from './type-role';

/** The tokens of the splash and onboarding. */

import type { Easing } from './base';

/** One keyframe of a splash track: where it falls in the cut (0 to 1), and its value there. */
export type SplashStop = readonly [at: number, value: number];

/** CSS `ease-out`, the design's curve for the tagline and the shout lines. */
const easeOut: Easing = [0, 0, 0.58, 1];

/**
 * The splash cut of the design (`XSplash.dc.html`), on its 390 × 844 frame,
 * which the splash scales to fit the screen around its middle. On the Theme's
 * background the red wedge unfolds with a spring, the S is drawn as a stroke,
 * the wordmark's letters pop up one after another, the tagline rises, the
 * Mascot jumps in and shouts, everything fades and a red wedge wipes the
 * screen; then the app takes over. The cut plays once, whole, in `duration`,
 * on every launch: one turn of the board's loop. Every track is a list
 * of keyframes over the cut, eased segment by segment as CSS eases them, and
 * holds its first value before its first stop and its last after its last.
 * Under Reduce Motion nothing moves: the splash holds the cut's `still` frame,
 * without the wipe, for `reduceMotionHold`.
 */
export const splashMotion = {
  frame: { width: 390, height: 844 },
  duration: 4200,
  reduceMotionHold: 800,
  /** The frame the splash holds under Reduce Motion: every piece in place, the wipe not yet in. */
  still: 0.86,
  /** The mark, a red wedge with the cream S, on a 100 × 100 box drawn `size` wide. */
  logo: {
    top: 216,
    size: 200,
    easing: [0.3, 1, 0.4, 1],
    opacity: [
      [0.05, 0],
      [0.09, 1],
      [0.88, 1],
      [0.92, 0],
    ],
    scale: [
      [0.05, 0.7],
      [0.2, 1.04],
      [0.26, 1],
      [0.38, 1],
      [0.41, 1.07],
      [0.45, 1],
    ],
    turn: [
      [0.05, -10],
      [0.2, 2],
      [0.26, 0],
    ],
  },
  /** The wedge unfolds from its left edge, `originX` of the box, with a spring. */
  wedge: {
    points: '10,27 90,9 90,91 10,73',
    originX: 10,
    easing: [0.7, 0, 0.2, 1],
    scaleX: [
      [0.06, 0],
      [0.18, 1.08],
      [0.24, 1],
    ],
  },
  /** The S, drawn as a stroke along its dash. */
  s: {
    path: 'M65.5,40 C65.5,33.5 59.5,30.5 52.5,30.5 C45.5,30.5 40,33.5 40,39.5 C40,46 47,47.2 53,48.8 C59.5,50.5 66,52.5 66,59.8 C66,66.5 60,69.5 52.5,69.5 C44.5,69.5 39,66.2 39,59.5',
    stroke: 11.5,
    dash: 150,
    easing: [0.5, 0, 0.3, 1],
    offset: [
      [0.2, 150],
      [0.38, 0],
    ],
  },
  /** Each letter pops up from under its row, `stagger` of the cut after the one before. */
  letters: {
    top: 450,
    /** The row's room above and below the letters, inside its clip. */
    pad: 4,
    stagger: 0.07 / 4.2,
    easing: [0.2, 0.9, 0.3, 1.2],
    /** How far under its place a letter is, as a share of its own height. */
    rise: [
      [0.38, 1.05],
      [0.47, -0.06],
      [0.51, 0],
    ],
    opacity: [
      [0.88, 1],
      [0.92, 0],
    ],
  },
  tagline: {
    top: 534,
    easing: easeOut,
    opacity: [
      [0.52, 0],
      [0.6, 1],
      [0.88, 1],
      [0.92, 0],
    ],
    rise: [
      [0.52, 12],
      [0.6, 0],
    ],
  },
  /** The Mascot jumps in from under the screen in its `box`, lands, squashes and stands. */
  mascot: {
    left: 96,
    bottom: 60,
    box: 200,
    width: 150,
    easing: [0.3, 1, 0.4, 1],
    rise: [
      [0.56, 220],
      [0.66, -14],
      [0.71, 0],
    ],
    turn: [
      [0.56, 12],
      [0.66, -5],
      [0.71, 0],
    ],
    scaleX: [
      [0.66, 1],
      [0.71, 1.08],
      [0.75, 0.95],
      [0.79, 1],
    ],
    scaleY: [
      [0.66, 1],
      [0.71, 0.9],
      [0.75, 1.06],
      [0.79, 1],
    ],
    opacity: [
      [0.88, 1],
      [0.92, 0],
    ],
  },
  /** The shout lines beside the Mascot, on their 46 × 70 box, popping out from its left edge. */
  shout: {
    width: 46,
    height: 70,
    right: -6,
    top: 6,
    red: ['4,14 40,2 36,12', '4,56 36,58 40,68'],
    ink: '6,35 44,33 42,41 6,39',
    easing: easeOut,
    opacity: [
      [0.73, 0],
      [0.76, 1],
      [0.86, 1],
      [0.89, 0],
    ],
    scale: [
      [0.73, 0.4],
      [0.76, 1.1],
      [0.8, 1],
    ],
  },
  /** The red wedge that wipes the screen: its left edge and width as shares of the screen's, its moves as shares of its own width. */
  wipe: {
    left: -0.3,
    width: 1.6,
    bleed: 40,
    skew: -14,
    easing: [0.7, 0, 0.3, 1],
    x: [
      [0.85, -1.3],
      [0.93, 0],
      [1, 1.3],
    ],
  },
} as const;

/** The sample notification of the onboarding: its app icon (side and corner radius) and the gap between its lines. */
export const sampleNotification = { iconSize: 38, iconRadius: 9, lineGap: 2 } as const;

/**
 * An onboarding step of the design (`isOb` in `SlovoApp.dc.html`): the red
 * halftone top cut by `wedges.cut`, its shout word turned and flown in from
 * the left, the on-red Mascot, the skewed step dots and the Daily Goal tiles.
 */
export const onboardingLayout = {
  heroHeight: 440,
  /**
   * The room the board leaves under its red top for a step's content and
   * buttons, home indicator aside (844 − 34 − 440): on a shorter phone the red
   * top and its art are drawn smaller to keep it.
   */
  contentRoom: 370,
  /**
   * The shortest the red top gets so a tall step (the first Word's card)
   * shows its content: it still holds «Пропустити», the shout word and the Mascot.
   */
  minHeroHeight: 260,
  /**
   * A window under `below` points tall (iPhone SE, 667): the red top may get
   * as short as `minHeroHeight`, a step's buttons start `top` under the
   * question, sit `gap` apart and keep `bottom` under them, where no home
   * indicator is, so «Рівень» shows its five answers and «Пізніше» whole,
   * clear of the screen's edge (app pass 06.12, 07.12). A step with more than
   * `columnMost` answers («Звідки?», eight) sets them two to a row, so they
   * and «Пізніше» show whole under the question, unscrolled (app pass 08.12).
   */
  short: { below: 700, minHeroHeight: 192, top: 6, gap: 8, bottom: 24, columnMost: 5 },
  /**
   * A window under `below` points tall (a 360 × 640 Android phone) sets a
   * step's title at `scale` of its size: «Рівень» takes two lines, not three,
   * and its five answers and «Пізніше» stand clear of the navigation bar.
   */
  smallTitle: { below: 660, scale: 0.82 },
  /**
   * The least room a step's dots and question keep between the red top and
   * its pinned buttons: with less (a small phone at the largest text sizes)
   * the buttons go into the scroll under the question instead.
   */
  minContentRoom: 160,
  /** How far from the side a step starts when it slides in. */
  slideDistance: 40,
  /** How opaque it is there: from clear, an empty screen stood for a frame between two steps (27.12). */
  slideOpacity: 0.4,
  /**
   * How the red top goes from the step before's height to its own, and the
   * Mascot with it (`transition: height .4s` and `top .4s` of the board).
   */
  heroResize: { duration: 400, easing: [0.2, 0.8, 0.2, 1] },
  /**
   * Where the shout word sits on the red top, its turn in degrees, and where
   * it flies in from. Inset by the boards' side, as their glyphs' own bearing
   * puts it there, so its turned left end is never cut by the screen's edge.
   */
  shout: { left: 24, top: 96, turn: -8, flyFrom: -120 },
  /**
   * The Mascot's corner, less its own padding, and its figure's width; a
   * shout word lowered beside it ends `clear` before it, at the board's size,
   * so its last letter never meets the horn (app pass 08.12, №28).
   */
  mascot: { right: 10, top: 270, width: 140, clear: 24 },
  /**
   * The step dots; the current one, wider, fills from left to right in
   * `fill` ms as its step opens (app pass 07.12).
   */
  dot: { height: 8, width: 14, currentWidth: 34, gap: 6, skew: '-20deg', fill: 250 },
  side: 24,
  contentTop: 6,
  gap: 14,
  /** The room under a step's buttons to the screen's bottom edge, the home indicator in it. */
  bottom: 40,
  goalTile: { height: 78, gap: 10, radius: 16, lineGap: 2 },
  /** «ТРИМАЙ!», the first Word's step: its red band is cut by a wedge `cut` points deep. */
  intro: { cut: 24 },
} as const;

/** The Rarity Test's bars and result (board 11, screens 92–93). */
export const rarityTestLayout = {
  /**
   * The bar of one segment per Word over the question, and the extra room over
   * it, so it never reads as one bar with the onboarding's step dots.
   */
  progressBar: { height: 6, gap: 4, marginTop: 14 },
  /** The five rarity bars of the result, lit up to the Rarity Range. */
  rarityBars: { height: 16, gap: 6 },
  /** How skewed every segment is. */
  skew: '-20deg',
  /**
   * The asked Word's size on a narrow phone (iPhone SE), as a share of
   * `heroLemma`: «засмáга» at full size ran to the screen's right edge (app pass 06.12).
   */
  compactLemma: 0.82,
  /** The result's card: its corners and the room around its content, a step roomier than XSettings t7 (owner). */
  resultCard: { radius: 24, paddingVertical: 32, paddingHorizontal: 24, gap: 18 },
  /** How wide the result's line and bars run beside the big number. */
  resultWidth: 220,
  /** The room the line and bars leave at the card's right for the big number, on a narrow card. */
  numberRoom: 96,
  /** How wide the note under the bars runs. */
  noteWidth: 240,
  /** Where the big number sits, off the card's top right corner, which cuts it. */
  number: { right: -14, top: -40 },
  /**
   * The test's motion (app pass 07.12): an answered Word slides out sideways
   * and the next rises in, in `swap` ms, and the buttons take no tap until it
   * has, so a quick second tap never answers a Word not yet seen; the result's
   * bars light one after another, `barStagger` ms apart, each in `barLight` ms.
   */
  motion: { swap: 220, barStagger: 60, barLight: 200 },
} as const;

/**
 * «ГОЛОС», the onboarding's Narrator Voice step (design `XObVoice`): one card
 * of voice rows, each with its play mark, which turns into swinging bars while
 * the voice reads and the sample Word's syllables light up in turn. On a short
 * screen (under `compactBelow` high, the iPhone SE) the rows and marks are the
 * board's smaller ones; a card that still does not fit scrolls inside itself.
 */
export const onboardingVoiceLayout = {
  compactBelow: 700,
  card: { radius: 18, edge: 4 },
  row: {
    height: 62,
    compactHeight: 54,
    paddingLeft: 16,
    paddingRight: 10,
    paddingVertical: 8,
    gap: 12,
    lineGap: 5,
  },
  mark: { size: 42, compactSize: 38, radius: 12, glyph: 16 },
  bars: { count: 4, width: 3, height: 16, gap: 3, rest: 0.3, half: 350, stagger: 120 },
  /** How faded a pressed row is, and the line under a voice's name. */
  pressedOpacity: 0.85,
  descriptionOpacity: 0.8,
  /** The ink's alpha on the chosen row's mark while the sample cannot sound. */
  silent: { fill: 0.16, glyph: 0.45 },
  /** A syllable lights up for `lit` ms, `step` ms after the one before, once every `cycle` ms. */
  syllable: { cycle: 1800, step: 320, rise: 144, lit: 108 },
} as const;

/** The type roles only this area's screens set text in (`typeRoles` joins them). */
export const onboardingTypeRoles = {
  /** `meta` whose text grows up to the number cap with the phone's text size. */
  onboardingMeta: withTextSize('number', role('ui', '500', 15, 19.6)),
  /** The word an onboarding step shouts on its red top. */
  stepShout: withTextSize('fixed', role('word', '900', 168, 151, -8)),
  /** An onboarding step's title. */
  stepTitle: withTextSize('number', role('word', '800', 26, 28.8, -0.5)),
  /** The unit under a Daily Goal tile's number. */
  goalUnit: role('ui', '600', 12, 12),
  /** `Lemma, hero`: the onboarding welcome's Lemma. */
  heroLemma: withTextSize('number', role('word', '900', 76, 76)),
  /** The Rarity Range's big number behind the Rarity Test's result (board 11, screen 93). */
  rarityTestNumber: withTextSize('number', role('word', '900', 200, 200)),
  /** The line over the Rarity Test's result, «Твоя рідкість — до {n}…» (XSettings t7). */
  rarityTestResult: withTextSize('number', role('word', '900', 30, 31.5)),
  /** The note under the Rarity Test result's bars, «{known} з {total} слів знайомі…». */
  rarityTestNote: role('ui', '400', 17, 22),
  /** A quiet text button of the onboarding, such as «Пропустити» and «Пізніше». */
  quietAction: withTextSize('number', role('ui', '700', 15, 18.2)),
  /** A letter of the wordmark popping up on the splash, on its 390-wide frame; the splash scales it. */
  splashLetter: withTextSize('fixed', role('word', '900', 58, 58, -2)),
  /** The tagline under the splash's wordmark, on its 390-wide frame; the splash scales it. */
  splashTagline: withTextSize('fixed', role('ui', '500', 19, 19)),
  /** `progressCount` whose text grows up to the text cap with the phone's text size. */
  rarityTestCount: role('ui', '600', 15, 15),
  /** The hero Word's Definition under its Lemma on the onboarding welcome. */
  heroDefinition: role('word', '500', 19, 25),
} as const satisfies Record<string, TypeRoleSpec>;
