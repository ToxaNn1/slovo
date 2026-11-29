import type { Scenario, Scene, Size } from '@slovo/contracts/studio';
import { FRAME_SIZES } from '@slovo/studio-scenes';

/** The colours of the prototype's two Themes (#2238). */
const PALETTES = {
  light: { bg: '#FFF4E6', ink: '#140C0A', muted: '#6B5D55', accent: '#FF3B2F', tile: '#FFFBF5' },
  dark: { bg: '#140C0A', ink: '#FFF4E6', muted: '#BDAE9F', accent: '#FF3B2F', tile: '#33241F' },
} as const;
type Palette = (typeof PALETTES)[keyof typeof PALETTES];

/** The scene on screen at `t` seconds and how far into it; the last scene holds past the end. */
export function sceneAt(scenario: Scenario, t: number): { scene: Scene; local: number } {
  let start = 0;
  for (const [index, scene] of scenario.scenes.entries()) {
    if (t < start + scene.dur || index === scenario.scenes.length - 1) {
      return { scene, local: Math.max(0, Math.min(t - start, scene.dur)) };
    }
    start += scene.dur;
  }
  throw new Error('a Scenario has at least one scene');
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const ease = (value: number) => 1 - (1 - clamp(value)) ** 3;

function wrap(c: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line === '' ? word : `${line} ${word}`;
    if (line !== '' && c.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line !== '') lines.push(line);
  return lines;
}

/** Draws a block of wrapped text centred at `cx` from `top`; returns its height. */
function block(
  c: CanvasRenderingContext2D,
  text: string,
  {
    cx,
    top,
    maxWidth,
    px,
    weight,
    color,
  }: { cx: number; top: number; maxWidth: number; px: number; weight: number; color: string },
): number {
  if (text === '') return 0;
  c.font = `${String(weight)} ${String(px)}px "Unbounded Variable", "Golos Text Variable", sans-serif`;
  c.fillStyle = color;
  c.textAlign = 'center';
  c.textBaseline = 'top';
  const lines = wrap(c, text, maxWidth);
  lines.forEach((line, i) => {
    c.fillText(line, cx, top + i * px * 1.2);
  });
  return lines.length * px * 1.2;
}

function rounded(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

function drawScene(
  c: CanvasRenderingContext2D,
  scene: Scene,
  local: number,
  pal: Palette,
  W: number,
  H: number,
) {
  const u = Math.min(W, H) / 1080;
  const cx = W / 2;
  const maxWidth = W * 0.84;
  let y = H * 0.3;
  const big = scene.type === 'shout' || scene.type === 'end' ? 120 : 88;
  if (scene.type === 'tiles') {
    const letters = Array.from(
      new Intl.Segmenter('uk', { granularity: 'grapheme' }).segment(scene.text.toUpperCase()),
      ({ segment }) => segment,
    )
      .filter((ch) => ch.trim() !== '')
      .slice(0, 12);
    const side = Math.min(150 * u, maxWidth / Math.max(1, letters.length) - 12 * u);
    const left = cx - (letters.length * (side + 12 * u) - 12 * u) / 2;
    letters.forEach((letter, i) => {
      const k = ease((local - 0.2 - i * 0.09) / 0.25);
      if (k <= 0) return;
      const x = left + i * (side + 12 * u);
      c.save();
      c.globalAlpha *= k;
      c.fillStyle = pal.tile;
      rounded(c, x, y, side, side, 18 * u);
      block(c, letter, {
        cx: x + side / 2,
        top: y + side * 0.18,
        maxWidth: side,
        px: side * 0.6,
        weight: 700,
        color: pal.ink,
      });
      c.restore();
    });
    y += side + 60 * u;
  } else {
    y += block(c, scene.text, {
      cx,
      top: y,
      maxWidth,
      px: big * u,
      weight: 700,
      color: scene.type === 'shout' ? pal.accent : pal.ink,
    });
    y += 40 * u;
  }
  c.save();
  c.globalAlpha *= ease((local - 0.4) / 0.4);
  y += block(c, scene.sub, { cx, top: y, maxWidth, px: 52 * u, weight: 500, color: pal.muted });
  c.restore();
  if (scene.type === 'question') {
    y += 50 * u;
    const reveal = local > scene.dur * 0.62;
    scene.options.forEach((option, i) => {
      const k = ease((local - 0.55 - i * 0.28) / 0.3);
      if (k <= 0) return;
      c.save();
      c.globalAlpha *= k;
      c.fillStyle = reveal && i === scene.correct ? pal.accent : pal.tile;
      rounded(c, cx - maxWidth / 2, y, maxWidth, 130 * u, 28 * u);
      block(c, option, {
        cx,
        top: y + 38 * u,
        maxWidth: maxWidth - 60 * u,
        px: 50 * u,
        weight: 600,
        color: pal.ink,
      });
      c.restore();
      y += 160 * u;
    });
  }
}

/** Draws the frame of a Scenario at `t` seconds on a canvas of its size: the browser fallback's picture. */
export function drawFrame(c: CanvasRenderingContext2D, scenario: Scenario, size: Size, t: number) {
  const { width: W, height: H } = FRAME_SIZES[size];
  const pal = PALETTES[scenario.theme];
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1;
  c.fillStyle = pal.bg;
  c.fillRect(0, 0, W, H);
  const { scene, local } = sceneAt(scenario, t);
  const isLast = scene === scenario.scenes.at(-1);
  const fadeIn = scene.type === 'end' ? 1 : ease(local / 0.3);
  const fadeOut = isLast ? 1 : 1 - clamp((local - (scene.dur - 0.22)) / 0.22);
  c.save();
  c.globalAlpha = fadeIn * fadeOut;
  c.translate(0, (1 - fadeIn) * 50);
  drawScene(c, scene, local, pal, W, H);
  c.restore();
}
