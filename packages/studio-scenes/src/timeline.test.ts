import { SIZES } from '@slovo/contracts/studio';
import { describe, expect, it } from 'vitest';

import { FRAME_SIZES } from './timeline';

describe('the frame of a studio video', () => {
  it('knows each size, 1080 pixels on the short side', () => {
    for (const size of SIZES)
      expect(Math.min(FRAME_SIZES[size].width, FRAME_SIZES[size].height)).toBe(1080);
  });
});
