// oxlint-disable-next-line typescript/triple-slash-reference -- carries the asset module types to the packages that import the composition
/// <reference path="../assets.d.ts" />
import onestBold from '../../../../editions/uk/assets/fonts/Onest-Bold.ttf';
import onestMedium from '../../../../editions/uk/assets/fonts/Onest-Medium.ttf';
import onestSemiBold from '../../../../editions/uk/assets/fonts/Onest-SemiBold.ttf';
import unboundedBlack from '../../../../editions/uk/assets/fonts/Unbounded-Black.ttf';
import unboundedExtraBold from '../../../../editions/uk/assets/fonts/Unbounded-ExtraBold.ttf';
import type { Face } from './fit';

const WORD = 'SlovoUnbounded';
const UI = 'SlovoOnest';

/** The CSS family of a face, the system's heavy faces behind it. */
export const FAMILIES: Readonly<Record<Face, string>> = {
  word: `${WORD}, "Arial Black", sans-serif`,
  ui: `${UI}, system-ui, sans-serif`,
};

export interface FontFile {
  readonly family: string;
  readonly weight: number;
  readonly url: string;
}

/** The Edition's font files the videos draw with (OFL), under the families of `FAMILIES`. */
export const FONT_FILES: readonly FontFile[] = [
  { family: WORD, weight: 900, url: unboundedBlack },
  { family: WORD, weight: 800, url: unboundedExtraBold },
  { family: UI, weight: 500, url: onestMedium },
  { family: UI, weight: 600, url: onestSemiBold },
  { family: UI, weight: 700, url: onestBold },
];

/** The faces declared for the page, so a composition draws with the Edition's fonts. */
export function Fonts() {
  return (
    <style>
      {FONT_FILES.map(
        ({ family, url, weight }) =>
          `@font-face{font-family:${family};src:url("${url}") format("truetype");font-weight:${String(weight)};font-display:block}`,
      ).join('')}
    </style>
  );
}
