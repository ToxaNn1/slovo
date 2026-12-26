import { isLoaded, loadAsync } from 'expo-font';
import { useEffect, useState } from 'react';
import wordFonts from 'slovo-editions/word-fonts';

import { logError } from '@/diagnostics/log';

/**
 * Whether a Word Font's family can be drawn. The build embeds only the default
 * font, so any other loads from the bundle once chosen, and until then, or if
 * it fails, the headword keeps the default: iOS would draw the system font.
 */
export function useWordFontReady(family: string | undefined): boolean {
  const [loaded, setLoaded] = useState<string>();
  const source = family === undefined ? undefined : wordFonts[family];
  useEffect(() => {
    if (family === undefined || source === undefined || isLoaded(family)) return undefined;
    let current = true;
    loadAsync(family, source).then(
      () => {
        if (current) setLoaded(family);
      },
      (error: unknown) => {
        logError('Could not load the Word Font', error);
      },
    );
    return () => {
      current = false;
    };
  }, [family, source]);
  return family !== undefined && (loaded === family || isLoaded(family));
}
