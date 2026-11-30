import { normScenario } from '@slovo/contracts/studio';
import { describe, expect, it } from 'vitest';

import { SAMPLE_FREESTYLE_MODULE } from '@slovo/studio-scenes';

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

describe.skipIf(process.env['REMOTION_BROWSER'] === undefined)('a real free-style render', () => {
  it(
    'draws the sample module in the render browser into an MP4',
    { timeout: 300_000 },
    async () => {
      const video = await remotionRenderer({
        browserExecutable: process.env['REMOTION_BROWSER'],
      }).render(
        {
          freestyle: {
            module: SAMPLE_FREESTYLE_MODULE,
            seconds: 5,
            size: '1:1',
            screenshots: [],
            endCard: true,
            look: 'clean',
          },
        },
        () => undefined,
        new AbortController().signal,
      );
      expect(video.seconds).toBe(5);
      expect(video.bytes.byteLength).toBeGreaterThan(1000);
      expect(new TextDecoder().decode(video.bytes.slice(4, 8))).toBe('ftyp');
    },
  );
});
