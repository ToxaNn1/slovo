import { type FreestyleLook, MASCOT_MOODS } from '@slovo/contracts/studio';

import { FAMILIES, type Ground } from '../look';
import { type Mood, Rupor } from '../rupor';

const MOODS = MASCOT_MOODS.filter((mood): mood is Mood => mood !== '');
const GROUNDS: readonly Ground[] = ['cream', 'red', 'dark'];

const numberOr = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

/** `Rupor` as a module draws him: inside an SVG, his top-left corner at x, y. */
function RuporPart(props: Readonly<Record<string, unknown>>) {
  const mood = MOODS.find((known) => known === props['mood']) ?? 'waits';
  const ground = GROUNDS.find((known) => known === props['ground']) ?? 'cream';
  const x = numberOr(props['x'], 0);
  const y = numberOr(props['y'], 0);
  return (
    <g transform={`translate(${String(x)} ${String(y)})`}>
      <Rupor
        mood={mood}
        ground={ground}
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
