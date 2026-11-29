import { CORNERS, DEFAULT_OVERLAY, type Overlay, SIZES, type Size } from '@slovo/contracts/studio';
import { describe, expect, it } from 'vitest';

import { layout } from '../layout';
import type { Box } from '../layout';
import { FPS, FRAME_SIZES } from '../timeline';
import { LOGO_ASPECT, overlayDurationInFrames, overlayLayout } from './overlay-layout';

const PORTRAIT = { width: 1080, height: 1920 };
const LANDSCAPE = { width: 1920, height: 1080 };

const inside = (box: Box, frame: Box) =>
  box.left >= frame.left - 0.001 &&
  box.top >= frame.top - 0.001 &&
  box.right <= frame.right + 0.001 &&
  box.bottom <= frame.bottom + 0.001;
const frameOf = (size: Size): Box => ({
  left: 0,
  top: 0,
  right: FRAME_SIZES[size].width,
  bottom: FRAME_SIZES[size].height,
});
const widthOf = (box: Box) => box.right - box.left;
const heightOf = (box: Box) => box.bottom - box.top;
const overlaps = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

const with_ = (change: Partial<Overlay>): Overlay => ({ ...DEFAULT_OVERLAY, ...change });

describe.each(SIZES)('the overlay in %s', (size) => {
  const frame = frameOf(size);
  const safe = layout(size).safe;

  it('crop fills the whole frame and keeps the video’s proportions', () => {
    for (const source of [PORTRAIT, LANDSCAPE]) {
      const at = overlayLayout(size, source, with_({ fit: 'crop' }));
      expect(inside(frame, at.video)).toBe(true);
      expect(widthOf(at.video) / heightOf(at.video)).toBeCloseTo(source.width / source.height, 5);
      expect(at.backdrop).toBeNull();
    }
  });

  it('fit shows the whole video, centred, on a blurred copy that fills the frame', () => {
    for (const source of [PORTRAIT, LANDSCAPE]) {
      const at = overlayLayout(size, source, with_({ fit: 'fit' }));
      expect(inside(at.video, frame)).toBe(true);
      expect(widthOf(at.video) / heightOf(at.video)).toBeCloseTo(source.width / source.height, 5);
      const touches =
        Math.abs(widthOf(at.video) - widthOf(frame)) < 0.001 ||
        Math.abs(heightOf(at.video) - heightOf(frame)) < 0.001;
      expect(touches).toBe(true);
      expect((at.video.left + at.video.right) / 2).toBeCloseTo(widthOf(frame) / 2, 5);
      expect(at.backdrop).not.toBeNull();
      if (at.backdrop !== null) expect(inside(frame, at.backdrop)).toBe(true);
    }
  });

  it.each(CORNERS)('puts the logo in the %s corner of the safe area, at its size', (corner) => {
    const at = overlayLayout(
      size,
      PORTRAIT,
      with_({
        logo: { place: { kind: 'corner', corner }, size: 0.2, opacity: 1 },
      }),
    );
    expect(inside(at.logo, safe)).toBe(true);
    const shorter = Math.min(widthOf(frame), heightOf(frame));
    expect(widthOf(at.logo)).toBeCloseTo(shorter * 0.2, 5);
    expect(widthOf(at.logo) / heightOf(at.logo)).toBeCloseTo(LOGO_ASPECT, 5);
    const [vertical, horizontal] = corner.split('-');
    expect(vertical === 'top' ? at.logo.top : at.logo.bottom).toBeCloseTo(
      vertical === 'top' ? safe.top : safe.bottom,
      5,
    );
    expect(horizontal === 'left' ? at.logo.left : at.logo.right).toBeCloseTo(
      horizontal === 'left' ? safe.left : safe.right,
      5,
    );
  });

  it('puts a free logo’s centre on its point, and keeps it in the frame at the edge', () => {
    const centred = overlayLayout(
      size,
      PORTRAIT,
      with_({
        logo: { place: { kind: 'free', x: 0.5, y: 0.4 }, size: 0.2, opacity: 1 },
      }),
    );
    expect((centred.logo.left + centred.logo.right) / 2).toBeCloseTo(widthOf(frame) * 0.5, 5);
    expect((centred.logo.top + centred.logo.bottom) / 2).toBeCloseTo(heightOf(frame) * 0.4, 5);
    const edge = overlayLayout(
      size,
      PORTRAIT,
      with_({
        logo: { place: { kind: 'free', x: 1, y: 0 }, size: 0.4, opacity: 1 },
      }),
    );
    expect(inside(edge.logo, frame)).toBe(true);
    expect(edge.logo.right).toBeCloseTo(widthOf(frame), 5);
    expect(edge.logo.top).toBeCloseTo(0, 5);
  });

  it('keeps Рупор’s sticker and the text line in the safe area, clear of each other', () => {
    const at = overlayLayout(
      size,
      PORTRAIT,
      with_({
        sticker: { mood: 'shouts', place: { kind: 'corner', corner: 'bottom-right' } },
        text: { text: 'Знаєш це слово?', at: 'bottom' },
      }),
    );
    expect(at.sticker).not.toBeNull();
    expect(at.text).not.toBeNull();
    if (at.sticker === null || at.text === null) return;
    expect(inside(at.sticker, safe)).toBe(true);
    expect(inside(at.text, safe)).toBe(true);
    expect(overlaps(at.sticker, at.text)).toBe(false);
    expect(at.text.bottom).toBeLessThanOrEqual(at.sticker.top);
  });

  it('puts a top text line at the top of the safe area, under a top logo', () => {
    const at = overlayLayout(size, PORTRAIT, with_({ text: { text: 'Слово дня', at: 'top' } }));
    expect(at.text).not.toBeNull();
    if (at.text === null) return;
    expect(inside(at.text, safe)).toBe(true);
    expect(overlaps(at.text, at.logo)).toBe(false);
  });

  it('draws no sticker and no text when the overlay has none', () => {
    const at = overlayLayout(size, PORTRAIT, DEFAULT_OVERLAY);
    expect(at.sticker).toBeNull();
    expect(at.text).toBeNull();
  });
});

describe('the overlay’s length', () => {
  it('is the source, then the end card', () => {
    expect(overlayDurationInFrames({ seconds: 10 }, DEFAULT_OVERLAY)).toBe(10 * FPS);
    expect(
      overlayDurationInFrames(
        { seconds: 10.5 },
        with_({ endCard: { seconds: 3, link: 'slovoapp.org' } }),
      ),
    ).toBe(Math.round(13.5 * FPS));
  });
});
