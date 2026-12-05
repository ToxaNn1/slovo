import { loadFont } from '@remotion/fonts';
import { FONT_FILES } from '@slovo/studio-scenes';
import { useVideoConfig } from 'remotion';

// The Edition's fonts, under the families of the shared look (`FAMILIES`).
void Promise.all(
  FONT_FILES.map(({ family, url, weight }) => loadFont({ family, url, weight: String(weight) })),
);

/**
 * The frame's shape and its unit: one unit is one pixel of a 1920×1080
 * landscape frame or of a 1080×1920 portrait one, so sizes read the same.
 */
export function useLayout() {
  const { width, height } = useVideoConfig();
  const portrait = height > width;
  return { width, height, portrait, s: portrait ? width / 1080 : width / 1920 };
}
