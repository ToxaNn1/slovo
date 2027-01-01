// Generates the app icons of the UA Edition from the design's app mark (the
// owner's mock-up of 25.12, point 7.2): the square, the slanted wedge and the
// S cut in the square's colour, in each icon's colours, and «Рупор», the
// Mascot on the red square. `app-icons/app-icons.json` lists the icons.
// Each icon is written at 1024 × 1024 (`app-icons/<id>.png`, which iOS takes
// as an app icon) and as the small preview the icon screen shows
// (`app-icons/<id>-preview.png`); the default icon is also `icon.png`.
// Opaque RGB, as the App Store asks.
//
// It also writes the mark for Android, on transparency with the S cut out of
// the wedge: `android-icon-foreground.png`, the ink layer of the adaptive icon
// (the AppConfig gives the red behind it, which shows through the S),
// `android-icon-monochrome.png`, the same in white for the launcher to tint as
// a themed icon, and `notification-icon.png`, the small notification icon in
// white on 96 pixels, its wedge 20 of the 24 dp of its frame high.
//
//   node editions/uk/assets/generate-icon.mjs
//
// The output is deterministic: the same script writes the same bytes.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));

/** The icon's side in pixels, as the App Store asks. */
const SIZE = 1024;
/** The preview's side in pixels: 92 points at the screen's 3× scale. */
export const PREVIEW_SIZE = 276;
// Each pixel is sampled 4 × 4 times, so slanted and curved edges are smooth.
const SAMPLES = 4;

/** The mark in the design's 1024 box: the wedge, and the S inside it. */
const WEDGE = 'M102 276L922 92V932L102 747z';
const LETTER =
  'M730 409H612c0-26-27-38-74-38-42 0-69 15-69 38 0 60 266 40 266 204 0 100-80 158-196 158-124 0-198-66-198-162h118c0 32 30 44 78 44 45 0 80-10 80-40 0-64-266-46-266-212 0-90 76-148 187-148 116 0 192 62 192 156z';
/** The mark scaled about the centre of its 1024 box, whose middle is the wedge's too. */
const centred = (scale) => ({ x: (SIZE / 2) * (1 - scale), y: (SIZE / 2) * (1 - scale), scale });
/** The mark on a layer of the adaptive icon: its corners stay in the middle 61% no launcher masks. */
const ADAPTIVE_PLACE = centred(0.53);
/** The notification icon's side in pixels: 24 dp at the densest screen's 4× scale. */
const NOTIFICATION_SIZE = 96;
/** The mark on the notification icon: the wedge, 840 high in its box, 20 of the 24 dp. */
const NOTIFICATION_PLACE = centred(((20 / 24) * SIZE) / 840);

/** Where «Рупор» stands in the 1024 box: its 150 × 112 drawing, moved and scaled. */
const MASCOT_PLACE = { x: 40, y: 150, scale: 6.5 };

/** `#RRGGBB` as its three channels. */
const rgb = (hex) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

/** The SVG path's subpaths as polylines of absolute points; curves and arcs flattened. */
function flatten(d) {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? [];
  const lines = [];
  let line = [];
  let at = 0;
  let command = '';
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  const number = () => Number(tokens[at++]);
  const push = (px, py) => line.push([px, py]);
  const curve = (points, steps = 24) => {
    // A Bézier of any degree from the current point, by de Casteljau.
    const all = [[x, y], ...points];
    for (let step = 1; step <= steps; step += 1) {
      let level = all;
      const t = step / steps;
      while (level.length > 1)
        level = level
          .slice(1)
          .map(([qx, qy], index) => [
            level[index][0] + (qx - level[index][0]) * t,
            level[index][1] + (qy - level[index][1]) * t,
          ]);
      push(level[0][0], level[0][1]);
    }
  };
  const arc = (rx, ry, rotation, large, sweep, tx, ty) => {
    // SVG's endpoint arc, by its centre form (SVG 1.1, appendix F.6).
    const phi = (rotation * Math.PI) / 180;
    const cos = Math.cos(phi);
    const sin = Math.sin(phi);
    const dx = (x - tx) / 2;
    const dy = (y - ty) / 2;
    const x1 = cos * dx + sin * dy;
    const y1 = -sin * dx + cos * dy;
    const scale = Math.max(1, Math.sqrt(x1 ** 2 / rx ** 2 + y1 ** 2 / ry ** 2));
    const a = rx * scale;
    const b = ry * scale;
    const root =
      (large === sweep ? -1 : 1) *
      Math.sqrt(
        Math.max(
          0,
          (a ** 2 * b ** 2 - a ** 2 * y1 ** 2 - b ** 2 * x1 ** 2) /
            (a ** 2 * y1 ** 2 + b ** 2 * x1 ** 2),
        ),
      );
    const cx1 = (root * a * y1) / b;
    const cy1 = (-root * b * x1) / a;
    const cx = cos * cx1 - sin * cy1 + (x + tx) / 2;
    const cy = sin * cx1 + cos * cy1 + (y + ty) / 2;
    const angle = (ux, uy) => Math.atan2(uy, ux);
    const from = angle((x1 - cx1) / a, (y1 - cy1) / b);
    let delta = angle((-x1 - cx1) / a, (-y1 - cy1) / b) - from;
    if (sweep && delta < 0) delta += 2 * Math.PI;
    if (!sweep && delta > 0) delta -= 2 * Math.PI;
    const steps = 32;
    for (let step = 1; step <= steps; step += 1) {
      const t = from + (delta * step) / steps;
      push(
        cx + a * Math.cos(t) * cos - b * Math.sin(t) * sin,
        cy + a * Math.cos(t) * sin + b * Math.sin(t) * cos,
      );
    }
  };
  while (at < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[at])) command = tokens[at++];
    const relative = command === command.toLowerCase();
    const ox = relative ? x : 0;
    const oy = relative ? y : 0;
    switch (command.toUpperCase()) {
      case 'M':
        if (line.length > 0) lines.push(line);
        x = ox + number();
        y = oy + number();
        line = [[x, y]];
        startX = x;
        startY = y;
        // Further pairs after a move are lines.
        command = relative ? 'l' : 'L';
        break;
      case 'L':
        x = ox + number();
        y = oy + number();
        push(x, y);
        break;
      case 'H':
        x = ox + number();
        push(x, y);
        break;
      case 'V':
        y = oy + number();
        push(x, y);
        break;
      case 'Q': {
        const points = [
          [ox + number(), oy + number()],
          [ox + number(), oy + number()],
        ];
        curve(points);
        [x, y] = points[1];
        break;
      }
      case 'C': {
        const points = [
          [ox + number(), oy + number()],
          [ox + number(), oy + number()],
          [ox + number(), oy + number()],
        ];
        curve(points);
        [x, y] = points[2];
        break;
      }
      case 'A': {
        const [rx, ry, rotation, large, sweep] = [number(), number(), number(), number(), number()];
        const tx = ox + number();
        const ty = oy + number();
        arc(rx, ry, rotation, large, sweep, tx, ty);
        x = tx;
        y = ty;
        break;
      }
      case 'Z':
        push(startX, startY);
        x = startX;
        y = startY;
        break;
      default:
        throw new Error(`generate-icon: the path command «${command}» is not drawn`);
    }
  }
  if (line.length > 0) lines.push(line);
  return lines;
}

/** A canvas of `size` pixels, one colour, sampled finer for smooth edges. */
function canvas(size, background) {
  const fine = size * SAMPLES;
  const pixels = new Uint8Array(fine * fine * 3);
  const [r, g, b] = rgb(background);
  for (let index = 0; index < fine * fine; index += 1) pixels.set([r, g, b], index * 3);
  /** A point of the 1024 design box, moved by `place`, in fine samples. */
  const map = ([px, py], place) => [
    ((place.x + px * place.scale) * fine) / SIZE,
    ((place.y + py * place.scale) * fine) / SIZE,
  ];
  const paint = (index, colour, alpha) => {
    for (let channel = 0; channel < 3; channel += 1)
      pixels[index * 3 + channel] = Math.round(
        pixels[index * 3 + channel] * (1 - alpha) + colour[channel] * alpha,
      );
  };
  return {
    /** Fills a path by the nonzero rule. */
    fill(d, hex, { place = { x: 0, y: 0, scale: 1 }, alpha = 1 } = {}) {
      const colour = rgb(hex);
      const edges = flatten(d).flatMap((line) =>
        line.slice(1).map((point, index) => [map(line[index], place), map(point, place)]),
      );
      for (let row = 0; row < fine; row += 1) {
        const sy = row + 0.5;
        const crossings = [];
        for (const [[ax, ay], [bx, by]] of edges) {
          if (ay === by || sy < Math.min(ay, by) || sy >= Math.max(ay, by)) continue;
          crossings.push([ax + ((sy - ay) / (by - ay)) * (bx - ax), ay < by ? 1 : -1]);
        }
        crossings.sort((first, second) => first[0] - second[0]);
        let winding = 0;
        for (let index = 0; index < crossings.length - 1; index += 1) {
          winding += crossings[index][1];
          if (winding === 0) continue;
          const from = Math.max(0, Math.ceil(crossings[index][0] - 0.5));
          const to = Math.min(fine - 1, Math.floor(crossings[index + 1][0] - 0.5));
          for (let column = from; column <= to; column += 1)
            paint(row * fine + column, colour, alpha);
        }
      }
    },
    /** Strokes a path with round caps and joins. */
    stroke(d, hex, width, { place, alpha = 1 }) {
      const colour = rgb(hex);
      const half = (width * place.scale * fine) / SIZE / 2;
      for (const line of flatten(d)) {
        const points = line.map((point) => map(point, place));
        const xs = points.map(([px]) => px);
        const ys = points.map(([, py]) => py);
        for (let row = Math.floor(Math.min(...ys) - half); row <= Math.max(...ys) + half; row += 1)
          for (
            let column = Math.floor(Math.min(...xs) - half);
            column <= Math.max(...xs) + half;
            column += 1
          ) {
            const [px, py] = [column + 0.5, row + 0.5];
            const near = points.slice(1).some(([bx, by], index) => {
              const [ax, ay] = points[index];
              const length = (bx - ax) ** 2 + (by - ay) ** 2;
              const t =
                length === 0
                  ? 0
                  : Math.max(
                      0,
                      Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / length),
                    );
              return (px - ax - t * (bx - ax)) ** 2 + (py - ay - t * (by - ay)) ** 2 <= half ** 2;
            });
            if (near && row >= 0 && row < fine && column >= 0 && column < fine)
              paint(row * fine + column, colour, alpha);
          }
      }
    },
    /** The picture as PNG rows: each pixel the mean of its samples, each row behind its filter byte. */
    rows() {
      const rows = Buffer.alloc((size * 3 + 1) * size);
      for (let y = 0; y < size; y += 1)
        for (let x = 0; x < size; x += 1)
          for (let channel = 0; channel < 3; channel += 1) {
            let sum = 0;
            for (let sy = 0; sy < SAMPLES; sy += 1)
              for (let sx = 0; sx < SAMPLES; sx += 1)
                sum += pixels[((y * SAMPLES + sy) * fine + x * SAMPLES + sx) * 3 + channel];
            rows[y * (size * 3 + 1) + 1 + x * 3 + channel] = Math.round(sum / SAMPLES ** 2);
          }
      return rows;
    },
  };
}

/** The Mascot's shapes as «Рупор» shows them: the waiting figure with happy eyes and its hat. */
function mascotShapes() {
  const { mascot } = JSON.parse(readFileSync(here('../decor/decor.json'), 'utf8'));
  return [...mascot.figure, ...mascot.shine, ...mascot.eyes.happy, ...mascot.hat];
}

/** One icon at `size` pixels, drawn from its entry in `app-icons.json`. */
function drawIcon(icon, size) {
  if (icon.mark !== undefined) {
    const picture = canvas(size, icon.mark.background);
    picture.fill(WEDGE, icon.mark.wedge);
    picture.fill(LETTER, icon.mark.letter);
    return picture.rows();
  }
  const { background, body, ink } = icon.mascot;
  const picture = canvas(size, background);
  const paints = { body, ink, accent: background };
  const paintOf = (paint) => paints[paint] ?? paint;
  for (const shape of mascotShapes()) {
    const options = { place: MASCOT_PLACE, alpha: shape.opacity ?? 1 };
    if ('fill' in shape) picture.fill(shape.path, paintOf(shape.fill), options);
    else picture.stroke(shape.path, paintOf(shape.stroke), shape.width, options);
  }
  return picture.rows();
}

/** The mark alone in `hex` on transparency, as RGBA PNG rows: the wedge with the S cut out of it. */
function drawCutMark(size, hex, place) {
  // Drawn white on black, a channel says how much of a pixel the mark covers.
  const picture = canvas(size, '#000000');
  picture.fill(WEDGE, '#FFFFFF', { place });
  picture.fill(LETTER, '#000000', { place });
  const covered = picture.rows();
  const colour = rgb(hex);
  const rows = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1)
    for (let x = 0; x < size; x += 1)
      rows.set(
        [...colour, covered[y * (size * 3 + 1) + 1 + x * 3]],
        y * (size * 4 + 1) + 1 + x * 4,
      );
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

/** PNG rows as a PNG file: opaque RGB, or RGBA with `alpha`. */
function png(size, rows, { alpha = false } = {}) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.writeUInt8(8, 8); // bits per channel
  header.writeUInt8(alpha ? 6 : 2, 9); // RGBA or RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const list = JSON.parse(readFileSync(here('app-icons/app-icons.json'), 'utf8'));
for (const icon of list.icons) {
  const full = png(SIZE, drawIcon(icon, SIZE));
  writeFileSync(here(`app-icons/${icon.id}.png`), full);
  writeFileSync(
    here(`app-icons/${icon.id}-preview.png`),
    png(PREVIEW_SIZE, drawIcon(icon, PREVIEW_SIZE)),
  );
  if (icon.id === list.default) writeFileSync(here('icon.png'), full);
}

const androidMarks = [
  { file: 'android-icon-foreground.png', size: SIZE, hex: '#140C0A', place: ADAPTIVE_PLACE },
  { file: 'android-icon-monochrome.png', size: SIZE, hex: '#FFFFFF', place: ADAPTIVE_PLACE },
  {
    file: 'notification-icon.png',
    size: NOTIFICATION_SIZE,
    hex: '#FFFFFF',
    place: NOTIFICATION_PLACE,
  },
];
for (const { file, size, hex, place } of androidMarks)
  writeFileSync(here(file), png(size, drawCutMark(size, hex, place), { alpha: true }));
