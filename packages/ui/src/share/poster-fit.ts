import { fitsHeight } from '../primitives/TextFit';
import { poster } from '../tokens';

/** A headline as measured: each word's width and a space's, as parts of the type's size. */
export interface HeadlineMeasure {
  readonly words: readonly number[];
  readonly space: number;
}

/** A headline as drawn: its size and how many words each line holds. */
export interface FittedHeadline {
  readonly size: number;
  readonly lines: readonly number[];
  /** Whether it fits its room's height; the text under it shrinks when not. */
  readonly fits: boolean;
}

/** Slack against rounding, so a line that fits is never broken. */
const SLACK = 1;

/** How many words stand on each line of a room this wide, set at `size`. */
function brokenAt({ words, space }: HeadlineMeasure, size: number, width: number): number[] {
  const lines: number[] = [];
  let used = 0;
  for (const word of words) {
    const wide = word * size;
    const last = lines.length - 1;
    if (last >= 0 && used + space * size + wide <= width) {
      lines[last] = (lines[last] ?? 0) + 1;
      used += space * size + wide;
    } else {
      lines.push(1);
      used = wide;
    }
  }
  return lines;
}

/** `words` as text broken into lines of as many words as `lines` says. */
export function brokenText(words: readonly string[], lines: readonly number[]): string {
  return lines
    .map((count, line) => {
      const before = lines.slice(0, line).reduce((sum, each) => sum + each, 0);
      return words.slice(before, before + count).join(' ');
    })
    .join('\n');
}

/**
 * The size and the lines of a poster's headline in its room (board 15 Б). One
 * word fills the line up to `wordSize`, and gives way to the height it has
 * down to the smallest phrase size. Several words take the largest of the
 * phrase sizes at which they fit whole. A word too wide even then shrinks
 * until it is whole. `unit` is the card's points in one of the board's.
 */
export function fitHeadline({
  measure,
  room,
  unit,
  wordSize,
  lineHeight,
}: {
  measure: HeadlineMeasure;
  room: { readonly width: number; readonly height: number };
  unit: number;
  wordSize: number;
  /** The type's line height as a part of its size. */
  lineHeight: number;
}): FittedHeadline {
  const width = room.width - SLACK;
  const widest = Math.max(...measure.words);
  const at = (size: number): FittedHeadline => {
    const lines = brokenAt(measure, size, width);
    return { size, lines, fits: fitsHeight(lines.length * lineHeight * size, room.height) };
  };
  const smallest = Math.min(...poster.phraseSizes) * unit;
  if (measure.words.length === 1) {
    const full = Math.min(wordSize * unit, width / widest);
    return at(Math.max(Math.min(full, smallest), Math.min(full, room.height / lineHeight)));
  }
  const whole = poster.phraseSizes
    .map((size) => size * unit)
    .filter((size) => widest * size <= width)
    .map(at)
    .find(({ fits }) => fits);
  return whole ?? at(Math.min(smallest, width / widest));
}
