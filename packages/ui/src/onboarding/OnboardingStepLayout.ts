import { minTouchTarget, onboardingLayout } from '../tokens';

const { shout: shoutAt, intro } = onboardingLayout;

/** Where a step's art sits: its width and scale from the board's size, and its shout word's top. */
export interface OnboardingStepArtPlace {
  artWidth: number;
  scale: number;
  shoutTop: number;
  top?: number;
}

/**
 * Where the shout word sits on art `artWidth` wide: the board's place, or
 * lower so its turned right end stays under «Пропустити», whose row ends
 * `skipBottom` below the art's top (with the room the capitals' marks take
 * over the word's line), both at the board's size.
 */
function shoutTopIn(artWidth: number, skipBottom: number): number {
  'worklet';
  // Turned about its middle, the word's right end rises by half its width times the turn's sine.
  const shoutWidth = artWidth - shoutAt.left - onboardingLayout.side;
  const rise = (shoutWidth / 2) * Math.abs(Math.sin((shoutAt.turn * Math.PI) / 180));
  return Math.max(shoutAt.top, skipBottom + rise);
}

/**
 * The red top on a screen `width` × `height`: as tall as the board draws it,
 * or shorter so the content keeps the board's room, and shorter still, down
 * to the shortest top that holds its art, so a step's `content` shows whole
 * above its `footer` (the rest scrolls), with its art (the shout
 * word and the Mascot) drawn at the board's size over `artWidth` and scaled
 * by `scale`. The shout word sits low enough that its turned right end, with
 * the capitals' marks over its line (`shoutRoom`), stays under «Пропустити»,
 * whose row ends at `skipBottom`.
 */
export function onboardingHero({
  width,
  height,
  bottom,
  skipBottom,
  shoutRoom,
  content,
  footer,
  minHeight = onboardingLayout.minHeroHeight,
}: {
  width: number;
  height: number;
  bottom: number;
  skipBottom: number;
  shoutRoom: number;
  content: number;
  footer: number;
  /** The shortest it gets: the board's least, or a short window's. */
  minHeight?: number;
}): { height: number; scale: number; artWidth: number; shoutTop: number } {
  const heroHeight = Math.min(
    onboardingLayout.heroHeight,
    height - bottom - onboardingLayout.contentRoom,
    Math.max(minHeight, height - bottom - footer - content),
  );
  return { height: heroHeight, ...artPlaceOn(heroHeight, { width, skipBottom, shoutRoom }) };
}

/**
 * The art's place on a red top `heroHeight` tall: drawn at the board's size
 * over `artWidth` and scaled by `scale`, its shout word at `shoutTop`. A worklet,
 * so a red top on its way to its height carries its art along.
 */
export function artPlaceOn(
  heroHeight: number,
  { width, skipBottom, shoutRoom }: { width: number; skipBottom: number; shoutRoom: number },
): { scale: number; artWidth: number; shoutTop: number } {
  'worklet';
  const scale = heroHeight / onboardingLayout.heroHeight;
  const artWidth = width / scale;
  return { scale, artWidth, shoutTop: shoutTopIn(artWidth, skipBottom / scale + shoutRoom) };
}

/** How far the shout word's line ends from the art's right edge: beside the Mascot, or the board's side. */
export function shoutEndInset(besideMascot: boolean): number {
  'worklet';
  const { mascot } = onboardingLayout;
  return besideMascot ? mascot.right + mascot.width + mascot.clear : onboardingLayout.side;
}

/** How the art laid out once follows its red top on the way to a height: by transforms alone. */
export interface OnboardingArtFollow {
  /** The Mascot's shift sideways, which keeps it at the screen's right edge. */
  mascotX: number;
  /** The shout word's shift and scale about its middle, which put it where it is drawn now. */
  shoutX: number;
  shoutY: number;
  shoutScale: number;
}

/**
 * The art laid out once at `laid` (its width and its shout word's top), drawn
 * on a red top `heroHeight` tall: where today's art would put the Mascot and
 * the shout word's line at that height, reached by translating and scaling
 * them. The shout word's line, `shoutHeight` tall and ending `inset` before the
 * art's right edge, is scaled to the width that height gives it, so a layout
 * width never moves under the word while the red top moves: a word fitted to
 * one width and laid out on a narrower one broke in two (owner's video, 26.12).
 */
export function artFollowOn(
  heroHeight: number,
  {
    width,
    skipBottom,
    shoutRoom,
    laid,
    inset,
    shoutHeight,
  }: {
    width: number;
    skipBottom: number;
    shoutRoom: number;
    laid: { artWidth: number; shoutTop: number };
    inset: number;
    shoutHeight: number;
  },
): OnboardingArtFollow {
  'worklet';
  const now = artPlaceOn(heroHeight, { width, skipBottom, shoutRoom });
  const laidLine = laid.artWidth - shoutAt.left - inset;
  const line = now.artWidth - shoutAt.left - inset;
  const shoutScale = line / laidLine;
  return {
    mascotX: now.artWidth - laid.artWidth,
    // Scaled about its middle, the line keeps its left end where it is laid out.
    shoutX: (line - laidLine) / 2,
    shoutY: now.shoutTop - laid.shoutTop + ((shoutScale - 1) * shoutHeight) / 2,
    shoutScale,
  };
}

/**
 * The first Word's red top: a band that holds «Пропустити» over the wedge's
 * cut, `intro.cut` points deep, with no art (owner, 15.12).
 */
export function introBand({ top }: { top: number }) {
  const height = top + minTouchTarget + intro.cut;
  return {
    height,
    points: [
      [0, 0],
      [1, 0],
      [1, 1 - intro.cut / height],
      [0, 1],
    ] as const,
  };
}
