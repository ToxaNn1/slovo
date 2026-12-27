import { describe, expect, it } from '@jest/globals';

import { fitHeadline } from './poster-fit';

const room = { width: 312, height: 400 };
const fit = (words: readonly number[], over: Partial<Parameters<typeof fitHeadline>[0]> = {}) =>
  fitHeadline({
    measure: { words, space: 0.3 },
    room,
    unit: 1,
    wordSize: 87,
    lineHeight: 1.05,
    ...over,
  });

describe('fitHeadline', () => {
  it('draws a short word at the largest size', () => {
    expect(fit([2])).toEqual({ size: 87, lines: [1], fits: true });
  });

  it('fills the line with a longer word, just under it so rounding never breaks it', () => {
    expect(fit([8]).size).toBeCloseTo(311 / 8);
  });

  it('lets one word give way to a low room, but not under the smallest phrase size', () => {
    expect(fit([2], { room: { width: 312, height: 42 } }).size).toBeCloseTo(40);
    expect(fit([2], { room: { width: 312, height: 10 } })).toMatchObject({
      size: 24,
      fits: false,
    });
  });

  it('sets several words at the largest phrase size that keeps them whole and in the room', () => {
    // At 44 the first two words take 2 × 132 + 13 = 277 points; the third goes under them.
    expect(fit([3, 3, 3])).toEqual({ size: 44, lines: [2, 1], fits: true });
    // Two lines of 44 are 92 points tall: 38 still breaks there, 31 puts all three on one line.
    expect(fit([3, 3, 3], { room: { width: 312, height: 50 } })).toEqual({
      size: 31,
      lines: [3],
      fits: true,
    });
  });

  it('shrinks a phrase under its smallest size until its widest word is whole', () => {
    const { size, lines } = fit([20, 2]);
    expect(size).toBeCloseTo(311 / 20);
    expect(lines).toEqual([1, 1]);
  });

  it("counts the board's sizes in the card's own points", () => {
    expect(fit([2], { unit: 0.5 }).size).toBe(43.5);
  });
});
