import { createContext, useContext } from 'react';

import { useCardFills } from '../primitives/card-foot';
import { swipeStampLayout } from '../tokens';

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
 * short that the card's text needs it (`cardFillsBelow`). The raised stamp hangs
 * off the card, not the page, so it keeps its place on the card either way.
 */
export function useStampRoom(): number {
  return useCardFills() ? 0 : swipeStampLayout.room;
}
