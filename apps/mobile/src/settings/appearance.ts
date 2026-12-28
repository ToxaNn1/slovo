import { inEffectWithoutRules, type Edition } from '@slovo/core';
import { appearanceTokens, type DesignTokens } from '@slovo/ui';
import { useMemo } from 'react';

import { edition as shippedEdition, editionTokenFile } from '@/edition/edition';
import { useSubscribed, type Source } from '@/opening';
import { useShell } from '@/shell-value';
import { useSettings } from '@/settings/settings';
import { useDrawnWordFont } from '@/settings/word-font';

/** The Edition as it shipped, a source that never changes, until the remote switches open. */
const shipped: Source & { readonly edition: Edition } = {
  edition: inEffectWithoutRules(shippedEdition),
  subscribe: () => () => undefined,
};

/**
 * The Edition's design tokens in the reader's Colour Set and Word Font
 * (CONTEXT.md, Colour Set, Word Font), for the whole app: a choice repaints
 * every screen at once. A switch that is off draws the Edition's first set or
 * font, today's look. It reads the switches in effect once they have opened
 * and the shipped ones until then, since it draws above their gate. Undefined
 * at launch while the chosen font loads, when the app draws nothing.
 */
export function useAppearanceTokens(): DesignTokens | undefined {
  const { colorSet, wordFont } = useSettings().current;
  const opening = useSubscribed(useShell().remoteSwitches, ({ state }) => state);
  const switches = opening.status === 'ready' ? opening.value : shipped;
  const edition = useSubscribed(switches, (source) => source.edition);
  const setsOn = edition.isFeatureEnabled('colorSets');
  const fontsOn = edition.isFeatureEnabled('wordFonts');
  const chosenFont = fontsOn
    ? editionTokenFile.wordFonts?.slice(1).find(({ id }) => id === wordFont)
    : undefined;
  const drawnFont = useDrawnWordFont(chosenFont);
  return useMemo(
    () =>
      drawnFont === undefined
        ? undefined
        : appearanceTokens(editionTokenFile, {
            colorSet: setsOn ? colorSet : undefined,
            wordFont: drawnFont.id,
          }),
    [colorSet, setsOn, drawnFont],
  );
}
