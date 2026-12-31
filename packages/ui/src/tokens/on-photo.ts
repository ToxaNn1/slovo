import type { ColorTokens } from '@slovo/contracts';

import { feedBackgroundScrim } from './feed';

type Rgb = readonly [number, number, number];

/** The least contrast of a text, WCAG AA. */
const TEXT_CONTRAST = 4.5;
/** How much more of the ink each try mixes in. */
const STEP = 0.05;

/** The roles a text over a Feed Background is set in, besides the ink. */
const textRoles = ['muted', 'accentText', 'correct', 'wrong'] as const;

/**
 * The dark look of a Colour Set for a text straight over a Feed Background:
 * each text role takes as much of the ink as it needs to keep 4.5:1 on the
 * scrims over a white photo, the worst a photo can be. A role that keeps it
 * already stays as it is.
 */
export function onPhotoColors(dark: ColorTokens): ColorTokens {
  const background = rgbOf(dark.background);
  const ink = rgbOf(dark.ink);
  if (background === undefined || ink === undefined) return dark;
  const { still, text } = feedBackgroundScrim;
  const photoLeft = (1 - still) * (1 - text);
  const ground = mixed(background, [255, 255, 255], photoLeft);
  const lifted = (color: string): string => {
    const rgb = rgbOf(color);
    if (rgb === undefined || contrast(rgb, ground) >= TEXT_CONTRAST) return color;
    for (let share = STEP; share < 1; share += STEP) {
      const hex = hexOf(mixed(rgb, ink, share));
      if (contrast(rgbOf(hex) ?? ink, ground) >= TEXT_CONTRAST) return hex;
    }
    return dark.ink;
  };
  return {
    ...dark,
    ...Object.fromEntries(textRoles.map((role) => [role, lifted(dark[role])])),
  };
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
