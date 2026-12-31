import type { ViewStyle } from 'react-native';

import { useFeedPhotoStress, useOnFeedPhoto } from '../providers/FeedBackgroundProvider';
import { useTokens } from '../providers/TokensProvider';
import { entryCardFrame } from '../tokens';

/**
 * The look of a card's frame: the surface outlined in ink over the red offset
 * shadow, which lies on the left of a card seen from `behind`. Over a Feed
 * Background the card has no fill, outline or shadow (owner, 31.12); it keeps
 * its room for them, so nothing on it moves. `ground` is what its content
 * fades into.
 */
export function useCardSurface(side: 'front' | 'behind' = 'front'): {
  readonly style: ViewStyle;
  readonly ground: string;
} {
  const { colors } = useTokens();
  if (useOnFeedPhoto()) return { style: { borderColor: 'transparent' }, ground: colors.background };
  return {
    style: {
      borderColor: colors.ink,
      backgroundColor: colors.surface,
      boxShadow: [
        {
          offsetX: side === 'front' ? entryCardFrame.shadow : -entryCardFrame.shadow,
          offsetY: entryCardFrame.shadow,
          blurRadius: 0,
          color: colors.accent,
        },
      ],
    },
    ground: colors.surface,
  };
}

/** The colour of the Stress mark over a headline: the accent, lifted over a photo only where it would not stand out. */
export function useStressColor(): string {
  const { colors } = useTokens();
  return useFeedPhotoStress() ?? colors.accent;
}
