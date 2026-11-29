import { SIZES } from '@slovo/contracts/studio';
import { describe, expect, it } from 'vitest';

import { type Box, layout } from './layout';

const inside = (inner: Box, outer: Box) =>
  inner.left >= outer.left &&
  inner.top >= outer.top &&
  inner.right <= outer.right &&
  inner.bottom <= outer.bottom;

const overlap = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

describe('the layout of a size', () => {
  it.each([
    ['9:16', 1080, 1920],
    ['4:5', 1080, 1350],
    ['1:1', 1080, 1080],
    ['16:9', 1920, 1080],
  ] as const)('frames %s as %i×%i', (size, width, height) => {
    expect(layout(size)).toMatchObject({ size, width, height });
  });

  it.each(SIZES)('keeps the safe area of %s inside the frame, with a margin', (size) => {
    const l = layout(size);
    const frame = { left: 0, top: 0, right: l.width, bottom: l.height };
    expect(inside(l.safe, frame)).toBe(true);
    expect(l.safe.left).toBeGreaterThan(0);
    expect(l.safe.top).toBeGreaterThan(0);
    expect(l.safe.right).toBeLessThan(l.width);
    expect(l.safe.bottom).toBeLessThan(l.height);
  });

  it.each(SIZES)(
    'in %s, sets Рупор in a corner of the safe area that the text never enters',
    (size) => {
      const l = layout(size);
      expect(inside(l.rupor, l.safe)).toBe(true);
      expect(inside(l.text, l.safe)).toBe(true);
      expect(overlap(l.rupor, l.text)).toBe(false);
      expect(l.text.bottom - l.text.top).toBeGreaterThan((l.safe.bottom - l.safe.top) / 2);
    },
  );

  it('keeps 9:16 clear of the interface of Reels, TikTok and Shorts', () => {
    const { safe } = layout('9:16');
    expect(safe.top).toBeGreaterThanOrEqual(240);
    expect(safe.bottom).toBeLessThanOrEqual(1450);
    expect(safe.right).toBeLessThanOrEqual(940);
  });

  it('scales down in the shorter frames, so a scene reads the same', () => {
    expect(layout('9:16').unit).toBe(1);
    expect(layout('1:1').unit).toBeLessThan(layout('4:5').unit);
    expect(layout('4:5').unit).toBeLessThan(1);
    expect(layout('16:9').unit).toBeLessThan(1);
  });
});
