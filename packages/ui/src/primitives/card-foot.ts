import { useWindowDimensions } from 'react-native';

import { platformDrawing, space } from '../tokens';

/** Whether the window is so short that a card takes the room under it for its text (`cardFillsBelow`). */
export function useCardFills(): boolean {
  return useWindowDimensions().height < platformDrawing().cardFillsBelow;
}

/**
 * The room a page keeps under a card its height: the board's 24 points, or the
 * 12 of its sides on a window so short that the card's text needs the rest.
 */
export function useCardFoot(): number {
  return useCardFills() ? space[3] : space[6];
}
