import { minTouchTarget, onboardingLayout } from '../tokens';

const { shout: shoutAt, intro, dot } = onboardingLayout;

/** Where a step's art sits: its width and scale from the board's size, and its shout word's top. */
export interface OnboardingStepArtPlace {
  artWidth: number;
  scale: number;
  shoutTop: number;
  top?: number;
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
  const scale = heroHeight / onboardingLayout.heroHeight;
  const artWidth = width / scale;
  return {
    height: heroHeight,
    scale,
    artWidth,
    shoutTop: shoutTopIn(artWidth, skipBottom / scale + shoutRoom),
  };
}

/**
 * Where the shout word sits on art `artWidth` wide: the board's place, or
 * lower so its turned right end stays under «Пропустити», whose row ends
 * `skipBottom` below the art's top (with the room the capitals' marks take
 * over the word's line), both at the board's size.
 */
function shoutTopIn(artWidth: number, skipBottom: number): number {
  // Turned about its middle, the word's right end rises by half its width times the turn's sine.
  const shoutWidth = artWidth - shoutAt.left - onboardingLayout.side;
  const rise = (shoutWidth / 2) * Math.abs(Math.sin((shoutAt.turn * Math.PI) / 180));
  return Math.max(shoutAt.top, skipBottom + rise);
}

/**
 * The first Word's red top over the whole screen, `width` × `height`, down to
 * the step's dots, which stay in sight: how tall it is, the band it gives way
 * to at the top, which holds «Пропустити» over the wedge's cut, how far it
 * travels up, and its art at the board's size or smaller, in its middle.
 */
export function introCover({
  width,
  height,
  top,
  bottom,
  shoutRoom,
}: {
  width: number;
  height: number;
  top: number;
  bottom: number;
  shoutRoom: number;
}) {
  const skipBottom = top + minTouchTarget;
  const band = skipBottom + intro.cut;
  const dotsRoom =
    onboardingLayout.contentTop + dot.height + Math.max(bottom, onboardingLayout.bottom);
  const cover = Math.max(band, height - dotsRoom);
  const scale = Math.min(1, cover / onboardingLayout.heroHeight);
  const artWidth = width / scale;
  const artTop = (cover - onboardingLayout.heroHeight * scale) / 2;
  return {
    cover,
    band,
    travel: cover - band,
    scale,
    artWidth,
    artTop,
    shoutTop: shoutTopIn(artWidth, (skipBottom - artTop) / scale + shoutRoom),
    // The board's cut, its depth kept at `intro.cut` points however tall the red is.
    points: [
      [0, 0],
      [1, 0],
      [1, 1 - intro.cut / cover],
      [0, 1],
    ] as const,
  };
}
