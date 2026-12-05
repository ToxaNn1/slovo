import type { Size } from '@slovo/contracts/studio';

import { EASE, layout } from '../edition';

/*
 * The layout and motion helpers a free-style module is given, so the model
 * places text and moves things by measure instead of by guess: `fitText`,
 * `safe` (the safe zone of the frame, as every video keeps it) and `ease`. The backend's prompt
 * (`FREESTYLE_SYSTEM`) documents exactly these.
 */

export interface FitTextOptions {
  readonly width: number;
  readonly height: number;
  /** The most lines the text may break into at its spaces; 1 by default. */
  readonly maxLines?: number;
  /** A glyph's mean width in em: 0.6 suits a heavy face; lower it for a narrow one. */
  readonly charWidth?: number;
  /** The line height in em between lines. */
  readonly lineHeight?: number;
  readonly min?: number;
  readonly max?: number;
}

export interface FittedText {
  readonly fontSize: number;
  /** The text as it breaks, one string per line; draw each as its own line. */
  readonly lines: readonly string[];
}

const length = (words: readonly string[]) => words.join(' ').length;

/** The words broken into `count` lines so the longest line is as short as can be. */
function balanced(words: readonly string[], count: number): string[] {
  // best[i][k]: the shortest longest line of the first i words in k lines, and where its last line starts.
  const best: { longest: number; from: number }[][] = [[{ longest: 0, from: 0 }]];
  for (let i = 1; i <= words.length; i += 1) {
    const row: { longest: number; from: number }[] = [{ longest: Infinity, from: 0 }];
    for (let k = 1; k <= count; k += 1) {
      let pick = { longest: Infinity, from: 0 };
      for (let from = k - 1; from < i; from += 1) {
        const before = best[from]?.[k - 1]?.longest ?? Infinity;
        const longest = Math.max(before, length(words.slice(from, i)));
        if (longest < pick.longest) pick = { longest, from };
      }
      row.push(pick);
    }
    best.push(row);
  }
  const lines: string[] = [];
  let end = words.length;
  for (let k = count; k > 0; k -= 1) {
    const from = best[end]?.[k]?.from ?? 0;
    lines.unshift(words.slice(from, end).join(' '));
    end = from;
  }
  return lines;
}

/**
 * The largest font size at which a text fits a box, breaking it at its
 * spaces into at most `maxLines` lines when that gives larger type.
 */
export function fitText(text: string, options: FitTextOptions): FittedText {
  const { width, height, charWidth = 0.6, lineHeight = 1.15, min = 0, max = Infinity } = options;
  const words = text.trim().split(/\s+/).filter(Boolean);
  const most = Math.max(1, Math.min(options.maxLines ?? 1, words.length));
  let fitted: FittedText = { fontSize: 0, lines: [text] };
  for (let count = 1; count <= most; count += 1) {
    const lines = count === 1 ? [words.join(' ')] : balanced(words, count);
    const longest = Math.max(1, ...lines.map((line) => line.length));
    const size = Math.min(height / (1 + (count - 1) * lineHeight), width / (longest * charWidth));
    if (size > fitted.fontSize) fitted = { fontSize: size, lines };
  }
  // Rounded down to a tenth, so float noise never pushes the text past the box.
  const fontSize = Math.floor(fitted.fontSize * 10) / 10;
  return { ...fitted, fontSize: Math.min(max, Math.max(min, fontSize)) };
}

export interface SafeArea {
  /** The margins kept clear: the feed's buttons, captions and the phone's own edges. */
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
  /** The box inside them. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function sizeOf(width: number, height: number): Size {
  const ratio = width / height;
  if (ratio < 0.7) return '9:16';
  if (ratio < 0.9) return '4:5';
  if (ratio < 1.3) return '1:1';
  return '16:9';
}

/**
 * Where a module keeps its text and key subject: the safe zone every video of
 * the frame's size keeps (`layout`), scaled to the frame.
 */
export function safeArea(width: number, height: number): SafeArea {
  const zone = layout(sizeOf(width, height));
  const x = (value: number) => (value * width) / zone.width;
  const y = (value: number) => (value * height) / zone.height;
  const left = x(zone.safe.left);
  const right = width - x(zone.safe.right);
  const top = y(zone.safe.top);
  const bottom = height - y(zone.safe.bottom);
  return {
    top,
    right,
    bottom,
    left,
    x: left,
    y: top,
    width: width - left - right,
    height: height - top - bottom,
  };
}

/** The easing presets, for `interpolate(..., { easing: ease.out })`. */
export { EASE };
