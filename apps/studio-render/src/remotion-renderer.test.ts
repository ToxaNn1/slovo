import { normScenario } from '@slovo/contracts/studio';
import { describe, expect, it } from 'vitest';

import { remotionRenderer } from './remotion-renderer';

/**
 * One real short render with Remotion and its ffmpeg. It needs a Chrome, so
 * it runs where `REMOTION_BROWSER` names one (a headless shell), not in CI.
 */
describe.skipIf(process.env['REMOTION_BROWSER'] === undefined)('a real render', () => {
  it('turns a one-second Scenario into an MP4', { timeout: 300_000 }, async () => {
    const progress: number[] = [];
    const video = await remotionRenderer({
      browserExecutable: process.env['REMOTION_BROWSER'],
    }).render(
      {
        scenario: normScenario({ title: 'Лабардан', scenes: [{ type: 'end', dur: 1 }] }),
        size: '1:1',
        music: null,
      },
      (step) => progress.push(step),
      new AbortController().signal,
    );
    expect(video.seconds).toBe(1);
    expect(video.bytes.byteLength).toBeGreaterThan(1000);
    expect(new TextDecoder().decode(video.bytes.slice(4, 8))).toBe('ftyp');
    expect(progress.at(-1)).toBe(1);
  });
});
