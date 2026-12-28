import type { WordFont } from '@slovo/contracts';
import { isLoaded, loadAsync } from 'expo-font';
import { useEffect, useState } from 'react';
import wordFonts from 'slovo-editions/word-fonts';

import { logError } from '@/diagnostics/log';

/** How long the launch waits for the chosen Word Font under the native splash before it draws the default. */
const LAUNCH_WAIT_MS = 1_000;

/** The Word Font the app is drawn in: its id, undefined for the Edition's default. */
export interface DrawnWordFont {
  readonly id: string | undefined;
}

const DEFAULT: DrawnWordFont = { id: undefined };

/** The families of every file of a Word Font; none for the default, which the build embeds. */
function familiesOf(font: WordFont | undefined): readonly string[] {
  const { word, ui } = font?.faces ?? {};
  return [...(word?.files ?? []), ...(ui?.files ?? [])].map(({ family }) => family);
}

/** Loads every file of a Word Font from the bundle; fails when any of them does. */
async function loadFont(font: WordFont): Promise<void> {
  const files = familiesOf(font).map((family) => {
    const file = wordFonts[family];
    if (file === undefined) throw new Error(`The bundle has no Word Font file ${family}`);
    return [family, file] as const;
  });
  await loadAsync(Object.fromEntries(files));
}

/**
 * The Word Font to draw the whole app in once the reader chose `chosen`
 * (undefined for the default). Only the default is embedded in the build; any
 * other loads from the bundle, and iOS would draw the system font meanwhile,
 * so it is drawn only once every file of it has loaded. At launch that is
 * undefined, for the app to draw nothing under the native splash, for a second
 * at most; later the font drawn last stays. A font that fails gives the default.
 */
export function useDrawnWordFont(chosen: WordFont | undefined): DrawnWordFont | undefined {
  const [drawn, setDrawn] = useState<DrawnWordFont>();
  const id = chosen?.id;
  const ready = familiesOf(chosen).every((family) => isLoaded(family));
  // Kept, so the font stays drawn while the next choice loads.
  if (ready && (drawn === undefined || drawn.id !== id)) setDrawn({ id });

  useEffect(() => {
    if (chosen === undefined || familiesOf(chosen).every((family) => isLoaded(family))) {
      return undefined;
    }
    let current = true;
    const wait = setTimeout(() => {
      setDrawn((last) => last ?? DEFAULT);
    }, LAUNCH_WAIT_MS);
    loadFont(chosen).then(
      () => {
        if (current) setDrawn({ id: chosen.id });
      },
      (error: unknown) => {
        logError('Could not load the Word Font', error);
        if (current) setDrawn(DEFAULT);
      },
    );
    return () => {
      current = false;
      clearTimeout(wait);
    };
  }, [chosen]);

  return drawn;
}
