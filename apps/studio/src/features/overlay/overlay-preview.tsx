import { Player } from '@remotion/player';
import { overlayPiece } from '@slovo/studio-scenes';

import type { OverlayPreview } from './overlay-page';

/** The overlay over the uploaded video, live on Remotion's player in the chosen size. */
export const PlayerOverlayPreview: OverlayPreview = ({ sourceUrl, source, overlay, size }) => {
  const piece = overlayPiece({ sourceUrl, source, overlay, size });
  return (
    <Player
      {...piece}
      style={{
        width: '100%',
        aspectRatio: `${String(piece.compositionWidth)} / ${String(piece.compositionHeight)}`,
      }}
      controls
      loop
    />
  );
};
