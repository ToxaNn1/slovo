import type { Scenario, Size } from '@slovo/contracts/studio';

/** Frames per second of every studio video. */
export const FPS = 30;

/** The pixels of each size; 1080 on the short side. */
export const FRAME_SIZES: Readonly<
  Record<Size, { readonly width: number; readonly height: number }>
> = {
  '9:16': { width: 1080, height: 1920 },
  '4:5': { width: 1080, height: 1350 },
  '1:1': { width: 1080, height: 1080 },
  '16:9': { width: 1920, height: 1080 },
};

/** How many frames the video of a Scenario runs: the sum of its scenes, each at least one frame. */
export function durationInFrames(scenario: Scenario): number {
  return scenario.scenes.reduce((sum, scene) => sum + Math.max(1, Math.round(scene.dur * FPS)), 0);
}
