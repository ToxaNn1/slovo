import type { MascotMood } from '@slovo/contracts/studio';

import decor from '../../../../editions/uk/decor/decor.json';
import { type Ground, PALETTES } from './colors';

const mascot = decor.mascot;

interface Shape {
  readonly path: string;
  readonly fill?: string;
  readonly stroke?: string;
  readonly width?: number;
  readonly opacity?: number;
}

/** A mood Рупор can show; '' (a scene without him) is never drawn. */
export type Mood = Exclude<MascotMood, ''>;

/** Рупор's height for a width, from his vector's proportions. */
export const ruporHeight = (width: number) => (width * mascot.height) / mascot.width;

const PAINTS: Readonly<Record<Ground, Readonly<Record<string, string>>>> = {
  cream: { body: PALETTES.light.accent, ink: PALETTES.light.ink, accent: PALETTES.light.accent },
  red: { body: PALETTES.light.bg, ink: PALETTES.light.ink, accent: PALETTES.light.ink },
  dark: { body: PALETTES.dark.accent, ink: PALETTES.dark.ink, accent: PALETTES.dark.accent },
};

/**
 * The Mascot Рупор drawn from the Edition's vector (decor.json), on cream
 * unless told otherwise: `wobble` rocks him on his foot (radians), `pulse`
 * swells his rays when he shouts or celebrates.
 */
export function Rupor({
  mood,
  width,
  ground = 'cream',
  wobble = 0,
  pulse = 1,
}: {
  mood: Mood;
  width: number;
  ground?: Ground;
  wobble?: number;
  pulse?: number;
}) {
  const paints = PAINTS[ground];
  const paint = (role: string) => paints[role] ?? role;
  const [px = 0, py = 0] = mascot.pivot;
  const shapes = (list: readonly Shape[]) =>
    list.map((shape, index) =>
      shape.fill !== undefined ? (
        <path key={index} d={shape.path} fill={paint(shape.fill)} opacity={shape.opacity ?? 1} />
      ) : (
        <path
          key={index}
          d={shape.path}
          fill="none"
          stroke={paint(shape.stroke ?? 'ink')}
          strokeWidth={shape.width ?? 2}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={shape.opacity ?? 1}
        />
      ),
    );
  const loud = mood === 'shouts' || mood === 'celebrates';
  return (
    <svg
      width={width}
      height={ruporHeight(width)}
      viewBox={`0 0 ${String(mascot.width)} ${String(mascot.height)}`}
      style={{ overflow: 'visible', display: 'block' }}
    >
      <g transform={`rotate(${String((wobble * 180) / Math.PI)} ${String(px)} ${String(py)})`}>
        {loud && (
          <g
            transform={`translate(${String(px)} ${String(py)}) scale(${String(pulse)}) translate(${String(-px)} ${String(-py)})`}
          >
            {shapes(mascot.rays)}
          </g>
        )}
        {shapes(mascot.figure)}
        {shapes(mascot.shine)}
        {shapes(mascot.eyes[mood])}
        {shapes(mascot.hat)}
        {mood === 'celebrates' && shapes(mascot.confetti)}
      </g>
    </svg>
  );
}
