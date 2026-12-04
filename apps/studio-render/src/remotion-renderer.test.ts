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

describe.skipIf(process.env['REMOTION_BROWSER'] === undefined)('a real «Пост» carousel', () => {
  it('draws every slide as a 1080×1350 PNG', { timeout: 300_000 }, async () => {
    const slides = await remotionRenderer({
      browserExecutable: process.env['REMOTION_BROWSER'],
    }).postStills({
      cover: 'Слова, яких тобі бракувало.',
      words: [
        {
          word: 'нехлюй',
          stress: 4,
          pos: 'іменник, чоловічий рід',
          meaning: 'Незібрана, недбала у своїх справах людина; недбайло.',
          example: '«А ти, Підгайко? Ти ледар, нехлюй і сачок».',
          author: 'Всеволод Нестайко',
          band: 'РІДКІСТЬ 4 · 1 / 1',
        },
      ],
      slogan: 'Тримай слово.',
      date: '15.12.2026',
    });
    expect(slides).toHaveLength(3);
    for (const png of slides) {
      const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
      expect(Array.from(png.slice(1, 4))).toEqual([0x50, 0x4e, 0x47]);
      // The IHDR's width and height.
      expect([view.getUint32(16), view.getUint32(20)]).toEqual([1080, 1350]);
    }
    const out = process.env['POST_STILLS_OUT'];
    if (out !== undefined) {
      const { writeFile } = await import('node:fs/promises');
      await Promise.all(slides.map((png, at) => writeFile(`${out}/${String(at + 1)}.png`, png)));
    }
  });
});
