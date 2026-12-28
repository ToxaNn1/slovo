import { memo, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, {
  Circle,
  ClipPath,
  Defs,
  Ellipse,
  G,
  Line,
  Path,
  Pattern,
  Polygon,
} from 'react-native-svg';

import {
  coverArtBox,
  coverArtOf,
  type CoverArtDraw,
  type CoverArtShape,
  type CoverInk,
} from '../mix/category-cover-art';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';

/** The halftone spot the art stands on, in the art's box. */
const spot = { cx: 70, cy: 95, rx: 58, ry: 13, opacity: 0.7, step: 5, dot: 1.4 } as const;

/**
 * A Category's picture, the one drawing of it everywhere: on its cover of
 * «Мої Теми» and on its tile of the Dashboard's rail and of k1. A red halftone
 * spot and the Category's drawing over it, in its inks, or all of it `grey`
 * while the Category is out of the Mix. It fills the view it lies in, takes
 * no tap and is drawn again only when one of its props or the Theme changes.
 */
export const CategoryPicture = memo(function CategoryPicture({
  categoryId,
  grey = false,
  idPrefix,
}: {
  categoryId: string;
  grey?: boolean;
  /** Makes the picture's pattern and clip ids its own. */
  idPrefix: string;
}) {
  const { ink } = useTokens().colors;
  // The light scheme's in both Themes, as the drawings have them.
  const { background: cream, accent: red, ink: dark } = useSchemeColors('light');
  const art = coverArtOf(categoryId);
  const shapes = useMemo(() => {
    const inks: Record<CoverInk, string> = { cream, red, dark, ink };
    const paint = (of: CoverInk) => (grey ? greyOf(inks[of]) : inks[of]);
    return art.map((shape, at) => (
      <ArtShape key={at} shape={shape} paint={paint} id={`${idPrefix}-art-${String(at)}`} />
    ));
  }, [art, grey, ink, cream, red, dark, idPrefix]);
  const dotsId = `${idPrefix}-dots`;
  return (
    <Svg
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      width="100%"
      height="100%"
      viewBox={`0 0 ${String(coverArtBox.width)} ${String(coverArtBox.height)}`}
    >
      <Defs>
        <Pattern id={dotsId} width={spot.step} height={spot.step} patternUnits="userSpaceOnUse">
          <Circle
            cx={spot.step / 2}
            cy={spot.step / 2}
            r={spot.dot}
            fill={grey ? greyOf(red) : red}
          />
        </Pattern>
      </Defs>
      <Ellipse
        cx={spot.cx}
        cy={spot.cy}
        rx={spot.rx}
        ry={spot.ry}
        fill={`url(#${dotsId})`}
        opacity={spot.opacity}
      />
      {shapes}
    </Svg>
  );
});

/** One shape of a drawing, in the colours `paint` gives its inks. */
function ArtShape({
  shape: { draw, fill, stroke, opacity, transform, clip },
  paint,
  id,
}: {
  shape: CoverArtShape;
  paint: (ink: CoverInk) => string;
  /** The shape's test id, and the root of its clip's id. */
  id: string;
}) {
  const clipId = `${id}-clip`;
  const props: Painted = {
    testID: id,
    fill: fill === undefined ? 'none' : paint(fill),
    ...(stroke !== undefined && {
      stroke: paint(stroke.ink),
      strokeWidth: stroke.width,
      strokeLinecap: stroke.cap ?? 'butt',
      strokeLinejoin: stroke.join ?? 'miter',
      ...(stroke.dash !== undefined && { strokeDasharray: [...stroke.dash] }),
    }),
    ...(opacity !== undefined && { opacity }),
    ...(transform !== undefined && { transform }),
  };
  const drawn = drawOf(draw, props);
  if (clip === undefined) return drawn;
  return (
    <>
      <Defs>
        <ClipPath id={clipId}>
          <Path d={rectPath(clip)} />
        </ClipPath>
      </Defs>
      <G clipPath={`url(#${clipId})`}>{drawn}</G>
    </>
  );
}

interface Painted {
  testID: string;
  fill: string;
  stroke?: string;
  strokeWidth?: number;
  strokeLinecap?: 'butt' | 'round';
  strokeLinejoin?: 'miter' | 'round';
  strokeDasharray?: number[];
  opacity?: number;
  transform?: string;
}

function drawOf(draw: CoverArtDraw, props: Painted) {
  switch (draw.kind) {
    case 'path':
      return <Path d={draw.d} {...props} />;
    case 'polygon':
      return <Polygon points={draw.points} {...props} />;
    case 'circle':
      return <Circle cx={draw.cx} cy={draw.cy} r={draw.r} {...props} />;
    case 'ellipse':
      return <Ellipse cx={draw.cx} cy={draw.cy} rx={draw.rx} ry={draw.ry} {...props} />;
    case 'rect':
      return <Path d={rectPath(draw)} {...props} />;
    case 'line':
      return <Line x1={draw.x1} y1={draw.y1} x2={draw.x2} y2={draw.y2} {...props} />;
  }
}

/** A rectangle, its corners rounded by `rx`, as a path. */
function rectPath({
  x,
  y,
  width,
  height,
  rx = 0,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  rx?: number | undefined;
}): string {
  const r = Math.min(rx, width / 2, height / 2);
  const arc = (dx: number, dy: number) => (r > 0 ? ['a', r, r, 0, 0, 1, dx, dy] : []);
  return [
    ['M', x + r, y, 'h', width - 2 * r],
    arc(r, r),
    ['v', height - 2 * r],
    arc(-r, r),
    ['h', 2 * r - width],
    arc(-r, -r),
    ['v', 2 * r - height],
    arc(r, -r),
    ['Z'],
  ]
    .flat()
    .join(' ');
}

/** A `#rrggbb` colour's grey of the same lightness. */
function greyOf(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  if (r === undefined || g === undefined || b === undefined || Number.isNaN(r + g + b)) return hex;
  const grey = Math.round(0.299 * r + 0.587 * g + 0.114 * b)
    .toString(16)
    .padStart(2, '0');
  return `#${grey}${grey}${grey}`;
}
