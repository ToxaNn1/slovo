import widths from '../assets/glyph-widths.json';

/** The two faces of the video: Unbounded for words, Onest for the rest. */
export type Face = 'word' | 'ui';

/** A face as it is measured: `word` is Unbounded Black, `ui` Onest Bold, `uiSemiBold` Onest SemiBold. */
export type MeasuredFace = keyof typeof widths;

/** The advance of a glyph the table lacks (an emoji, a rare sign), in em; wider than any it has. */
const UNKNOWN = 1.6;
/** The smallest size text shrinks to when even its `min` would leave the box. */
const FLOOR = 8;

/**
 * The width of one line of `text` at `size` pixels, from the fonts' own
 * advance widths (assets/glyph-widths.json); kerning only narrows it.
 */
export function textWidth(text: string, face: MeasuredFace, size: number): number {
  const table: Readonly<Record<string, number>> = widths[face];
  let em = 0;
  for (const char of text) em += table[char] ?? UNKNOWN;
  return em * size;
}

export interface FitOptions {
  readonly face: Face;
  /** The size to start from and the size to stop shrinking at, in pixels. */
  readonly max: number;
  readonly min: number;
  readonly width: number;
  readonly maxLines: number;
  readonly height?: number;
  /** Line height as a share of the size. */
  readonly lineHeight?: number;
}

export interface Fit {
  readonly size: number;
  readonly lines: readonly string[];
  readonly lineHeight: number;
  /** The block's height in pixels. */
  readonly height: number;
}

const step = (size: number) => Math.max(2, size * 0.05);

/** A word too wide for the line, broken into pieces that fit. */
function breakWord(word: string, face: Face, size: number, width: number): string[] {
  const pieces: string[] = [];
  let piece = '';
  for (const char of word) {
    if (piece && textWidth(piece + char, face, size) > width) {
      pieces.push(piece);
      piece = char;
    } else piece += char;
  }
  pieces.push(piece);
  return pieces;
}

/** The lines of `text` at `size`: its own line breaks, words wrapped, an over-wide word broken (`broken`). */
export function wrap(text: string, face: Face, size: number, width: number) {
  const lines: string[] = [];
  let broken = false;
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (textWidth(next, face, size) <= width) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      const pieces = breakWord(word, face, size, width);
      broken ||= pieces.length > 1;
      line = pieces.pop() ?? '';
      lines.push(...pieces);
    }
    lines.push(line);
  }
  return { lines, broken };
}

/**
 * The largest size from `max` down at which `text` takes at most `maxLines`
 * lines of `width` and at most `height`. Below `min` it keeps shrinking
 * only to stay inside the height: text is never cut.
 */
export function fitText(text: string, options: FitOptions): Fit {
  const { face, max, min, width, maxLines, height = Infinity, lineHeight = 1.12 } = options;
  const at = (size: number) => {
    const { lines, broken } = wrap(text, face, size, width);
    return { size, lines, lineHeight, height: lines.length * size * lineHeight, broken };
  };
  for (let size = max; size > min; size -= step(size)) {
    const fit = at(size);
    if (!fit.broken && fit.lines.length <= maxLines && fit.height <= height) return fit;
  }
  let fit = at(min);
  while (fit.height > height && fit.size > FLOOR)
    fit = at(Math.max(FLOOR, fit.size - step(fit.size)));
  return fit;
}

/** A word of a quote, placed on its line: `x` from the line's start. */
export interface RichToken {
  readonly text: string;
  readonly highlight: boolean;
  /** The word has a ___ blank, drawn after `before` and before `text`. */
  readonly blank: boolean;
  readonly before: string;
  readonly x: number;
  readonly width: number;
}

export interface RichFit {
  readonly size: number;
  readonly lines: readonly (readonly RichToken[])[];
  readonly lineHeight: number;
  readonly height: number;
}

/** The blank's width, in sizes. */
export const BLANK = 3.2;
const RICH_LINE = 1.32;

interface Token {
  readonly text: string;
  readonly before: string;
  readonly blank: boolean;
  readonly highlight: boolean;
}

/** The words of a quote: `[words]` are highlighted, `___` is the missing word. */
function tokens(text: string): Token[] {
  const out: Token[] = [];
  let open = false;
  for (const raw of text.split(/\s+/).filter(Boolean)) {
    const highlight: boolean = open || raw.includes('[');
    const bare = raw.replace(/[[\]]/g, '');
    const blank = /^([^_]*)_{2,}(.*)$/.exec(bare);
    out.push(
      blank
        ? { before: blank[1] ?? '', text: blank[2] ?? '', blank: true, highlight }
        : { before: '', text: bare, blank: false, highlight },
    );
    open = highlight && !raw.includes(']');
  }
  return out;
}

/** A quote fitted like `fitText`, in the ui face, its words placed on lines. */
export function fitRich(text: string, options: Omit<FitOptions, 'face' | 'lineHeight'>): RichFit {
  const { max, min, width, maxLines, height = Infinity } = options;
  const list = tokens(text);
  const at = (size: number): RichFit => {
    const space = textWidth(' ', 'ui', size);
    const lines: RichToken[][] = [[]];
    let x = 0;
    for (const token of list) {
      const w = token.blank
        ? textWidth(token.before, 'ui', size) + size * BLANK + textWidth(token.text, 'ui', size)
        : textWidth(token.text, 'ui', size);
      if (x > 0 && x + space + w > width) {
        lines.push([]);
        x = 0;
      }
      const left = x > 0 ? x + space : 0;
      lines.at(-1)?.push({ ...token, x: left, width: w });
      x = left + w;
    }
    return { size, lines, lineHeight: RICH_LINE, height: lines.length * size * RICH_LINE };
  };
  const fits = (fit: RichFit) =>
    fit.lines.length <= maxLines &&
    fit.height <= height &&
    fit.lines.every((line) => line.every((token) => token.x + token.width <= width));
  let fit = at(max);
  for (let size = max; size > min && !fits(fit);) {
    size = Math.max(min, size - step(size));
    fit = at(size);
  }
  while (!fits(fit) && fit.size > FLOOR) fit = at(Math.max(FLOOR, fit.size - step(fit.size)));
  return fit;
}
