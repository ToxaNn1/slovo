// oxlint-disable-next-line typescript/triple-slash-reference -- carries the asset module types to the packages that import the composition
/// <reference path="./assets.d.ts" />
import onestBold from './assets/fonts/Onest-Bold.ttf';
import onestMedium from './assets/fonts/Onest-Medium.ttf';
import onestSemiBold from './assets/fonts/Onest-SemiBold.ttf';
import unboundedBlack from './assets/fonts/Unbounded-Black.ttf';
import unboundedExtraBold from './assets/fonts/Unbounded-ExtraBold.ttf';
import type { Face } from './fit';

/** Where Рупор stands: his paints differ on cream, on red and on the dark ground. */
export type Ground = 'cream' | 'red' | 'dark';

export interface Palette {
  readonly bg: string;
  readonly surface: string;
  readonly ink: string;
  readonly muted: string;
  readonly accent: string;
  readonly accentText: string;
  readonly tile: string;
  readonly tileEdge: string;
  readonly highlight: string;
  readonly line: string;
  readonly ground: Ground;
}

/** The UA Edition's video look, as the prototype of #2238 drew it. */
export const PALETTES: Readonly<Record<'light' | 'dark', Palette>> = {
  light: {
    bg: '#FFF4E6',
    surface: '#FFFBF5',
    ink: '#140C0A',
    muted: '#6B5D55',
    accent: '#FF3B2F',
    accentText: '#C4271D',
    tile: '#FFFBF5',
    tileEdge: '#DCC2A6',
    highlight: '#F2D3AE',
    line: 'rgba(20,12,10,0.13)',
    ground: 'cream',
  },
  dark: {
    bg: '#140C0A',
    surface: '#221714',
    ink: '#FFF4E6',
    muted: '#BDAE9F',
    accent: '#FF3B2F',
    accentText: '#FF5247',
    tile: '#33241F',
    tileEdge: '#050302',
    highlight: '#5A3C33',
    line: 'rgba(255,244,230,0.13)',
    ground: 'dark',
  },
};

/** The end card's red ground. */
export const RED = { bg: '#FF3B2F', ink: '#140C0A', cream: '#FFF4E6' } as const;

const WORD = 'SlovoUnbounded';
const UI = 'SlovoOnest';

/** The CSS family of a face, the system's heavy faces behind it. */
export const FAMILIES: Readonly<Record<Face, string>> = {
  word: `${WORD}, "Arial Black", sans-serif`,
  ui: `${UI}, system-ui, sans-serif`,
};

/** The fonts the video draws with, copied from the UA Edition's assets (OFL). */
export function Fonts() {
  const face = (family: string, src: string, weight: number) =>
    `@font-face{font-family:${family};src:url("${src}") format("truetype");font-weight:${String(weight)};font-display:block}`;
  return (
    <style>
      {[
        face(WORD, unboundedBlack, 900),
        face(WORD, unboundedExtraBold, 800),
        face(UI, onestMedium, 500),
        face(UI, onestSemiBold, 600),
        face(UI, onestBold, 700),
      ].join('')}
    </style>
  );
}
