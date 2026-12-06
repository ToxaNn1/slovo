import { crossingCrosswordLayout, crosswordLayout, fontScaleCap, roleSize } from '../tokens';

/**
 * How a white cell of the crossing Daily Crossword draws its ink: its letter,
 * a graphic sized by the cell alone, and its number, which grows with the text
 * size up to its cap. Pure, so the grid and its tests share one geometry.
 */

/** Where a cell's number box starts, inside the face's border: a corner, or the top's middle. */
export type NumberPlace =
  | { readonly kind: 'corner'; readonly left: number; readonly top: number }
  | { readonly kind: 'middle'; readonly top: number };

/** A cell's number place and how far its letter moves down under it. */
export interface CellInk {
  readonly number: NumberPlace;
  readonly letterDrop: number;
}

/**
 * A cell number's size in a white cell of `side`: the board's, scaled with
 * the cell, but never under `least` points (its line as tall as its size).
 */
export function cellNumberSize(side: number, least = 0): { fontSize: number; lineHeight: number } {
  const ratio = side / crossingCrosswordLayout.cell;
  const { fontSize, lineHeight } = roleSize('crosswordCellNumber');
  const grow = Math.max(1, least / (fontSize * ratio));
  return { fontSize: fontSize * ratio * grow, lineHeight: lineHeight * ratio * grow };
}

/** How many steps the search for the largest letter takes: well under a tenth of a point. */
const FIT_STEPS = 16;

/**
 * The letter size every white cell of `side` draws at: the board's, scaled
 * with the cell, or less when the widest capital of the word face would not
 * fit inside the selected cell's ring (corners of `radius`) together with a
 * number of `digits` (the grid's longest) at text size `fontScale`. It never
 * grows with the text size: the letter is a graphic. One size for the whole
 * grid, so selecting a cell never changes its letter.
 */
export function cellLetterSize(
  side: number,
  fontScale: number,
  digits: number,
  radius: number,
  /**
   * The least size of the cell's number, as `cellNumberSize` takes it; a
   * number with one keeps to its corner and the letter shrinks under it.
   */
  numberLeast = 0,
): number {
  const board = roleSize('crosswordCellLetter').fontSize * (side / crossingCrosswordLayout.cell);
  const { ring } = crosswordLayout;
  const fits = (size: number) =>
    layOut(side, size, fontScale, digits, ring, radius, numberLeast).fits;
  if (fits(board)) return board;
  let low = 0;
  let high = board;
  for (let step = 0; step < FIT_STEPS; step += 1) {
    const middle = (low + high) / 2;
    if (fits(middle)) low = middle;
    else high = middle;
  }
  return low;
}

/**
 * Where a white cell of `side` draws its number of `digits` (0 for none) and
 * how far its letter of `letterSize` moves down. The number keeps the board's
 * corner, scaled with the cell, and the letter keeps the middle unless the
 * number, larger with the text size, would reach its capital's top; then the
 * letter moves down under the number. On the selected cell (`ring` wide, its
 * face's corners of `radius`) the number stays inside the ring: in the corner
 * when the letter still fits there, else in the middle of the top, where a
 * shrunk, round cell has the most room above its letter. The place is inside
 * the face's border, so the ring is taken off.
 */
export function cellInk(
  side: number,
  letterSize: number,
  fontScale: number,
  digits: number,
  ring: number,
  radius: number,
  numberLeast = 0,
): CellInk {
  const { number, letterDrop } = layOut(
    side,
    letterSize,
    fontScale,
    digits,
    ring,
    radius,
    numberLeast,
  );
  return { number, letterDrop };
}

function layOut(
  side: number,
  letterSize: number,
  fontScale: number,
  digits: number,
  ring: number,
  radius: number,
  numberLeast: number,
): CellInk & { readonly fits: boolean } {
  const ratio = side / crossingCrosswordLayout.cell;
  const baseLeft = Math.max(crosswordLayout.cellNumberLeft * ratio, crosswordLayout.ring);
  const baseTop = Math.max(crosswordLayout.cellNumberTop * ratio, crosswordLayout.ring);
  const scale = Math.min(fontScale, fontScaleCap.number);
  const numberRole = cellNumberSize(side, numberLeast);
  const capital = crossingCrosswordLayout.capHeight * letterSize;
  const capitalTop = (side - capital) / 2;
  const letterFits = (drop: number) =>
    capitalInside(side, letterSize, capitalTop + drop, ring, radius);
  /** How far the letter moves down under a number whose box starts `top` down, and whether it fits. */
  const under = (top: number) => {
    const numberBottom = top + numberRole.lineHeight * scale;
    const drop = Math.max(0, numberBottom + crossingCrosswordLayout.numberGap - capitalTop);
    const most = Math.max(0, capitalTop - top);
    return { fits: letterFits(drop), letterDrop: Math.min(drop, most) };
  };
  const corner = (left: number, top: number): NumberPlace => ({
    kind: 'corner',
    left: left - ring,
    top: top - ring,
  });
  if (digits === 0)
    return { number: corner(baseLeft, baseTop), letterDrop: 0, fits: letterFits(0) };
  // A number with a least size keeps one place, inside the selected cell's ring, selected or not.
  const kept = numberLeast > 0 ? crosswordLayout.ring : ring;
  if (kept === 0) return { number: corner(baseLeft, baseTop), ...under(baseTop) };
  // The corner's nearest point inside the ring: where its inner curve crosses the diagonal.
  const left = Math.max(baseLeft, ringCorner(side, radius, kept));
  const top = Math.max(baseTop, insideRing(side, radius, kept, left));
  const inCorner = under(top);
  if (inCorner.fits || numberLeast > 0) return { number: corner(left, top), ...inCorner };
  const halfWidth = (digits * crossingCrosswordLayout.digitWidth * numberRole.fontSize * scale) / 2;
  const middleTop = insideRing(side, radius, ring, side / 2 - halfWidth);
  return { number: { kind: 'middle', top: middleTop - ring }, ...under(middleTop) };
}

/**
 * Whether the box of the word face's widest capital at `size`, centred across
 * a face of `side` with its top `top` down, lies inside the ring (`ring` wide,
 * corners of `radius`), past the room kept around the letter.
 */
function capitalInside(side: number, size: number, top: number, ring: number, radius: number) {
  const { wideCapital, capHeight, letterGap } = crossingCrosswordLayout;
  const low = ring + letterGap;
  const high = side - ring - letterGap;
  const round = Math.max(0, Math.min(radius, side / 2) - ring - letterGap);
  const halfWidth = (wideCapital * size) / 2;
  const xs = [side / 2 - halfWidth, side / 2 + halfWidth];
  const ys = [top, top + capHeight * size];
  return xs.every((x) =>
    ys.every((y) => {
      if (x < low || x > high || y < low || y > high) return false;
      const dx = x - Math.min(Math.max(x, low + round), high - round);
      const dy = y - Math.min(Math.max(y, low + round), high - round);
      return Math.hypot(dx, dy) <= round + 0.001;
    }),
  );
}

/**
 * How far from the top edge of a face of `side`, with corners of `radius` and
 * a ring `ring` wide, a point `x` from its left edge first lies inside the
 * ring: on a shrunk cell the corners round it into a circle, so its corner is
 * all ring.
 */
function insideRing(side: number, radius: number, ring: number, x: number) {
  const { centre, inner } = ringCurve(side, radius, ring);
  if (x >= centre) return ring;
  const across = Math.min(centre - x, inner);
  return centre - Math.sqrt(inner * inner - across * across);
}

/** How far from both edges the ring's inner curve crosses the corner's diagonal. */
function ringCorner(side: number, radius: number, ring: number) {
  const { centre, inner } = ringCurve(side, radius, ring);
  return centre - inner / Math.SQRT2;
}

/** The ring's inner corner curve: its centre's distance from both edges, and its radius. */
function ringCurve(side: number, radius: number, ring: number) {
  const centre = Math.max(Math.min(radius, side / 2), ring);
  return { centre, inner: centre - ring };
}
