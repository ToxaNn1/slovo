import { createContext, useContext } from 'react';
import { useWindowDimensions } from 'react-native';

import { platformDrawing, swipeStampLayout } from '../tokens';

/**
 * How much of the foot of a tabbed card's content the Knowledge Mark's stamp
 * covers, raised over the tab bar on a card that fills its page: its height
 * and its tilt's reach, or 0 with no stamp. The tabs keep that much room
 * empty over the bar, so the stamp covers no line (#2257).
 */
export const StampCoverContext = createContext(0);

/** The room the stamp covers over the tab bar; see `StampCoverContext`. */
export const useStampCover = () => useContext(StampCoverContext);

/**
 * The room a card that fills its page leaves under it, or none on a window so
 * short that the card's text needs it (`cardFillsBelow`). A raised stamp stands
 * as much lower over the page's foot, so it keeps its place on the card.
 */
export function useStampRoom(): number {
  return useWindowDimensions().height < platformDrawing().cardFillsBelow
    ? 0
    : swipeStampLayout.room;
}
