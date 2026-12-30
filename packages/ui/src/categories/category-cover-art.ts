/**
 * The drawn covers of the Categories of Words on «Мої Теми» (owner's choice
 * 25.12, mock-up A), by Category id, each on a 140 by 110 box. A shape is
 * painted in the cover's inks: `cream`, `red` and `dark` are the light
 * scheme's background, accent and ink in both Themes, `ink` is the Theme's.
 * A shape without `fill` or `stroke` has none.
 *
 * The ids are the uk Edition's: the art belongs with its Decor, whose
 * Category art (`CategoryArtSchema`) holds only a two-shape pictogram on a
 * 100 grid, so it stays here until the Decor takes it.
 */
export type CoverInk = 'cream' | 'red' | 'dark' | 'ink';

export type CoverArtDraw =
  | { readonly kind: 'path'; readonly d: string }
  | { readonly kind: 'polygon'; readonly points: string }
  | { readonly kind: 'circle'; readonly cx: number; readonly cy: number; readonly r: number }
  | {
      readonly kind: 'ellipse';
      readonly cx: number;
      readonly cy: number;
      readonly rx: number;
      readonly ry: number;
    }
  | {
      readonly kind: 'rect';
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly rx?: number;
    }
  | {
      readonly kind: 'line';
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
    };

export interface CoverArtShape {
  readonly draw: CoverArtDraw;
  readonly fill?: CoverInk;
  /** Its line: butt caps and mitred joins unless it says round. */
  readonly stroke?: {
    readonly ink: CoverInk;
    readonly width: number;
    readonly cap?: 'round';
    readonly join?: 'round';
    readonly dash?: readonly number[];
  };
  readonly opacity?: number;
  /** An SVG transform list, outermost first. */
  readonly transform?: string;
  /** The box the shape is cut to, in the cover's units. */
  readonly clip?: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
}

export type CoverArt = readonly CoverArtShape[];

/** The cover's box, which every shape is drawn on. */
export const coverArtBox = { width: 140, height: 110 } as const;

/**
 * The cover of a Category no art is drawn for: a plain blank card, never
 * another Category's picture.
 */
export const fallbackCoverArt: CoverArt = [
  {
    draw: { kind: 'rect', x: 40, y: 22, width: 60, height: 70, rx: 6 },
    fill: 'cream',
    stroke: { ink: 'dark', width: 2, join: 'round' },
  },
  {
    draw: { kind: 'path', d: 'M52 42 h36 M52 54 h36 M52 66 h22' },
    stroke: { ink: 'dark', width: 2.6, cap: 'round' },
  },
];

export const categoryCoverArt: Readonly<Record<string, CoverArt>> = {
  'human-body': [
    {
      draw: { kind: 'path', d: 'M32 104 C32 84 48 77 61 74 L79 74 C92 77 108 84 108 104 Z' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M61 56 L61 76 Q70 86 79 76 L79 56 Z' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M58 78 Q70 94 82 78' },
      stroke: { ink: 'red', width: 4.5, cap: 'round', dash: [0.1, 5.6] },
    },
    {
      draw: { kind: 'path', d: 'M53 81 Q70 107 87 81' },
      stroke: { ink: 'red', width: 4.5, cap: 'round', dash: [0.1, 5.6] },
    },
    {
      draw: {
        kind: 'path',
        d: 'M42 92 l4 -4 4 4 -4 4z M90 92 l4 -4 4 4 -4 4z M42 101 l4 -4 4 4 -4 4z M90 101 l4 -4 4 4 -4 4z',
      },
      fill: 'red',
    },
    {
      draw: { kind: 'ellipse', cx: 70, cy: 43, rx: 17.5, ry: 21 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: {
        kind: 'path',
        d: 'M52 42 C52 22 88 22 88 42 C82 36 74 33 70 28 C66 33 58 36 52 42 Z',
      },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'ellipse', cx: 50.2, cy: 33.4, rx: 6.6, ry: 4.6 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(248 50.2 33.4)',
    },
    {
      draw: { kind: 'ellipse', cx: 52.4, cy: 26.9, rx: 6.6, ry: 4.6 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(268 52.4 26.9)',
    },
    {
      draw: { kind: 'ellipse', cx: 56.9, cy: 21.7, rx: 6.6, ry: 4.6 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(289 56.9 21.7)',
    },
    {
      draw: { kind: 'ellipse', cx: 63, cy: 18.2, rx: 6.6, ry: 4.6 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(310 63.0 18.2)',
    },
    {
      draw: { kind: 'ellipse', cx: 70, cy: 17, rx: 6.6, ry: 4.6 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(330 70.0 17.0)',
    },
    {
      draw: { kind: 'ellipse', cx: 77, cy: 18.2, rx: 6.6, ry: 4.6 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(350 77.0 18.2)',
    },
    {
      draw: { kind: 'ellipse', cx: 83.1, cy: 21.7, rx: 6.6, ry: 4.6 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(371 83.1 21.7)',
    },
    {
      draw: { kind: 'ellipse', cx: 87.6, cy: 26.9, rx: 6.6, ry: 4.6 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(392 87.6 26.9)',
    },
    {
      draw: { kind: 'ellipse', cx: 89.8, cy: 33.4, rx: 6.6, ry: 4.6 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(412 89.8 33.4)',
    },
    {
      draw: {
        kind: 'path',
        d: 'M58 46 q4 3.4 8 0 M74 46 q4 3.4 8 0 M58 40 q4 -3 8 -1 M74 39 q4 -2 8 1 M70 45 l-2 7 h3',
      },
      stroke: { ink: 'dark', width: 1.7, cap: 'round' },
    },
    { draw: { kind: 'path', d: 'M65 57 q2.5 -2 5 0 q2.5 -2 5 0 q-5 5 -10 0z' }, fill: 'red' },
    { draw: { kind: 'circle', cx: 62, cy: 53, r: 2.6 }, fill: 'red', opacity: 0.55 },
    { draw: { kind: 'circle', cx: 78, cy: 53, r: 2.6 }, fill: 'red', opacity: 0.55 },
  ],
  'emotions-character': [
    {
      draw: {
        kind: 'path',
        d: 'M70 98 L31 57 C17 41 26 18 46 18 C58 18 66 25 70 33 C74 25 82 18 94 18 C114 18 123 41 109 57 Z',
      },
      fill: 'ink',
      transform: 'translate(7 5)',
    },
    {
      draw: {
        kind: 'path',
        d: 'M70 98 L31 57 C17 41 26 18 46 18 C58 18 66 25 70 33 C74 25 82 18 94 18 C114 18 123 41 109 57 Z',
      },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: {
        kind: 'path',
        d: 'M70 98 L31 57 C17 41 26 18 46 18 C58 18 66 25 70 33 C74 25 82 18 94 18 C114 18 123 41 109 57 Z',
      },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      clip: { x: 0, y: 0, width: 70, height: 110 },
    },
    { draw: { kind: 'path', d: 'M70 33 L70 98' }, stroke: { ink: 'dark', width: 2, cap: 'round' } },
    {
      draw: { kind: 'path', d: 'M42 45 q7 -9 14 0' },
      stroke: { ink: 'dark', width: 3.4, cap: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M83 37 L99 43' },
      stroke: { ink: 'dark', width: 3.4, cap: 'round' },
    },
    { draw: { kind: 'circle', cx: 91, cy: 48, r: 3.4 }, fill: 'dark' },
    {
      draw: { kind: 'path', d: 'M49 60 Q59 74 70 65 Q81 56 90 66' },
      stroke: { ink: 'dark', width: 3.4, cap: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M98 53 q5 8 0 10 q-5 -2 0 -10z' },
      fill: 'red',
      stroke: { ink: 'dark', width: 1.4, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M37 32 q3 -6 9 -6' },
      stroke: { ink: 'ink', width: 3, cap: 'round' },
    },
  ],
  'nature-weather': [
    {
      draw: { kind: 'line', x1: 42, y1: 32, x2: 48, y2: 32 },
      stroke: { ink: 'red', width: 2.4, cap: 'round' },
    },
    {
      draw: { kind: 'line', x1: 39.7, y1: 40.5, x2: 44.9, y2: 43.5 },
      stroke: { ink: 'red', width: 2.4, cap: 'round' },
    },
    {
      draw: { kind: 'line', x1: 33.5, y1: 46.7, x2: 36.5, y2: 51.9 },
      stroke: { ink: 'red', width: 2.4, cap: 'round' },
    },
    {
      draw: { kind: 'line', x1: 25, y1: 49, x2: 25, y2: 55 },
      stroke: { ink: 'red', width: 2.4, cap: 'round' },
    },
    {
      draw: { kind: 'line', x1: 16.5, y1: 46.7, x2: 13.5, y2: 51.9 },
      stroke: { ink: 'red', width: 2.4, cap: 'round' },
    },
    {
      draw: { kind: 'line', x1: 10.3, y1: 40.5, x2: 5.1, y2: 43.5 },
      stroke: { ink: 'red', width: 2.4, cap: 'round' },
    },
    {
      draw: { kind: 'line', x1: 8, y1: 32, x2: 2, y2: 32 },
      stroke: { ink: 'red', width: 2.4, cap: 'round' },
    },
    {
      draw: { kind: 'line', x1: 10.3, y1: 23.5, x2: 5.1, y2: 20.5 },
      stroke: { ink: 'red', width: 2.4, cap: 'round' },
    },
    {
      draw: { kind: 'line', x1: 16.5, y1: 17.3, x2: 13.5, y2: 12.1 },
      stroke: { ink: 'red', width: 2.4, cap: 'round' },
    },
    {
      draw: { kind: 'line', x1: 25, y1: 15, x2: 25, y2: 9 },
      stroke: { ink: 'red', width: 2.4, cap: 'round' },
    },
    {
      draw: { kind: 'line', x1: 33.5, y1: 17.3, x2: 36.5, y2: 12.1 },
      stroke: { ink: 'red', width: 2.4, cap: 'round' },
    },
    {
      draw: { kind: 'line', x1: 39.7, y1: 23.5, x2: 44.9, y2: 20.5 },
      stroke: { ink: 'red', width: 2.4, cap: 'round' },
    },
    {
      draw: { kind: 'circle', cx: 25, cy: 32, r: 12.5 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'polygon', points: '60,94 90,48 122,94' },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'polygon', points: '14,94 54,26 96,94' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'polygon', points: '54,26 96,94 60,94 66,78 56,66 62,52' },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M40 50 l6 7 6 -6 5 7 6 -5' },
      stroke: { ink: 'dark', width: 2, cap: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M30 80 l6 -9 M39 84 l7 -10 M27 90 l3 -5' },
      stroke: { ink: 'dark', width: 2, cap: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M12 44 q-1 -9 9 -9 q3 -9 12 -6 q9 -1 8 8 q6 1 4 7 z' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'translate(64 -21)',
    },
    {
      draw: { kind: 'path', d: 'M17 50 l-3 7 M26 50 l-3 7 M35 50 l-3 7' },
      stroke: { ink: 'red', width: 2.4, cap: 'round' },
      transform: 'translate(64 -21)',
    },
    {
      draw: { kind: 'polygon', points: '108,58 98,76 104,76 95,90 121,90 112,76 118,76' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    { draw: { kind: 'path', d: 'M108 90 v8' }, stroke: { ink: 'dark', width: 4, cap: 'round' } },
  ],
  'household-crafts': [
    {
      draw: { kind: 'path', d: 'M36 34 v-18 h11 v18 z' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M41 12 q6 -5 0 -9 q-6 -4 -14 1' },
      stroke: { ink: 'ink', width: 2.6, cap: 'round' },
    },
    {
      draw: { kind: 'rect', x: 30, y: 50, width: 80, height: 46 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M18 56 Q26 26 44 20 L96 20 Q114 26 122 56 Q70 48 18 56 Z' },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: {
        kind: 'path',
        d: 'M34 48 q4 -14 13 -24 M50 47 q3 -14 8 -24 M66 46 v-22 M82 47 q-1 -14 -5 -23 M98 49 q-2 -14 -10 -25 M110 51 q-2 -13 -11 -22',
      },
      stroke: { ink: 'dark', width: 1.6, cap: 'round' },
    },
    {
      draw: { kind: 'rect', x: 62, y: 64, width: 17, height: 32 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    { draw: { kind: 'circle', cx: 75, cy: 81, r: 1.6 }, fill: 'dark' },
    {
      draw: { kind: 'rect', x: 39, y: 63, width: 13, height: 15 },
      fill: 'dark',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'rect', x: 33.5, y: 62, width: 6, height: 17 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'rect', x: 51.5, y: 62, width: 6, height: 17 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'rect', x: 89, y: 63, width: 13, height: 15 },
      fill: 'dark',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'rect', x: 83.5, y: 62, width: 6, height: 17 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'rect', x: 101.5, y: 62, width: 6, height: 17 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M45.500 63 v15 M39 70 h13 M95.500 63 v15 M89 70 h13' },
      stroke: { ink: 'ink', width: 1.4, cap: 'round' },
    },
    { draw: { kind: 'path', d: 'M124 98 V74' }, stroke: { ink: 'ink', width: 2.6, cap: 'round' } },
    {
      draw: { kind: 'circle', cx: 124, cy: 69, r: 8.5 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    { draw: { kind: 'circle', cx: 124, cy: 69, r: 3.8 }, fill: 'dark' },
    { draw: { kind: 'path', d: 'M124 86 q7 -1 8 -7 q-8 0 -8 7' }, fill: 'cream' },
    {
      draw: { kind: 'path', d: 'M8 98 v-17 l3 -4 3 4 v17z M17 98 v-17 l3 -4 3 4 v17z' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    { draw: { kind: 'path', d: 'M5 88 h22' }, stroke: { ink: 'dark', width: 2, cap: 'round' } },
  ],
  technology: [
    {
      draw: {
        kind: 'polygon',
        points:
          '93.9,50.2 102.6,52.7 102.6,63.3 93.9,65.8 93.7,66.6 99.7,73.4 94.0,82.2 85.3,79.6 84.7,80.2 86.0,89.1 76.4,93.5 70.5,86.6 69.7,86.8 66.0,95.0 55.6,93.5 54.3,84.5 53.6,84.2 46.0,89.1 38.0,82.2 41.8,74.0 41.4,73.3 32.3,73.4 29.4,63.3 37.0,58.4 37.0,57.6 29.4,52.7 32.3,42.6 41.4,42.7 41.8,42.0 38.0,33.8 46.0,26.9 53.6,31.8 54.3,31.5 55.6,22.5 66.0,21.0 69.7,29.2 70.5,29.4 76.4,22.5 86.0,26.9 84.7,35.8 85.3,36.4 94.0,33.8 99.7,42.6 93.7,49.4',
      },
      fill: 'ink',
      transform: 'translate(6 5)',
    },
    {
      draw: {
        kind: 'polygon',
        points:
          '93.9,50.2 102.6,52.7 102.6,63.3 93.9,65.8 93.7,66.6 99.7,73.4 94.0,82.2 85.3,79.6 84.7,80.2 86.0,89.1 76.4,93.5 70.5,86.6 69.7,86.8 66.0,95.0 55.6,93.5 54.3,84.5 53.6,84.2 46.0,89.1 38.0,82.2 41.8,74.0 41.4,73.3 32.3,73.4 29.4,63.3 37.0,58.4 37.0,57.6 29.4,52.7 32.3,42.6 41.4,42.7 41.8,42.0 38.0,33.8 46.0,26.9 53.6,31.8 54.3,31.5 55.6,22.5 66.0,21.0 69.7,29.2 70.5,29.4 76.4,22.5 86.0,26.9 84.7,35.8 85.3,36.4 94.0,33.8 99.7,42.6 93.7,49.4',
      },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'circle', cx: 66, cy: 58, r: 20 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'line', x1: 71.7, y1: 59.8, x2: 85.1, y2: 63.9 },
      stroke: { ink: 'dark', width: 4, cap: 'round' },
    },
    {
      draw: { kind: 'line', x1: 66.1, y1: 64, x2: 66.3, y2: 78 },
      stroke: { ink: 'dark', width: 4, cap: 'round' },
    },
    {
      draw: { kind: 'line', x1: 60.3, y1: 59.9, x2: 47.1, y2: 64.4 },
      stroke: { ink: 'dark', width: 4, cap: 'round' },
    },
    {
      draw: { kind: 'line', x1: 62.4, y1: 53.2, x2: 54, y2: 42 },
      stroke: { ink: 'dark', width: 4, cap: 'round' },
    },
    {
      draw: { kind: 'line', x1: 69.5, y1: 53.1, x2: 77.5, y2: 41.7 },
      stroke: { ink: 'dark', width: 4, cap: 'round' },
    },
    {
      draw: { kind: 'circle', cx: 66, cy: 58, r: 7.5 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    { draw: { kind: 'circle', cx: 66, cy: 58, r: 2.5 }, fill: 'dark' },
    {
      draw: {
        kind: 'polygon',
        points:
          '31.2,23.6 37.7,24.5 37.7,31.5 31.2,32.4 31.0,32.8 35.0,38.0 30.0,43.0 24.8,39.0 24.4,39.2 23.5,45.7 16.5,45.7 15.6,39.2 15.2,39.0 10.0,43.0 5.0,38.0 9.0,32.8 8.8,32.4 2.3,31.5 2.3,24.5 8.8,23.6 9.0,23.2 5.0,18.0 10.0,13.0 15.2,17.0 15.6,16.8 16.5,10.3 23.5,10.3 24.4,16.8 24.8,17.0 30.0,13.0 35.0,18.0 31.0,23.2',
      },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'circle', cx: 20, cy: 28, r: 5 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: {
        kind: 'polygon',
        points:
          '123.2,76.3 128.6,76.9 128.6,83.1 123.2,83.7 123.0,84.1 125.9,88.7 121.1,92.6 117.2,88.7 116.8,88.8 115.0,94.0 108.9,92.6 109.5,87.2 109.2,86.9 104.1,88.7 101.4,83.1 106.0,80.2 106.0,79.8 101.4,76.9 104.1,71.3 109.2,73.1 109.5,72.8 108.9,67.4 115.0,66.0 116.8,71.2 117.2,71.3 121.1,67.4 125.9,71.3 123.0,75.9',
      },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'circle', cx: 115, cy: 80, r: 3.8 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
  ],
  science: [
    {
      draw: { kind: 'circle', cx: 28, cy: 32, r: 12 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'ellipse', cx: 28, cy: 32, rx: 21, ry: 5.5 },
      stroke: { ink: 'ink', width: 3, cap: 'round' },
      transform: 'rotate(-20 28 32)',
    },
    { draw: { kind: 'path', d: 'M17 28 A12 12 0 0 1 39 27' }, fill: 'red' },
    {
      draw: {
        kind: 'path',
        d: 'M58 16 V44 L34 88 Q30 98 41 98 L99 98 Q110 98 106 88 L82 44 V16 Z',
      },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: {
        kind: 'path',
        d: 'M46.500 66 Q58 60 70 66 T93.500 66 L106 88 Q110 98 99 98 L41 98 Q30 98 34 88 Z',
      },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'rect', x: 53, y: 10, width: 34, height: 8, rx: 3 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'circle', cx: 62, cy: 80, r: 5 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'circle', cx: 80, cy: 86, r: 3.6 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'circle', cx: 74, cy: 73, r: 2.6 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'circle', cx: 72, cy: 50, r: 3.4 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'circle', cx: 66, cy: 36, r: 2.4 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    { draw: { kind: 'path', d: 'M64 24 V44' }, stroke: { ink: 'dark', width: 1.8, cap: 'round' } },
    {
      draw: {
        kind: 'path',
        d: 'M117 46 l2.600 6.400 6.400 2.600 -6.400 2.600 -2.600 6.400 -2.600 -6.400 -6.400 -2.600 6.400 -2.600z M20 62 l1.800 4.200 4.200 1.800 -4.200 1.800 -1.800 4.200 -1.800 -4.200 -4.200 -1.800 4.200 -1.800z',
      },
      fill: 'red',
    },
  ],
  actions: [
    {
      draw: { kind: 'path', d: 'M6 40 H34 M2 56 H26 M10 72 H30' },
      stroke: { ink: 'ink', width: 3.4, cap: 'round' },
    },
    {
      draw: {
        kind: 'path',
        d: 'M52 8 H88 L86 52 Q88 62 104 65 Q124 68 124 82 V88 H52 Q47 88 48 82 Q54 48 52 8 Z',
      },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(-14 74 56)',
    },
    {
      draw: { kind: 'path', d: 'M49 8 H91 V24 H49 Z' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(-14 74 56)',
    },
    {
      draw: { kind: 'path', d: 'M55 20 l5 -8 5 8 5 -8 5 8 5 -8 5 8' },
      stroke: { ink: 'red', width: 2.6, cap: 'round' },
      transform: 'rotate(-14 74 56)',
    },
    {
      draw: { kind: 'path', d: 'M70 58 q10 6 18 4 M69 66 q10 6 20 4' },
      stroke: { ink: 'dark', width: 2, cap: 'round' },
      transform: 'rotate(-14 74 56)',
    },
    {
      draw: { kind: 'path', d: 'M48 86 H125 V93 H84 L80 90 L78 98 H50 Z' },
      fill: 'dark',
      transform: 'rotate(-14 74 56)',
    },
    {
      draw: {
        kind: 'path',
        d: 'M22 98 q-10 0 -10 -8 q0 -8 9 -8 q3 -9 12 -7 q8 2 7 10 q8 1 7 7 q-1 6 -8 6 z',
      },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M122 50 l11 -5 M112 44 l5 -7' },
      stroke: { ink: 'ink', width: 3.4, cap: 'round' },
    },
  ],
  qualities: [
    {
      draw: { kind: 'ellipse', cx: 42, cy: 50, rx: 27, ry: 36 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M17 38 Q42 47 67 38 M15.500 52 Q42 62 68.500 52' },
      stroke: { ink: 'dark', width: 2, cap: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M17 41 l6 9 5 -7 6 9 6 -8 6 8 6 -9 5 7 8 -9' },
      stroke: { ink: 'cream', width: 2.6, cap: 'round', join: 'round' },
    },
    { draw: { kind: 'ellipse', cx: 42, cy: 21.5, rx: 2.6, ry: 4 }, fill: 'cream' },
    {
      draw: { kind: 'ellipse', cx: 42, cy: 21.5, rx: 2.6, ry: 4 },
      fill: 'cream',
      transform: 'rotate(72 42 27)',
    },
    {
      draw: { kind: 'ellipse', cx: 42, cy: 21.5, rx: 2.6, ry: 4 },
      fill: 'cream',
      transform: 'rotate(144 42 27)',
    },
    {
      draw: { kind: 'ellipse', cx: 42, cy: 21.5, rx: 2.6, ry: 4 },
      fill: 'cream',
      transform: 'rotate(216 42 27)',
    },
    {
      draw: { kind: 'ellipse', cx: 42, cy: 21.5, rx: 2.6, ry: 4 },
      fill: 'cream',
      transform: 'rotate(288 42 27)',
    },
    { draw: { kind: 'circle', cx: 42, cy: 27, r: 2 }, fill: 'dark' },
    {
      draw: { kind: 'ellipse', cx: 88, cy: 59, rx: 20, ry: 27 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    { draw: { kind: 'circle', cx: 80, cy: 50, r: 4 }, fill: 'red' },
    { draw: { kind: 'circle', cx: 94, cy: 46, r: 4 }, fill: 'red' },
    { draw: { kind: 'circle', cx: 88, cy: 60, r: 4 }, fill: 'red' },
    { draw: { kind: 'circle', cx: 76, cy: 66, r: 4 }, fill: 'red' },
    { draw: { kind: 'circle', cx: 99, cy: 64, r: 4 }, fill: 'red' },
    { draw: { kind: 'circle', cx: 87, cy: 76, r: 4 }, fill: 'red' },
    { draw: { kind: 'ellipse', cx: 121, cy: 69, rx: 12.5, ry: 17 }, fill: 'dark' },
    {
      draw: { kind: 'ellipse', cx: 121, cy: 69, rx: 12.5, ry: 17 },
      stroke: { ink: 'cream', width: 2, cap: 'round', join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M110 65 h22 M110 73 h22' },
      stroke: { ink: 'cream', width: 2.4, cap: 'round', join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M8 86 H134 V102 H8 Z' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: {
        kind: 'path',
        d: 'M17 86 v8 M26 86 v5 M35 86 v8 M44 86 v5 M53 86 v8 M62 86 v5 M71 86 v8 M80 86 v5 M89 86 v8 M98 86 v5 M107 86 v8 M116 86 v5 M125 86 v8',
      },
      stroke: { ink: 'dark', width: 1.8, cap: 'round' },
    },
  ],
  'law-money': [
    {
      draw: { kind: 'path', d: 'M54 100 Q54 90 70 90 Q86 90 86 100 Z' },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M66.500 26 H73.500 V92 H66.500 Z' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M22 25 H118 V31 H22 Z' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(7 70 28)',
    },
    {
      draw: { kind: 'circle', cx: 70, cy: 22, r: 8 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M24 23 L8 58 M24 23 L42 58 M116 34 L98 70 M116 34 L133 70' },
      stroke: { ink: 'ink', width: 1.8, cap: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M15 34 H37 V58 H15 Z' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M20 40 h12 M20 45 h12 M20 50 h7' },
      stroke: { ink: 'dark', width: 1.8, cap: 'round' },
    },
    { draw: { kind: 'circle', cx: 32, cy: 52, r: 3.6 }, fill: 'red' },
    {
      draw: { kind: 'path', d: 'M4 57 H46 Q42 72 25 72 Q8 72 4 57 Z' },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'ellipse', cx: 110, cy: 66, rx: 10, ry: 4 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'ellipse', cx: 110, cy: 61, rx: 10, ry: 4 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'ellipse', cx: 110, cy: 56, rx: 10, ry: 4 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'ellipse', cx: 124, cy: 67, rx: 8, ry: 3.6 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'ellipse', cx: 124, cy: 62.5, rx: 8, ry: 3.6 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M95 69 H137 Q133 84 116 84 Q99 84 95 69 Z' },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
  ],
  misc: [
    {
      draw: { kind: 'path', d: 'M28 52 L36 28 Q70 16 104 28 L112 52 Z' },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    { draw: { kind: 'path', d: 'M38 48 L44 32 Q70 24 96 32 L102 48 Z' }, fill: 'dark' },
    {
      draw: { kind: 'rect', x: 42, y: 22, width: 22, height: 26, rx: 4 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(-12 53 35)',
    },
    {
      draw: {
        kind: 'path',
        d: 'M50.96 28.54Q50.11 28.54 49.64 28.05Q49.17 27.57 49.17 26.68Q49.17 25.78 49.64 25.31Q50.11 24.83 50.96 24.83Q51.81 24.83 52.28 25.31Q52.74 25.78 52.74 26.68Q52.74 27.57 52.28 28.05Q51.81 28.54 50.96 28.54ZM55.04 28.54Q54.19 28.54 53.72 28.05Q53.26 27.57 53.26 26.68Q53.26 25.78 53.72 25.31Q54.19 24.83 55.04 24.83Q55.89 24.83 56.36 25.31Q56.83 25.78 56.83 26.68Q56.83 27.57 56.36 28.05Q55.89 28.54 55.04 28.54ZM50.81 29.25H55.19V42H50.81Z',
      },
      fill: 'dark',
      transform: 'rotate(-12 53 35)',
    },
    {
      draw: { kind: 'circle', cx: 72, cy: 31, r: 9 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M74 32 a4 4 0 1 1 4 4' },
      stroke: { ink: 'dark', width: 2, cap: 'round' },
      transform: 'translate(-6 -1)',
    },
    {
      draw: {
        kind: 'path',
        d: 'M95 14 l3.400 7.600 8.100 .8 -6 5.600 1.700 8.100 -7.200 -4.100 -7.200 4.100 1.700 -8.100 -6 -5.600 8.100 -.8z',
      },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'translate(-6 8)',
    },
    {
      draw: { kind: 'rect', x: 26, y: 50, width: 88, height: 46, rx: 3 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'rect', x: 36, y: 50, width: 9, height: 46 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'rect', x: 95, y: 50, width: 9, height: 46 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    { draw: { kind: 'path', d: 'M26 73 H114' }, stroke: { ink: 'dark', width: 2, cap: 'round' } },
    {
      draw: { kind: 'rect', x: 62, y: 58, width: 16, height: 18, rx: 3 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    { draw: { kind: 'circle', cx: 70, cy: 65, r: 2.5 }, fill: 'dark' },
    { draw: { kind: 'path', d: 'M70 66 v5' }, stroke: { ink: 'dark', width: 2, cap: 'round' } },
    {
      draw: {
        kind: 'path',
        d: 'M52 86 l4 -4 4 4 -4 4z M80 86 l4 -4 4 4 -4 4z M66 86 l4 -4 4 4 -4 4z',
      },
      fill: 'red',
    },
  ],
  'language-speech': [
    {
      draw: {
        kind: 'path',
        d: 'M76 58 h38 q9 0 9 9 v13 q0 9 -9 9 h-3 v13 l-13 -13 h-22 q-9 0 -9 -9 v-13 q0 -9 9 -9z',
      },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    { draw: { kind: 'circle', cx: 82, cy: 74, r: 3.6 }, fill: 'dark' },
    { draw: { kind: 'circle', cx: 95, cy: 74, r: 3.6 }, fill: 'dark' },
    { draw: { kind: 'circle', cx: 108, cy: 74, r: 3.6 }, fill: 'dark' },
    {
      draw: {
        kind: 'path',
        d: 'M24 16 h58 q11 0 11 11 v26 q0 11 -11 11 h-34 l-17 17 v-17 h-7 q-11 0 -11 -11 v-26 q0 -11 11 -11z',
      },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: {
        kind: 'path',
        d: 'M37 31 l-9 9 9 9 M48 31 l-9 9 9 9 M58 31 l9 9 -9 9 M69 31 l9 9 -9 9',
      },
      stroke: { ink: 'cream', width: 3.4, cap: 'round' },
    },
  ],
  dialects: [
    {
      draw: { kind: 'polygon', points: '14,50 49,40 49,92 14,102' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'polygon', points: '49,40 88,50 88,102 49,92' },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'polygon', points: '88,50 126,40 126,92 88,102' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M22 88 q8 -14 20 -8' },
      stroke: { ink: 'dark', width: 2, cap: 'round', dash: [4, 5] },
    },
    {
      draw: { kind: 'path', d: 'M96 74 q12 -8 22 4' },
      stroke: { ink: 'dark', width: 2, cap: 'round', dash: [4, 5] },
    },
    {
      draw: { kind: 'path', d: 'M56 58 q14 -4 26 8 M54 74 q14 -2 28 10' },
      stroke: { ink: 'cream', width: 2.4, cap: 'round' },
    },
    {
      draw: {
        kind: 'path',
        d: 'M0 0 C-5 -10 -13 -16 -13 -26 A13 13 0 0 1 13 -26 C13 -16 5 -10 0 0 Z',
      },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'translate(32 72) scale(0.95)',
    },
    {
      draw: { kind: 'circle', cx: 32, cy: 47.3, r: 4.8 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: {
        kind: 'path',
        d: 'M0 0 C-5 -10 -13 -16 -13 -26 A13 13 0 0 1 13 -26 C13 -16 5 -10 0 0 Z',
      },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'translate(108 68) scale(0.8)',
    },
    {
      draw: { kind: 'circle', cx: 108, cy: 47.2, r: 4 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: {
        kind: 'path',
        d: 'M0 0 C-6 -12 -16 -20 -16 -32 A16 16 0 0 1 16 -32 C16 -20 6 -12 0 0 Z',
      },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'translate(68 68)',
    },
    {
      draw: { kind: 'circle', cx: 0, cy: -32, r: 6.5 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'translate(68 68)',
    },
  ],
  'witty-insults': [
    {
      draw: {
        kind: 'polygon',
        points:
          '104.0,57.0 118.4,68.9 99.6,73.2 106.4,89.9 87.6,85.8 85.1,103.5 70.6,91.7 59.5,106.3 52.5,89.7 35.3,97.9 37.6,80.2 18.2,80.1 29.1,65.4 12.0,57.0 29.1,48.6 18.2,33.9 37.6,33.8 35.3,16.1 52.5,24.3 59.5,7.7 70.6,22.3 85.1,10.5 87.6,28.2 106.4,24.1 99.6,40.8 118.4,45.1',
      },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'circle', cx: 66, cy: 57, r: 28 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M47 42 l13 6 M85 42 l-13 6' },
      stroke: { ink: 'dark', width: 3.4, cap: 'round' },
    },
    { draw: { kind: 'circle', cx: 56, cy: 53, r: 3.6 }, fill: 'dark' },
    {
      draw: { kind: 'path', d: 'M71 54 q5 -5 10 0' },
      stroke: { ink: 'dark', width: 3, cap: 'round' },
    },
    { draw: { kind: 'path', d: 'M50 64 Q66 70 82 64 Q80 78 66 78 Q52 78 50 64 Z' }, fill: 'dark' },
    {
      draw: { kind: 'path', d: 'M60 71 Q67 67 75 71 L74 83 Q67 91 61 83 Z' },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M67.500 74 v8' },
      stroke: { ink: 'dark', width: 1.6, cap: 'round' },
    },
  ],
  'folk-names': [
    {
      draw: { kind: 'path', d: 'M52 100 Q50 76 52 52' },
      stroke: { ink: 'ink', width: 3.4, cap: 'round' },
    },
    {
      draw: {
        kind: 'path',
        d: 'M52 90 Q34 90 28 74 Q46 72 52 90 Z M52 80 Q66 82 74 68 Q56 64 52 80 Z',
      },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'ellipse', cx: 52, cy: 21, rx: 6.5, ry: 11 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(0 52 38)',
    },
    {
      draw: { kind: 'ellipse', cx: 52, cy: 21, rx: 6.5, ry: 11 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(40 52 38)',
    },
    {
      draw: { kind: 'ellipse', cx: 52, cy: 21, rx: 6.5, ry: 11 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(80 52 38)',
    },
    {
      draw: { kind: 'ellipse', cx: 52, cy: 21, rx: 6.5, ry: 11 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(120 52 38)',
    },
    {
      draw: { kind: 'ellipse', cx: 52, cy: 21, rx: 6.5, ry: 11 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(160 52 38)',
    },
    {
      draw: { kind: 'ellipse', cx: 52, cy: 21, rx: 6.5, ry: 11 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(200 52 38)',
    },
    {
      draw: { kind: 'ellipse', cx: 52, cy: 21, rx: 6.5, ry: 11 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(240 52 38)',
    },
    {
      draw: { kind: 'ellipse', cx: 52, cy: 21, rx: 6.5, ry: 11 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(280 52 38)',
    },
    {
      draw: { kind: 'ellipse', cx: 52, cy: 21, rx: 6.5, ry: 11 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'rotate(320 52 38)',
    },
    {
      draw: { kind: 'circle', cx: 52, cy: 38, r: 11 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M48 35 h.1 M55 34 h.1 M52 39 h.1 M47 42 h.1 M57 41 h.1' },
      stroke: { ink: 'dark', width: 3, cap: 'round' },
    },
    {
      draw: {
        kind: 'path',
        d: 'M76 82 Q82 62 98 62 Q100 52 110 53 Q118 54 118 62 L126 66 L117 69 Q116 88 96 90 L74 98 Z',
      },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M86 78 Q98 68 108 76 Q100 88 86 78 Z' },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    { draw: { kind: 'circle', cx: 111, cy: 61, r: 2 }, fill: 'dark' },
    {
      draw: { kind: 'path', d: 'M98 90 v9 M104 88 v11' },
      stroke: { ink: 'ink', width: 2.4, cap: 'round' },
    },
    {
      draw: {
        kind: 'path',
        d: 'M16 42 l2.200 5.400 5.400 2.200 -5.400 2.200 -2.200 5.400 -2.200 -5.400 -5.400 -2.200 5.400 -2.200z',
      },
      fill: 'red',
    },
  ],
  'chameleon-words': [
    {
      draw: { kind: 'path', d: 'M10 90 Q70 82 130 92' },
      stroke: { ink: 'dark', width: 10, cap: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M10 90 Q70 82 130 92' },
      stroke: { ink: 'cream', width: 6, cap: 'round' },
    },
    {
      draw: {
        kind: 'path',
        d: 'M50 72 Q38 74 34 62 L34.0 62.0 L33.3 58.8 L31.9 56.0 L29.8 53.7 L27.3 52.0 L24.6 51.0 L21.7 50.8 L19.0 51.3 L16.5 52.4 L14.4 54.0 L12.9 56.1 L11.9 58.4 L11.6 60.8 L11.9 63.1 L12.8 65.3 L14.1 67.0 L15.7 68.4 L17.6 69.2 L19.6 69.5 L21.5 69.4 L23.2 68.7 L24.6 67.7 L25.7 66.4 L26.4 65.0 L26.7 63.5 L26.6 62.0 L26.2 60.7 L25.4 59.6 L24.4 58.8 L23.4 58.3 L22.3 58.1 L21.2 58.2 L20.3 58.5 L19.6 59.1 L19.1 59.7 L18.8 60.4 L18.8 61.1 L18.9 61.7 L19.2 62.2 L19.6 62.5 L20.0 62.7',
      },
      stroke: { ink: 'dark', width: 11, cap: 'round' },
    },
    {
      draw: {
        kind: 'path',
        d: 'M50 72 Q38 74 34 62 L34.0 62.0 L33.3 58.8 L31.9 56.0 L29.8 53.7 L27.3 52.0 L24.6 51.0 L21.7 50.8 L19.0 51.3 L16.5 52.4 L14.4 54.0 L12.9 56.1 L11.9 58.4 L11.6 60.8 L11.9 63.1 L12.8 65.3 L14.1 67.0 L15.7 68.4 L17.6 69.2 L19.6 69.5 L21.5 69.4 L23.2 68.7 L24.6 67.7 L25.7 66.4 L26.4 65.0 L26.7 63.5 L26.6 62.0 L26.2 60.7 L25.4 59.6 L24.4 58.8 L23.4 58.3 L22.3 58.1 L21.2 58.2 L20.3 58.5 L19.6 59.1 L19.1 59.7 L18.8 60.4 L18.8 61.1 L18.9 61.7 L19.2 62.2 L19.6 62.5 L20.0 62.7',
      },
      stroke: { ink: 'red', width: 7, cap: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M60 68 l-6 18 M84 70 l4 16' },
      stroke: { ink: 'dark', width: 11, cap: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M60 68 l-6 18 M84 70 l4 16' },
      stroke: { ink: 'red', width: 7, cap: 'round' },
    },
    {
      draw: {
        kind: 'path',
        d: 'M44 74 C40 46 62 34 80 40 C84 28 98 28 108 42 L124 56 Q126 62 118 63 L104 66 C98 76 84 78 70 77 Z',
      },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M58 45 q-5 14 2 30 M70 40 q-5 18 2 36 M82 42 q-4 16 1 33' },
      stroke: { ink: 'cream', width: 4, cap: 'round' },
    },
    {
      draw: { kind: 'circle', cx: 104, cy: 50, r: 8.5 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    { draw: { kind: 'circle', cx: 106, cy: 50, r: 3.2 }, fill: 'dark' },
    {
      draw: { kind: 'path', d: 'M122 60 q-8 1 -14 -1' },
      stroke: { ink: 'dark', width: 2, cap: 'round' },
    },
  ],
  'arts-culture': [
    {
      draw: { kind: 'path', d: 'M66 42 Q92 52 120 40 C127 72 112 95 97 101 C80 96 67 74 66 42 Z' },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M96 57 q7 -7 14 -1 M98 86 q-2 -9 -13 -6' },
      stroke: { ink: 'dark', width: 3.2, cap: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M106 64 q4 7 0 9 q-4 -2 0 -9z' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 1.4, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M18 24 Q50 36 82 22 C88 60 72 86 52 92 C30 86 15 58 18 24 Z' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M28 46 q8 -9 16 0 M56 45 q8 -9 16 0' },
      stroke: { ink: 'dark', width: 3.4, cap: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M31 60 Q51 70 71 59 Q67 80 51 80 Q36 80 31 60 Z' },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    { draw: { kind: 'circle', cx: 30, cy: 56, r: 3.4 }, fill: 'red', opacity: 0.55 },
    { draw: { kind: 'circle', cx: 73, cy: 54, r: 3.4 }, fill: 'red', opacity: 0.55 },
  ],
  'history-antiquity': [
    {
      draw: { kind: 'path', d: 'M36 24 H92 V84 H36 Z' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M36 24 q-12 0 -12 9 q0 8 12 8 z' },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M92 84 H48 q0 14 -11 14 h48 q14 0 14 -14 z' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M37 98 q-10 0 -10 -7 q0 -7 9 -7 h12 q0 14 -11 14z' },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M46 36 h36 M46 46 h30 M46 56 h36 M46 66 h20' },
      stroke: { ink: 'dark', width: 2.6, cap: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M72 92 L108 54' },
      stroke: { ink: 'dark', width: 9, cap: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M72 92 L108 54' },
      stroke: { ink: 'cream', width: 5, cap: 'round' },
    },
    {
      draw: { kind: 'circle', cx: 112, cy: 49, r: 13 },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M101 43 q12 3 17 17 M106 38 q12 4 17 16' },
      stroke: { ink: 'dark', width: 2, cap: 'round' },
    },
    {
      draw: { kind: 'circle', cx: 123, cy: 38, r: 3.6 },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
  ],
  military: [
    {
      draw: { kind: 'path', d: 'M22 14 Q70 34 108 92 L101 97 Q64 48 22 14 Z' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M98 100 l14 -10 M106 96 l7 9' },
      stroke: { ink: 'ink', width: 5, cap: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M22 14 Q70 34 108 92 L101 97 Q64 48 22 14 Z' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
      transform: 'translate(140 0) scale(-1 1) translate(0 8) scale(1 .92)',
    },
    {
      draw: { kind: 'path', d: 'M98 100 l14 -10 M106 96 l7 9' },
      stroke: { ink: 'ink', width: 5, cap: 'round' },
      transform: 'translate(140 0) scale(-1 1)',
    },
    {
      draw: { kind: 'path', d: 'M70 18 Q84 28 100 27 Q104 72 70 98 Q36 72 40 27 Q56 28 70 18 Z' },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: {
        kind: 'path',
        d: 'M65 38 h10 l-2 12 12 -2 v10 l-12 -2 2 18 h-10 l2 -18 -12 2 v-10 l12 2z',
      },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
  ],
  'old-crafts': [
    {
      draw: { kind: 'path', d: 'M98 40 L112 98' },
      stroke: { ink: 'dark', width: 10, cap: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M98 40 L112 98' },
      stroke: { ink: 'cream', width: 6, cap: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M80 42 L112 34 L117 51 L85 59 Z' },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M36 14 H68 L64 32 C84 42 86 84 68 99 H36 C18 84 20 42 40 32 Z' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M66 20 q20 0 17 18 q-2 10 -9 14' },
      stroke: { ink: 'dark', width: 8, cap: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M66 20 q20 0 17 18 q-2 10 -9 14' },
      stroke: { ink: 'cream', width: 4, cap: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M25 54 H79 Q81 66 78 76 H26 Q23 66 25 54 Z' },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M31 65 l6 -7 6 7 6 -7 6 7 6 -7 6 7 6 -7' },
      stroke: { ink: 'cream', width: 2.8, cap: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M40 32 H64 M31 86 H73' },
      stroke: { ink: 'dark', width: 2.6, cap: 'round' },
    },
  ],
  'repressed-words': [
    {
      draw: {
        kind: 'path',
        d: 'M62 46 Q38 34 10 42 V94 Q38 86 62 98 Q86 86 114 94 V42 Q86 34 62 46 Z',
      },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    { draw: { kind: 'path', d: 'M62 46 V98' }, stroke: { ink: 'dark', width: 2, cap: 'round' } },
    {
      draw: {
        kind: 'path',
        d: 'M20 54 q16 -4 32 3 M20 76 q16 -4 32 3 M72 57 q16 -7 32 -3 M72 68 q16 -7 32 -3',
      },
      stroke: { ink: 'dark', width: 2.4, cap: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M20 65 q16 -4 32 3 M72 79 q16 -7 32 -3' },
      stroke: { ink: 'dark', width: 7 },
    },
    {
      draw: { kind: 'path', d: 'M62 8 q9 11 0 20 q-9 -9 0 -20z' },
      fill: 'red',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
    {
      draw: { kind: 'path', d: 'M57 30 h10 v20 l-5 3 -5 -3z' },
      fill: 'cream',
      stroke: { ink: 'dark', width: 2, join: 'round' },
    },
  ],
};

/** The art of a Category's cover, or the blank card for a Category without any. */
export function coverArtOf(categoryId: string): CoverArt {
  return categoryCoverArt[categoryId] ?? fallbackCoverArt;
}
