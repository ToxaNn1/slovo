import { useWindowDimensions } from 'react-native';

import { roundShort } from '../tokens';

/** Whether the Game takes its short window's layout (iPhone SE): lower options, a tighter Round and banner. */
export function useShortRound(): boolean {
  return useWindowDimensions().height < roundShort.below;
}
