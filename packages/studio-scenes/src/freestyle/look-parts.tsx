import { type FreestyleLook, MASCOT_MOODS } from '@slovo/contracts/studio';

import { FAMILIES } from '../look';
import { type Mood, Rupor } from '../rupor';

const MOODS = MASCOT_MOODS.filter((mood): mood is Mood => mood !== '');

const numberOr = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

/**
 * `Rupor` as a module draws him: inside an SVG, his top-left corner at x, y,
 * always in his own colours (red body, dark handle, rim and hat). The scenes'
 * grounds repaint him for their own red and dark backgrounds; a module's
 * background is its own, so a ground it named turned his handle and rim into
 * cream bars and his body into the background (01.12).
 */
function RuporPart(props: Readonly<Record<string, unknown>>) {
  const mood = MOODS.find((known) => known === props['mood']) ?? 'waits';
  const x = numberOr(props['x'], 0);
  const y = numberOr(props['y'], 0);
  return (
    <g transform={`translate(${String(x)} ${String(y)})`}>
      <Rupor
        mood={mood}
        ground="cream"
        width={Math.max(1, numberOr(props['width'], 240))}
        wobble={numberOr(props['wobble'], 0)}
        pulse={numberOr(props['pulse'], 1)}
      />
    </g>
  );
}

/**
 * What a free-style module gets for its look besides the palette: nothing
 * for a clean canvas; `Rupor` and our fonts for our style.
 */
export function lookParts(look: FreestyleLook): {
  readonly Rupor?: typeof RuporPart;
  readonly fonts?: { readonly word: string; readonly ui: string };
} {
  return look === 'slovo'
    ? { Rupor: RuporPart, fonts: { word: FAMILIES.word, ui: FAMILIES.ui } }
    : {};
}
