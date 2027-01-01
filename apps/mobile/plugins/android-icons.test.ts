import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

import { openAppConfig } from '@slovo/language-pack/edition';
import { describe, expect, it } from 'vitest';

const app = openAppConfig(join(import.meta.dirname, '../../..'));

/** An RGBA picture `generate-icon.mjs` wrote: 8 bits a channel, each row unfiltered, one IDAT. */
function picture(file: string) {
  const bytes = readFileSync(file);
  const size = bytes.readUInt32BE(16);
  expect([bytes.readUInt32BE(20), bytes[24], bytes[25]]).toEqual([size, 8, 6]);
  const data = bytes.indexOf('IDAT');
  const rows = inflateSync(bytes.subarray(data + 4, data + 4 + bytes.readUInt32BE(data - 4)));
  const at = (x: number, y: number): readonly number[] => {
    const start = y * (size * 4 + 1) + 1 + x * 4;
    return [...rows.subarray(start, start + 4)];
  };
  return { size, at };
}

const alphaOf = (pixel: readonly number[]) => pixel[3] ?? 0;

/** The mark's own points in the design's 1024 box, seen where the picture draws the box at `scale` about its centre. */
function markOn({ size, at }: ReturnType<typeof picture>, scale: number) {
  const point = (x: number, y: number) => {
    const place = (value: number) => Math.round(((512 + (value - 512) * scale) * size) / 1024);
    return at(place(x), place(y));
  };
  return {
    wedge: [point(200, 512), point(860, 512), point(500, 225)],
    letter: [point(520, 304), point(540, 520), point(540, 700)],
    outside: [point(512, 60), point(60, 512), point(300, 160)],
  };
}

describe('the Android icons', () => {
  it.each([
    ['foreground', [0x14, 0x0c, 0x0a]],
    ['monochrome', [0xff, 0xff, 0xff]],
  ] as const)(
    'draw the mark on the %s layer, the S cut out, inside the circle no launcher masks',
    (layer, colour) => {
      const icon = picture(app.adaptiveIcon()[layer]);
      expect(icon.size).toBe(1024);
      const { wedge, letter, outside } = markOn(icon, 0.53);
      for (const pixel of wedge) expect(pixel).toEqual([...colour, 255]);
      for (const pixel of [...letter, ...outside]) expect(alphaOf(pixel)).toBe(0);

      const safe = (0.61 * icon.size) / 2;
      let masked = 0;
      for (let y = 0; y < icon.size; y += 1)
        for (let x = 0; x < icon.size; x += 1)
          if (Math.hypot(x + 0.5 - 512, y + 0.5 - 512) > safe && alphaOf(icon.at(x, y)) > 0)
            masked += 1;
      expect(masked).toBe(0);
    },
  );

  it('draw the mark in white on the notification icon, 20 of its 24 dp high', () => {
    const icon = picture(app.path('notificationIcon'));
    expect(icon.size).toBe(96);
    const { wedge, letter, outside } = markOn(icon, 1024 / 1008);
    for (const pixel of wedge) expect(pixel).toEqual([255, 255, 255, 255]);
    for (const pixel of [...letter, ...outside]) expect(alphaOf(pixel)).toBe(0);

    const drawn = Array.from({ length: 96 }, (_, y) => y).filter((y) =>
      Array.from({ length: 96 }, (_, x) => icon.at(x, y)).some((pixel) => alphaOf(pixel) > 0),
    );
    expect([drawn.at(0), drawn.at(-1)]).toEqual([8, 87]);
  });
});
