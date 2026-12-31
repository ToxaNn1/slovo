import type { ColorTokens } from '@slovo/contracts';

import { feedBackgroundScrim } from './feed';

type Rgb = readonly [number, number, number];

/** The least contrast of a text, WCAG AA. */
const TEXT_CONTRAST = 4.5;
/** The least contrast of a graphic and of large bold text, WCAG AA. */
const GRAPHIC_CONTRAST = 3;
/** How much more of the ink each try mixes in. */
const LIFT_STEP = 0.05;
/** How much more of the photo each try covers. */
const COVER_STEP = 0.01;

/** The roles a text over a Feed Background is set in, besides the ink. */
const textRoles = ['muted', 'accentText', 'correct', 'wrong'] as const;

/** The scrims over a Feed Background, as opacities of the set's dark background. */
export interface PhotoScrim {
  /** Over the whole photo. */
  readonly still: number;
  /** Over `still`, wherever a text may stand. */
  readonly text: number;
  /** Over `still`, under the tab bar: the scrim of a text twice, so the bar stands out from the page. */
  readonly bar: number;
}

/**
 * The scrims over a photo that gets as bright as `brightest`, the WCAG
 * luminance 99% of its pixels stay under: a dark photo keeps the least cover,
 * a bright one takes as much as its bright parts need.
 */
export function photoScrim(dark: ColorTokens, brightest: number): PhotoScrim {
  const { still, underText, ground } = feedBackgroundScrim;
  const background = rgbOf(dark.background);
  let cover: number = underText;
  if (background !== undefined)
    while (cover < 1 && luminance(mixed(background, greyOf(brightest), 1 - cover)) > ground)
      cover += COVER_STEP;
  // Rounded up, so a rounding never leaves a text short.
  const text = Math.ceil((1 - (1 - cover) / (1 - still)) * 1000) / 1000;
  return { still, text, bar: 1 - (1 - text) ** 2 };
}

/**
 * The dark look of a Colour Set for a text straight over a Feed Background:
 * each text role takes as much of the ink as it needs to keep 4.5:1 on the
 * scrims over the photo's bright parts. A role that keeps it already stays as
 * it is.
 */
export function onPhotoColors(dark: ColorTokens, brightest: number): ColorTokens {
  const lifted = (color: string) => liftedOnPhoto(color, dark, brightest, TEXT_CONTRAST);
  return {
    ...dark,
    ...Object.fromEntries(textRoles.map((role) => [role, lifted(dark[role])])),
  };
}

/**
 * The Stress mark of a headline over a Feed Background: the accent, or where
 * that is under 3:1 on the photo, the accent with the least ink that reaches it.
 */
export function onPhotoStress(dark: ColorTokens, brightest: number): string {
  return liftedOnPhoto(dark.accent, dark, brightest, GRAPHIC_CONTRAST);
}

/** `color` with the least of the ink that gives it `least` on the scrims over the photo's bright parts. */
function liftedOnPhoto(color: string, dark: ColorTokens, brightest: number, least: number): string {
  const background = rgbOf(dark.background);
  const ink = rgbOf(dark.ink);
  const rgb = rgbOf(color);
  if (background === undefined || ink === undefined || rgb === undefined) return color;
  const { still, text } = photoScrim(dark, brightest);
  const ground = mixed(background, greyOf(brightest), (1 - still) * (1 - text));
  if (contrast(rgb, ground) >= least) return color;
  for (let share = LIFT_STEP; share < 1; share += LIFT_STEP) {
    const hex = hexOf(mixed(rgb, ink, share));
    if (contrast(rgbOf(hex) ?? ink, ground) >= least) return hex;
  }
  return dark.ink;
}

/** The grey of a WCAG luminance: of all colours that bright, the lightest under a dark scrim. */
function greyOf(light: number): Rgb {
  const channel = 255 * (light <= 0.0031308 ? light * 12.92 : 1.055 * light ** (1 / 2.4) - 0.055);
  return [channel, channel, channel];
}

/** A `#RRGGBB` colour as red, green and blue; none for any other. */
function rgbOf(color: string): Rgb | undefined {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (hex === null) return undefined;
  const [, r = '', g = '', b = ''] = hex;
  return [parseInt(r, 16), parseInt(g, 16), parseInt(b, 16)];
}

const hexOf = (rgb: Rgb): string =>
  `#${rgb.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`.toUpperCase();

/** `share` of the second colour over the first. */
const mixed = ([r, g, b]: Rgb, [r2, g2, b2]: Rgb, share: number): Rgb => [
  r + (r2 - r) * share,
  g + (g2 - g) * share,
  b + (b2 - b) * share,
];

/** The WCAG 2 contrast ratio of two opaque colours. */
function contrast(first: Rgb, second: Rgb): number {
  const [a, b] = [luminance(first), luminance(second)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function luminance([r, g, b]: Rgb): number {
  const linear = (channel: number) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}
