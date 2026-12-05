import tokens from '../../../../editions/uk/tokens.json';

/** The Edition's Theme colours: the light Theme on cream, the dark one on black. */
export const THEMES = tokens.colors;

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

const palette = (theme: (typeof THEMES)['light'], ground: Ground): Palette => ({
  bg: theme.background,
  surface: theme.surface,
  ink: theme.ink,
  muted: theme.muted,
  accent: theme.accent,
  accentText: theme.accentText,
  tile: theme.tile,
  tileEdge: theme.tileEdge,
  highlight: theme.highlight,
  line: theme.line,
  ground,
});

/** The video look of each Theme, from the Edition's colours. */
export const PALETTES: Readonly<Record<'light' | 'dark', Palette>> = {
  light: palette(THEMES.light, 'cream'),
  dark: palette(THEMES.dark, 'dark'),
};

/** The end card's red ground: the accent, with the light Theme's ink and cream on it. */
export const RED = {
  bg: THEMES.light.accent,
  ink: THEMES.light.ink,
  cream: THEMES.light.background,
} as const;
