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

/** One shape of Рупор with its paint resolved for a ground: filled, or a round-capped line. */
export type PaintedShape =
  | {
      readonly kind: 'fill';
      readonly path: string;
      readonly fill: string;
      readonly opacity: number;
    }
  | {
      readonly kind: 'stroke';
      readonly path: string;
      readonly stroke: string;
      readonly width: number;
      readonly opacity: number;
    };

/** A mood Рупор can show; '' (a scene without him) is never drawn. */
export type Mood = Exclude<MascotMood, ''>;

/** The frame of his vector: its size and the point on his foot he rocks around. */
export const RUPOR_FRAME = {
  width: mascot.width,
  height: mascot.height,
  pivot: mascot.pivot,
} as const;

/** Рупор's height for a width, from his vector's proportions. */
export const ruporHeight = (width: number) => (width * mascot.height) / mascot.width;

const PAINTS: Readonly<Record<Ground, Readonly<Record<string, string>>>> = {
  cream: { body: PALETTES.light.accent, ink: PALETTES.light.ink, accent: PALETTES.light.accent },
  red: { body: PALETTES.light.bg, ink: PALETTES.light.ink, accent: PALETTES.light.ink },
  dark: { body: PALETTES.dark.accent, ink: PALETTES.dark.ink, accent: PALETTES.dark.accent },
};

/**
 * Рупор in a mood on a ground, as painted shapes in his vector's frame: the
 * rays he sends out when he shouts or celebrates, then the rest of him.
 */
export function ruporShapes(
  mood: Mood,
  ground: Ground,
): { readonly rays: readonly PaintedShape[]; readonly body: readonly PaintedShape[] } {
  const paints = PAINTS[ground];
  const paint = (role: string) => paints[role] ?? role;
  const painted = (list: readonly Shape[]): PaintedShape[] =>
    list.map((shape) =>
      shape.fill !== undefined
        ? { kind: 'fill', path: shape.path, fill: paint(shape.fill), opacity: shape.opacity ?? 1 }
        : {
            kind: 'stroke',
            path: shape.path,
            stroke: paint(shape.stroke ?? 'ink'),
            width: shape.width ?? 2,
            opacity: shape.opacity ?? 1,
          },
    );
  const loud = mood === 'shouts' || mood === 'celebrates';
  return {
    rays: loud ? painted(mascot.rays) : [],
    body: painted([
      ...mascot.figure,
      ...mascot.shine,
      ...mascot.eyes[mood],
      ...mascot.hat,
      ...(mood === 'celebrates' ? mascot.confetti : []),
    ]),
  };
}

function Paths({ shapes }: { shapes: readonly PaintedShape[] }) {
  return shapes.map((shape, index) =>
    shape.kind === 'fill' ? (
      <path key={index} d={shape.path} fill={shape.fill} opacity={shape.opacity} />
    ) : (
      <path
        key={index}
        d={shape.path}
        fill="none"
        stroke={shape.stroke}
        strokeWidth={shape.width}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={shape.opacity}
      />
    ),
  );
}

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
  const { rays, body } = ruporShapes(mood, ground);
  const [px = 0, py = 0] = mascot.pivot;
  return (
    <svg
      width={width}
      height={ruporHeight(width)}
      viewBox={`0 0 ${String(mascot.width)} ${String(mascot.height)}`}
      style={{ overflow: 'visible', display: 'block' }}
    >
      <g transform={`rotate(${String((wobble * 180) / Math.PI)} ${String(px)} ${String(py)})`}>
        {rays.length > 0 && (
          <g
            transform={`translate(${String(px)} ${String(py)}) scale(${String(pulse)}) translate(${String(-px)} ${String(-py)})`}
          >
            <Paths shapes={rays} />
          </g>
        )}
        <Paths shapes={body} />
      </g>
    </svg>
  );
}
