import { describe, expect, it } from 'vitest';

import { coreTokens } from '.';
import { onPhotoColors } from './on-photo';

const { dark } = coreTokens.colors;

describe('the colours over a photo', () => {
  it('lifts a text too dark for a white photo toward the ink, and leaves the rest of the look', () => {
    const colors = onPhotoColors({
      ...dark,
      background: '#000000',
      ink: '#FFFFFF',
      muted: '#808080',
      accentText: '#EEEEEE',
    });

    // 78% of black over white is #373737, which #808080 stands 3:1 against.
    expect(parseInt(colors.muted.slice(1, 3), 16)).toBeGreaterThan(0x90);
    expect(parseInt(colors.muted.slice(1, 3), 16)).toBeLessThan(0xb0);
    expect(colors.accentText).toBe('#EEEEEE');
    expect(colors.accent).toBe(dark.accent);
    expect(colors.surface).toBe(dark.surface);
  });
});
