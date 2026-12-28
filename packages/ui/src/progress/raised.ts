import { useWindowDimensions } from 'react-native';

import { useTokens } from '../providers/TokensProvider';
import { profileScreen } from '../tokens';

/**
 * The colour of a track, or of a quiet tile with a mark, on the Profile's
 * cards: the sunken cream in the light Theme, and in the dark one the
 * lighter `highlight`, since the sunken colour is darker than the card there.
 */
export function useRaised(): string {
  const { colors, colorScheme } = useTokens();
  return colorScheme === 'light' ? colors.surfaceSunken : colors.highlight;
}

/** Whether the phone is narrower than the Profile's board, where its big parts take their compact sizes. */
export function useProfileCompact(): boolean {
  return useWindowDimensions().width < profileScreen.compactBelow;
}
