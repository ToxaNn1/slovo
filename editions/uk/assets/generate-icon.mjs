// Generates icon.png, the app icon of the UA Edition, from the design's app
// mark (docs/design, the notification of «Поза застосунком»): the red square
// with the ink wedge `polygon(0 0,100% 22%,100% 78%,0 100%)`, 12 by 18 in a
// 38 square, centred. Opaque RGB, as the App Store asks.
//
// It also writes the two layers of the Android adaptive icon, the same size:
// android-icon-foreground.png, the ink wedge alone on transparency (the
// AppConfig gives the red behind it), and android-icon-monochrome.png, the
// wedge in white for the launcher to tint as a themed icon. The wedge spans
// 47% of the height, inside the 61% the launcher never masks.
//
//   node editions/uk/assets/generate-icon.mjs
//
// The output is deterministic: the same script writes the same bytes.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const SIZE = 1024;
const RED = [0xff, 0x3b, 0x2f];
const INK = [0x14, 0x0c, 0x0a];
const WEDGE_WIDTH = (SIZE * 12) / 38;
const WEDGE_HEIGHT = (SIZE * 18) / 38;
const LEFT = (SIZE - WEDGE_WIDTH) / 2;
const TOP = (SIZE - WEDGE_HEIGHT) / 2;
// Each pixel is sampled 4 × 4 times, so the wedge's slanted edges are smooth.
const SAMPLES = 4;

/** Whether a point lies inside the wedge: its left edge full height, its right edge from 22% to 78%. */
function inWedge(x, y) {
  const u = (x - LEFT) / WEDGE_WIDTH;
  const v = (y - TOP) / WEDGE_HEIGHT;
  if (u < 0 || u > 1) return false;
  return v >= 0.22 * u && v <= 1 - 0.22 * u;
}

/** The share of a pixel the wedge covers, from 0 to 1. */
function coverage(x, y) {
  let covered = 0;
  for (let sy = 0; sy < SAMPLES; sy += 1)
    for (let sx = 0; sx < SAMPLES; sx += 1)
      if (inWedge(x + (sx + 0.5) / SAMPLES, y + (sy + 0.5) / SAMPLES)) covered += 1;
  return covered / SAMPLES ** 2;
}

/** The scanlines of an image, each pixel's channels given by `pixel` from the wedge's coverage. */
function scanlines(channels, pixel) {
  const rows = Buffer.alloc((SIZE * channels + 1) * SIZE);
  for (let y = 0; y < SIZE; y += 1) {
    const row = y * (SIZE * channels + 1);
    for (let x = 0; x < SIZE; x += 1)
      pixel(coverage(x, y)).forEach((value, channel) => {
        rows[row + 1 + x * channels + channel] = value;
      });
  }
  return rows;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** Writes a PNG next to this script: colour type 2 is RGB, 6 is RGB with alpha. */
function writePng(name, colourType, rows) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(SIZE, 0);
  header.writeUInt32BE(SIZE, 4);
  header.writeUInt8(8, 8); // bits per channel
  header.writeUInt8(colourType, 9);
  writeFileSync(
    fileURLToPath(new URL(name, import.meta.url)),
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(rows, { level: 9 })),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

writePng(
  'icon.png',
  2,
  scanlines(3, (share) =>
    RED.map((red, channel) => Math.round(red * (1 - share) + INK[channel] * share)),
  ),
);
writePng(
  'android-icon-foreground.png',
  6,
  scanlines(4, (share) => [...INK, Math.round(255 * share)]),
);
writePng(
  'android-icon-monochrome.png',
  6,
  scanlines(4, (share) => [255, 255, 255, Math.round(255 * share)]),
);
