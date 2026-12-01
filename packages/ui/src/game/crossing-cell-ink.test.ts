import { describe, expect, it } from 'vitest';

import {
  coreTokens,
  crossingCrosswordLayout,
  crosswordLayout,
  fontScaleCap,
  roleSize,
} from '../tokens';
import { cellInk, cellLetterSize } from './crossing-cell-ink';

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
