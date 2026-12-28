import { useWindowDimensions } from 'react-native';

import { useTokens } from '../providers/TokensProvider';
import { roleAt, wallpaperGuide, wallpaperGuideSizes } from '../tokens';

/** A size on the iPhone SE and on the Pro Max. */
type SizePair = readonly [number, number];

/**
 * The daily wallpaper guide's sizes on this window: `at` takes a pair of the tokens to the
 * window's share between the iPhone SE and the Pro Max, `text` a type role of the guide.
 */
export function useGuideSize() {
  const tokens = useTokens();
  const { width } = useWindowDimensions();
  const [narrow, wide] = wallpaperGuide.widths;
  const share = Math.min(1, Math.max(0, (width - narrow) / (wide - narrow)));
  const at = ([small, large]: SizePair) => small + (large - small) * share;
  return {
    at,
    text: (role: keyof typeof wallpaperGuideSizes) =>
      roleAt(role, tokens, at(wallpaperGuideSizes[role])),
  };
}
