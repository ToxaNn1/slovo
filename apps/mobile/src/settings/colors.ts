import type { Edition } from '@slovo/core';
import type { ColorSetOption, WordFontOption } from '@slovo/ui';

import { editionStrings, editionTokenFile } from '@/edition/edition';

const strings = editionStrings.settings.colors;

/**
 * The Colour Sets the reader may choose (CONTEXT.md, Colour Set), named from
 * the Edition strings, in the Edition's order; none while `colorSets` is off.
 */
export function colorSetOptions(edition: Edition): readonly ColorSetOption[] {
  if (!edition.isFeatureEnabled('colorSets')) return [];
  return (editionTokenFile.colorSets ?? []).map(({ id, light, dark }) => ({
    id,
    name: strings.sets[id] ?? id,
    light,
    dark,
  }));
}

/**
 * The Word Fonts the reader may choose (CONTEXT.md, Word Font), named from the
 * Edition strings; none while `wordFonts` is off.
 */
export function wordFontOptions(edition: Edition): readonly WordFontOption[] {
  if (!edition.isFeatureEnabled('wordFonts')) return [];
  return (editionTokenFile.wordFonts ?? []).map(({ id }) => ({
    id,
    name: strings.fonts[id] ?? id,
  }));
}

/** The id the reader chose, or the first option's for an id the Edition no longer has. */
export function chosenOf(
  options: readonly { readonly id: string }[],
  chosen: string,
): string | undefined {
  return (options.find(({ id }) => id === chosen) ?? options[0])?.id;
}

/**
 * The «Кольори» row's value: the name of the Colour Set in effect, or of the
 * Word Font while only fonts are on offer.
 */
export function colorsRowValue(
  edition: Edition,
  current: { readonly colorSet: string; readonly wordFont: string },
): string | undefined {
  const sets = colorSetOptions(edition);
  const set = sets.find(({ id }) => id === chosenOf(sets, current.colorSet));
  if (set !== undefined) return set.name;
  const fonts = wordFontOptions(edition);
  return fonts.find(({ id }) => id === chosenOf(fonts, current.wordFont))?.name;
}

/** Whether the «Кольори» row is on offer: a choice of sets, or of fonts. */
export function colorsOnOffer(edition: Edition): boolean {
  return colorSetOptions(edition).length > 1 || wordFontOptions(edition).length > 1;
}
