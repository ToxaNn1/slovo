import { normScenario } from '@slovo/contracts/studio';
import { describe, expect, it } from 'vitest';

import { durationInFrames, FPS, FRAME_SIZES } from './timeline';

describe('the timeline of a Scenario', () => {
  it('runs as long as its scenes, at 30 frames a second', () => {
    const scenario = normScenario({
      scenes: [
        { type: 'shout', text: 'ЛАБАРДАН', dur: 2.5 },
        { type: 'end', dur: 3 },
      ],
    });
    expect(durationInFrames(scenario)).toBe(5.5 * FPS);
  });

  it('knows each size, 1080 pixels on the short side', () => {
    expect(FRAME_SIZES['9:16']).toEqual({ width: 1080, height: 1920 });
    expect(FRAME_SIZES['1:1']).toEqual({ width: 1080, height: 1080 });
    for (const { width, height } of Object.values(FRAME_SIZES)) {
      expect(Math.min(width, height)).toBe(1080);
    }
  });
});
