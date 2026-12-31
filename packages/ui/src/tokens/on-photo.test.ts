import { describe, expect, it } from 'vitest';

import { coreTokens } from '.';
import { onPhotoColors, onPhotoStress, photoScrim } from './on-photo';

const dark = {
  ...coreTokens.colors.dark,
  background: '#000000',
  ink: '#FFFFFF',
  muted: '#808080',
  accent: '#CC0000',
  accentText: '#EEEEEE',
};
const red = (color: string) => parseInt(color.slice(1, 3), 16);
const cover = (brightest: number) => {
  const { still, text } = photoScrim(dark, brightest);
  return 1 - (1 - still) * (1 - text);
};

describe('the scrim over a photo', () => {
  it('leaves the room of a card light, and covers 60% of a dark photo under a text', () => {
    expect(photoScrim(dark, 0.3).still).toBe(0.13);
    expect(cover(0.3)).toBeCloseTo(0.6, 2);
    expect(cover(0.01)).toBe(cover(0.3));
  });

  it('covers a brighter photo more, and a white one about 65%', () => {
    expect(cover(0.8)).toBeGreaterThan(cover(0.3));
    expect(cover(1)).toBeGreaterThan(cover(0.8));
    // 35% of white over black is #595959, a luminance of 0.1.
    expect(cover(1)).toBeCloseTo(0.65, 1);
  });

  it('covers the tab bar darker than the page it lies on, as on the mock', () => {
    const { text, bar } = photoScrim(dark, 0.3);
    expect(1 - bar).toBeCloseTo((1 - text) ** 2, 3);
  });
});

describe('the colours over a photo', () => {
  it('lifts a text too dark for a bright photo toward the ink, and leaves the rest of the look', () => {
    const colors = onPhotoColors(dark, 1);

    // On a ground of luminance 0.1 a grey reaches 4.5:1 at #CFCFCF.
    expect(red(colors.muted)).toBeGreaterThanOrEqual(0xcb);
    expect(red(colors.muted)).toBeLessThan(0xd8);
    expect(colors.accentText).toBe('#EEEEEE');
    expect(colors.accent).toBe(dark.accent);
    expect(colors.surface).toBe(dark.surface);
  });

  it('lifts it less on a darker photo, and not at all on a black one', () => {
    expect(red(onPhotoColors(dark, 0.2).muted)).toBeLessThan(red(onPhotoColors(dark, 1).muted));
    expect(onPhotoColors(dark, 0).muted).toBe(dark.muted);
  });

  it('keeps the accent on a Stress mark where it stands out, and lifts it a little where not', () => {
    expect(onPhotoStress(dark, 0)).toBe('#CC0000');
    const lifted = onPhotoStress(dark, 1);
    expect(lifted).not.toBe('#CC0000');
    // Still a red: the least lift, not a text's.
    expect(red(lifted)).toBeGreaterThan(parseInt(lifted.slice(3, 5), 16) + 0x30);
  });
});
