import { useWindowDimensions } from 'react-native';

import { feedShort } from '../tokens';

/** Whether the Feed's notice cards take their short window's layout (iPhone SE): tighter padding and gaps. */
export function useShortFeed(): boolean {
  return useWindowDimensions().height < feedShort.below;
}
