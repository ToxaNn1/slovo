import { describe, expect, it } from 'vitest';

import {
  coreTokens,
  crossingCrosswordLayout,
  crosswordLayout,
  fontScaleCap,
  roleSize,
} from '../tokens';
import { cellInk, cellLetterSize, cellNumberSize } from './crossing-cell-ink';

const radius = coreTokens.radii.tile;
const { ring } = crosswordLayout;
const {
  capHeight,
  wideCapital,
  numberGap,
  digitWidth,
  cell: boardSide,
  minCell,
} = crossingCrosswordLayout;

/** Whether a point of a face of `side` lies inside its ring, where its round corners leave room. */
function insideRing(side: number, x: number, y: number) {
  const centre = Math.max(Math.min(radius, side / 2), ring);
  const dx = Math.max(0, centre - x, x - (side - centre));
  const dy = Math.max(0, centre - y, y - (side - centre));
  return Math.hypot(dx, dy) <= centre - ring + 0.001;
}

// The iOS text sizes from the default to accessibility-extra-extra-extra-large.
const textSizes = [1, 1.3, 2, 3.12];
// The board's cell, an iPhone 16 squeezed by a long clue, and the SE's least cell.
const sides = [boardSide, 40, 30, minCell];

describe('cellLetterSize', () => {
  it.each(textSizes)(
    'draws the board’s letter on the board’s cell at text size %s',
    (fontScale) => {
      expect(cellLetterSize(boardSide, fontScale, 2, radius)).toBe(
        roleSize('crosswordLetter').fontSize,
      );
    },
  );

  it('never grows the letter with the text size', () => {
    for (const side of sides) {
      const sizes = textSizes.map((fontScale) => cellLetterSize(side, fontScale, 1, radius));
      expect(Math.max(...sizes)).toBeLessThanOrEqual(
        roleSize('crosswordLetter').fontSize * (side / boardSide),
      );
      expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
    }
  });

  describe.each(textSizes)('at text size %s', (fontScale) => {
    it.each(sides)(
      'keeps the widest capital of a selected cell of side %s inside its ring and under its number',
      (side) => {
        for (const digits of [1, 2]) {
          const size = cellLetterSize(side, fontScale, digits, radius);
          expect(size).toBeGreaterThan(0);
          const { number, letterDrop } = cellInk(side, size, fontScale, digits, ring, radius);
          const top = (side - capHeight * size) / 2 + letterDrop;
          const bottom = top + capHeight * size;
          const left = (side - wideCapital * size) / 2;
          const right = left + wideCapital * size;
          for (const [x, y] of [
            [left, top],
            [right, top],
            [left, bottom],
            [right, bottom],
          ] as const) {
            expect(insideRing(side, x, y)).toBe(true);
          }
          const ratio = side / boardSide;
          const scale = Math.min(fontScale, fontScaleCap.number);
          const numberBottom =
            number.top + ring + roleSize('crosswordCellNumber').lineHeight * ratio * scale;
          expect(top).toBeGreaterThanOrEqual(numberBottom + numberGap - 0.001);
          // The number's box, in the corner or the top's middle, stays inside the ring too.
          const width =
            digits * digitWidth * roleSize('crosswordCellNumber').fontSize * ratio * scale;
          const x0 = number.kind === 'corner' ? number.left + ring : (side - width) / 2;
          expect(insideRing(side, x0, number.top + ring)).toBe(true);
          expect(insideRing(side, x0 + width, number.top + ring)).toBe(true);
        }
      },
    );
  });

  it('keeps an unselected cell’s letter inside its face, under its number', () => {
    for (const side of sides) {
      for (const fontScale of textSizes) {
        const size = cellLetterSize(side, fontScale, 2, radius);
        const { number, letterDrop } = cellInk(side, size, fontScale, 2, 0, radius);
        const top = (side - capHeight * size) / 2 + letterDrop;
        const scale = Math.min(fontScale, fontScaleCap.number);
        const numberBottom =
          number.top + roleSize('crosswordCellNumber').lineHeight * (side / boardSide) * scale;
        expect(top).toBeGreaterThanOrEqual(numberBottom + numberGap - 0.001);
        expect(top + capHeight * size).toBeLessThanOrEqual(side);
      }
    }
  });
});

// App pass 06.12: on iPhone SE cells of 22 points carried numbers of about 4, on the ring or over a letter.
describe('a cell on a short window (iPhone SE)', () => {
  const { minCell: side, number: least } = crossingCrosswordLayout.short;
  // The corners round with the shrunk cell, as the grid draws them there.
  const round = (radius * side) / boardSide;
  /** Whether a point lies inside the ring of a face whose corners are `round`. */
  const inside = (x: number, y: number) => {
    const centre = Math.max(Math.min(round, side / 2), ring);
    const dx = Math.max(0, centre - x, x - (side - centre));
    const dy = Math.max(0, centre - y, y - (side - centre));
    return Math.hypot(dx, dy) <= centre - ring + 0.001;
  };

  it('draws the number at its least size or more, never the board’s scaled down under it', () => {
    expect(cellNumberSize(side, least).fontSize).toBeGreaterThanOrEqual(least);
    expect(cellNumberSize(boardSide, least)).toEqual(roleSize('crosswordCellNumber'));
  });

  describe.each(textSizes)('at text size %s', (fontScale) => {
    it.each([0, ring])(
      'keeps the number in the top-left corner inside a ring of %s, clear of the letter',
      (border) => {
        for (const digits of [1, 2]) {
          const size = cellLetterSize(side, fontScale, digits, round, least);
          expect(size).toBeGreaterThan(0);
          const { number, letterDrop } = cellInk(
            side,
            size,
            fontScale,
            digits,
            border,
            round,
            least,
          );
          if (number.kind !== 'corner') throw new Error('The number left its corner');
          const scale = Math.min(fontScale, fontScaleCap.number);
          const box = cellNumberSize(side, least);
          // One place whether selected or not, inside the selected cell's ring.
          const x0 = number.left + border;
          const y0 = number.top + border;
          if (border === 0) {
            const selected = cellInk(side, size, fontScale, digits, ring, round, least).number;
            expect(selected).toEqual({ kind: 'corner', left: x0 - ring, top: y0 - ring });
          }
          const width = digits * digitWidth * box.fontSize * scale;
          expect(inside(x0, y0)).toBe(true);
          expect(inside(x0 + width, y0)).toBe(true);
          const top = (side - capHeight * size) / 2 + letterDrop;
          expect(top).toBeGreaterThanOrEqual(y0 + box.lineHeight * scale + numberGap - 0.001);
          expect(top + capHeight * size).toBeLessThanOrEqual(side - border);
        }
      },
    );
  });
});
