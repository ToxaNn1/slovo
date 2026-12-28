import type { BadgeShape } from '@slovo/contracts';

/** The shapes the 28.12 drawings use, by the shape of a Badge family; `tile` has none. */
const badgeOutlines: Partial<Record<BadgeShape, string>> = {
  hexagon: 'M100 2L184 48L184 146L100 192L16 146L16 48Z',
  shield: 'M36 14H138L176 52V166A14 14 0 0 1 162 180H36A14 14 0 0 1 22 166V28A14 14 0 0 1 36 14Z',
  circle: 'M100 6A91 91 0 1 1 100 188A91 91 0 1 1 100 6Z',
  checker:
    'M39 9H161A26 26 0 0 1 187 35V157A26 26 0 0 1 161 183H39A26 26 0 0 1 13 157V35A26 26 0 0 1 39 9Z',
  wedge: 'M10 46L190 8L190 186L10 164Z',
  diamond: 'M100 -4L201 97L100 198L-1 97Z',
};

/** A colour of a drawing; `ink` is the dark face's own on a dark card. */
export type BadgePaint = 'paper' | 'sand' | 'accent' | 'ink';

/** One stroke or filled form of a drawing. */
export interface BadgePart {
  readonly d: string;
  readonly paint: BadgePaint;
  /** The width of the line, for a part drawn as one; left out, the part is filled. */
  readonly line?: number;
  readonly transform?: string;
}

/**
 * What a Badge's card shows inside its outline (`Usheet`). The `face` says how
 * hard the Badge is to earn: paper, sand, accent, then ink with a rim, and ink
 * with `rays` and a double shadow for the hardest.
 */
export interface BadgeDrawing {
  readonly face: BadgePaint;
  readonly rays?: boolean;
  /** The transform of every part. */
  readonly transform?: string;
  readonly parts: readonly BadgePart[];
}

const FLAME =
  'M4 -52C8 -30 36 -14 36 16A36 34 0 0 1 -36 16C-36 -2 -26 -10 -22 -28C-13 -22 -9 -17 -7 -10C1 -20 5 -36 4 -52Z';
const LEVEL_PLACE = 'translate(100 100) scale(0.96) translate(-100 -96)';
const DIAMOND_PLACE = 'translate(100 97) scale(0.86) translate(-100 -95)';

const flame = (paint: BadgePaint, x: number, y: number, scale: number): BadgePart => ({
  d: FLAME,
  paint,
  transform: `translate(${String(x)} ${String(y)}) scale(${String(scale)})`,
});

const circle = (x: number, y: number, r: number) =>
  `M${String(x - r)} ${String(y)}a${String(r)} ${String(r)} 0 1 0 ${String(2 * r)} 0a${String(r)} ${String(r)} 0 1 0 ${String(-2 * r)} 0Z`;

/** A letter's cell of the crossword, 33 square with its corners rounded by 7. */
const cell = (x: number, y: number, paint: BadgePaint = 'sand'): BadgePart => ({
  d: `M${String(x + 7)} ${String(y)}h19a7 7 0 0 1 7 7v19a7 7 0 0 1 -7 7h-19a7 7 0 0 1 -7 -7v-19a7 7 0 0 1 7 -7Z`,
  paint,
});

/** The twelve petals round the year's flame, turned by 30° each. */
const petals = Array.from({ length: 12 }, (_, index): BadgePart => ({
  d: FLAME,
  paint: index % 2 === 0 ? 'sand' : 'accent',
  transform: `rotate(${String(30 * index)} 100 97) translate(100 38) scale(0.34 0.5)`,
}));

/** The drawings by the Badge's id. */
const drawings: Readonly<Record<string, BadgeDrawing>> = {
  'streak-3': {
    face: 'paper',
    parts: [
      flame('accent', 98, 98, 1.3),
      flame('sand', 98, 114, 0.6),
      {
        d: 'M152 41L155.5 54.5L169 58L155.5 61.5L152 75L148.5 61.5L135 58L148.5 54.5Z',
        paint: 'ink',
      },
    ],
  },
  'streak-7': {
    face: 'sand',
    parts: [
      flame('accent', 100, 66, 0.74),
      flame('paper', 100, 73, 0.32),
      { d: 'M80 102H120V156H80Z', paint: 'ink' },
      { d: 'M54 156H146L138 170H62Z', paint: 'accent' },
    ],
  },
  'streak-30': {
    face: 'accent',
    parts: [
      flame('paper', 100, 86, 1.24),
      flame('sand', 100, 100, 0.6),
      { d: 'M44 142L52 128L156 158L150 173Z', paint: 'ink' },
      { d: 'M156 142L148 128L44 158L50 173Z', paint: 'ink' },
      { d: 'M88 141L100 137L112 141L100 153Z', paint: 'accent' },
    ],
  },
  'streak-100': {
    face: 'ink',
    parts: [
      flame('accent', 100, 64, 1.1),
      flame('sand', 100, 76, 0.5),
      { d: 'M60 100H140L132 118H68Z', paint: 'paper' },
      { d: 'M74 124H126L108 182H92Z', paint: 'accent' },
      { d: 'M82 140H121L118 150H85Z', paint: 'ink' },
    ],
  },
  'streak-365': {
    face: 'ink',
    rays: true,
    parts: [
      ...petals,
      { d: circle(100, 97, 43), paint: 'sand' },
      { d: circle(100, 97, 33), paint: 'ink' },
      flame('paper', 100, 99, 0.6),
    ],
  },
  'confirmed-10': {
    face: 'paper',
    parts: [
      { d: 'M66 40H134V152L100 126L66 152Z', paint: 'accent' },
      { d: 'M82 82L96 97L120 68', paint: 'paper', line: 13 },
    ],
  },
  'confirmed-50': {
    face: 'sand',
    parts: [
      { d: 'M100 66L34 50V136L100 154Z', paint: 'accent' },
      { d: 'M100 66L166 50V136L100 154Z', paint: 'ink' },
      { d: 'M50 74L84 82V92L50 84ZM50 96L84 104V114L50 106Z', paint: 'paper' },
      { d: 'M130 46L150 42V96L140 88L130 100Z', paint: 'paper' },
    ],
  },
  'confirmed-100': {
    face: 'accent',
    parts: [
      { d: 'M46 128H156V158H46Z', paint: 'ink' },
      { d: 'M36 94H144V124H36Z', paint: 'paper' },
      { d: 'M52 60H162V90H52Z', paint: 'sand' },
      { d: 'M60 128H72V158H60ZM118 94H130V124H118ZM66 60H78V90H66Z', paint: 'accent' },
    ],
  },
  'confirmed-500': {
    face: 'ink',
    rays: true,
    parts: [
      {
        d: 'M100 116L16 78.6L25.6 61.9ZM100 116L45.9 41.6L62.6 32ZM100 116L90.4 24.5L109.6 24.5ZM100 116L137.4 32L154.1 41.6ZM100 116L174.4 61.9L184 78.6Z',
        paint: 'paper',
      },
      { d: circle(100, 82, 20), paint: 'sand' },
      { d: 'M100 112L32 94V152L100 172Z', paint: 'sand' },
      { d: 'M100 112L168 94V152L100 172Z', paint: 'accent' },
      { d: 'M96 111H104V173H96Z', paint: 'ink' },
    ],
  },
  'win-words': {
    face: 'sand',
    parts: [
      { d: 'M42 58H128V122H88L64 144V122H42Z', paint: 'accent' },
      { d: 'M84 84H160V138H142V158L120 138H84Z', paint: 'ink' },
      {
        d: [104, 122, 140].map((x) => circle(x, 111, 7)).join(''),
        paint: 'sand',
      },
    ],
  },
  'win-corrections': {
    face: 'paper',
    parts: [
      { d: 'M40 128H160', paint: 'ink', line: 15 },
      { d: 'M52 160L62 126L132 48L158 70L88 150Z', paint: 'accent' },
      { d: 'M52 160L62 126L88 150Z', paint: 'sand' },
      { d: 'M52 160L56 146L67 156Z', paint: 'ink' },
      { d: 'M121 60L132 48L158 70L147 82Z', paint: 'ink' },
    ],
  },
  'win-idioms': {
    face: 'accent',
    parts: [
      { d: 'M36 50H164V130H106L76 160V130H36Z', paint: 'paper' },
      { d: 'M94 72L74 90L94 108M124 72L104 90L124 108', paint: 'ink', line: 14 },
    ],
  },
  'win-stress': {
    face: 'sand',
    parts: [
      { d: circle(94, 118, 34), paint: 'ink', line: 21 },
      { d: 'M100 70L124 26L150 36L118 74Z', paint: 'accent' },
    ],
  },
  'win-challenge': {
    face: 'ink',
    parts: [
      { d: 'M100 32L126 47L126 77L100 92L74 77L74 47Z', paint: 'accent' },
      { d: 'M67 90L93 105L93 135L67 150L41 135L41 105Z', paint: 'paper' },
      { d: 'M133 90L159 105L159 135L133 150L107 135L107 105Z', paint: 'sand' },
      { d: 'M88 62L97 71L113 54', paint: 'ink', line: 8 },
    ],
  },
  'crossword-7': {
    face: 'ink',
    parts: [
      cell(29, 61),
      cell(65, 61),
      cell(101, 61, 'accent'),
      cell(137, 61),
      cell(101, 25),
      cell(101, 97),
      cell(101, 133),
    ],
  },
  'level-5': {
    face: 'sand',
    transform: LEVEL_PLACE,
    parts: [
      { d: 'M36 158V132H70V108H104V84H138V158Z', paint: 'ink' },
      { d: 'M118 84V30H126V84Z', paint: 'ink' },
      { d: 'M126 30L164 44L126 58Z', paint: 'accent' },
    ],
  },
  'level-10': {
    face: 'accent',
    transform: LEVEL_PLACE,
    parts: [
      { d: 'M24 160L92 50L160 160Z', paint: 'ink' },
      { d: 'M92 50L116 89L103 82L92 96L80 82L68 89Z', paint: 'sand' },
      { d: 'M100 160L140 96L178 160Z', paint: 'paper' },
      { d: 'M88 24H95V54H88Z', paint: 'sand' },
      { d: 'M95 24L124 34L95 44Z', paint: 'paper' },
    ],
  },
  'level-20': {
    face: 'ink',
    rays: true,
    transform: LEVEL_PLACE,
    parts: [
      { d: 'M38 66L68 100L100 44L132 100L162 66L150 140H50Z', paint: 'sand' },
      { d: 'M50 146H150V162H50Z', paint: 'paper' },
      {
        d: `${circle(100, 38, 11)}${circle(36, 60, 10)}${circle(164, 60, 10)}`,
        paint: 'paper',
      },
      { d: 'M100 104L113 120L100 136L87 120Z', paint: 'ink' },
    ],
  },
  'rarity-5': {
    face: 'ink',
    transform: DIAMOND_PLACE,
    parts: [
      { d: 'M66 58H134L162 90L100 154L38 90Z', paint: 'accent' },
      { d: 'M66 58L82 90H38ZM134 58L118 90H162Z', paint: 'paper' },
      { d: 'M82 90H118L100 154Z', paint: 'sand' },
    ],
  },
  'clean-language': {
    face: 'accent',
    transform: DIAMOND_PLACE,
    parts: [
      {
        d: 'M100 34C112 66 144 88 144 118A44 42 0 0 1 56 118C56 88 88 66 100 34Z',
        paint: 'paper',
      },
      { d: 'M74 116C74 134 86 144 98 146V134C92 132 87 126 87 116Z', paint: 'sand' },
      {
        d: 'M140 40L144.2 55.8L160 60L144.2 64.2L140 80L135.8 64.2L120 60L135.8 55.8Z',
        paint: 'ink',
      },
    ],
  },
  'true-stress': {
    face: 'sand',
    transform: DIAMOND_PLACE,
    parts: [
      { d: circle(94, 104, 50), paint: 'ink' },
      { d: circle(94, 104, 34), paint: 'paper' },
      { d: circle(94, 104, 18), paint: 'accent' },
      { d: 'M88 106L142 34L166 52L100 112Z', paint: 'accent' },
    ],
  },
};

/** The outline of the family's `shape` and the drawing of the Badge `id`; none for a Badge the design has not drawn. */
export function badgeDrawingOf(
  shape: BadgeShape,
  id: string | undefined,
): { readonly outline: string; readonly drawing: BadgeDrawing } | undefined {
  const outline = badgeOutlines[shape];
  const drawing = id === undefined ? undefined : drawings[id];
  return outline === undefined || drawing === undefined ? undefined : { outline, drawing };
}

/** The eighteen rays from the card's middle, 20° apart, as wide as the drawing's. */
export const badgeRays = Array.from({ length: 18 }, (_, index) => {
  const at = (degrees: number) => {
    const turn = (degrees * Math.PI) / 180;
    return `${String(Math.round(100 + 170 * Math.cos(turn)))} ${String(Math.round(97 + 170 * Math.sin(turn)))}`;
  };
  return `M100 97L${at(20 * index - 4)}L${at(20 * index + 4)}Z`;
}).join('');

/** The rows of dots over a card not yet earned, each a line of round dashes. */
export const badgeDots = Array.from(
  { length: 21 },
  (_, row) => `M-5 ${String(11 * row - 6)}H220`,
).join('');
