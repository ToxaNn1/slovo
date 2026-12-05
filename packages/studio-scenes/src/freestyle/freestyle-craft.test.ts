import { describe, expect, it } from 'vitest';

import { SIZES } from '@slovo/contracts/studio';

import { layout } from '../edition/layout';
import { EASE } from '../edition';
import { fitText, safeArea } from './freestyle-craft';

/* The layout and motion helpers a free-style module is given (`props.fitText`, `safe`, `ease`). */

describe('fitText', () => {
  it('gives a short word the box height, a long one a size whose width fits', () => {
    const short = fitText('Так', { width: 900, height: 200 });
    expect(short.fontSize).toBe(200);
    expect(short.lines).toEqual(['Так']);

    const long = fitText('Неперевершено', { width: 600, height: 400 });
    expect(long.fontSize * 'Неперевершено'.length * 0.6).toBeLessThanOrEqual(600);
    expect(long.fontSize).toBeGreaterThan(70);
  });

  it('breaks a phrase into lines when that gives larger type', () => {
    const fitted = fitText('слово яке ти забув', { width: 500, height: 600, maxLines: 3 });
    expect(fitted.lines.length).toBeGreaterThan(1);
    expect(fitted.lines.join(' ')).toBe('слово яке ти забув');
    expect(fitted.fontSize).toBeGreaterThan(
      fitText('слово яке ти забув', { width: 500, height: 600 }).fontSize,
    );
    for (const line of fitted.lines)
      expect(line.length * fitted.fontSize * 0.6).toBeLessThanOrEqual(500);
    expect(fitted.lines.length * fitted.fontSize * 1.15).toBeLessThanOrEqual(600 + 1e-6);
  });

  it('keeps the size within min and max', () => {
    expect(fitText('А', { width: 2000, height: 2000, max: 160 }).fontSize).toBe(160);
    expect(
      fitText('дуже-дуже-довге-слово-без-пробілів', { width: 50, height: 50, min: 24 }).fontSize,
    ).toBe(24);
  });
});

describe('safeArea', () => {
  it.each(SIZES)('is the safe zone every video of %s keeps', (size) => {
    const { width, height, safe } = layout(size);
    expect(safeArea(width, height)).toEqual({
      top: safe.top,
      right: width - safe.right,
      bottom: height - safe.bottom,
      left: safe.left,
      x: safe.left,
      y: safe.top,
      width: safe.right - safe.left,
      height: safe.bottom - safe.top,
    });
  });

  it('scales the safe zone to a frame drawn smaller', () => {
    expect(safeArea(540, 960)).toMatchObject({ x: 30, y: 120, width: 440, height: 605 });
  });

  it('keeps clear of the feed UI at 9:16: more at the bottom than the top, both more than the sides', () => {
    const safe = safeArea(1080, 1920);
    expect(safe.bottom).toBeGreaterThan(safe.top);
    expect(safe.top).toBeGreaterThan(safe.left);
    expect(safe.x).toBe(safe.left);
    expect(safe.y).toBe(safe.top);
    expect(safe.width).toBe(1080 - safe.left - safe.right);
    expect(safe.height).toBe(1920 - safe.top - safe.bottom);
  });

  it('has a margin of its own at every size', () => {
    for (const [width, height] of [
      [1080, 1350],
      [1080, 1080],
      [1920, 1080],
    ] as const) {
      const safe = safeArea(width, height);
      expect(safe.left).toBeGreaterThan(0);
      expect(safe.top).toBeGreaterThan(0);
      expect(safe.width).toBeLessThan(width);
      expect(safe.height).toBeLessThan(height);
    }
    expect(safeArea(1080, 1920).bottom).toBeGreaterThan(safeArea(1080, 1080).bottom);
  });
});

describe('the easing presets', () => {
  it('start at 0 and end at 1, each with its own shape', () => {
    for (const ease of Object.values(EASE)) {
      expect(ease(0)).toBeCloseTo(0, 5);
      expect(ease(1)).toBeCloseTo(1, 5);
    }
    expect(EASE.out(0.5)).toBeGreaterThan(0.75);
    expect(EASE.in(0.5)).toBeLessThan(0.25);
    expect(EASE.inOut(0.5)).toBeCloseTo(0.5, 1);
    expect(Math.max(...[0.5, 0.6, 0.7, 0.8].map(EASE.pop))).toBeGreaterThan(1);
  });
});
