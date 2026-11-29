import { Player } from '@remotion/player';
import {
  FPS,
  FRAME_SIZES,
  OverlayComposition,
  type OverlayCompositionProps,
  overlayDurationInFrames,
} from '@slovo/studio-scenes';

import type { OverlayPreview } from './overlay-page';

/** The composition's props as a plain record, the shape Remotion's player takes. */
interface PreviewProps extends Record<string, unknown>, OverlayCompositionProps {}

function PreviewComposition(props: PreviewProps) {
  return <OverlayComposition {...props} />;
}

/** The overlay over the uploaded video, live on Remotion's player in the chosen size. */
export const PlayerOverlayPreview: OverlayPreview = ({ sourceUrl, source, overlay, size }) => {
  const frame = FRAME_SIZES[size];
  const inputProps: PreviewProps = { sourceUrl, source, overlay, size };
  return (
    <Player
      component={PreviewComposition}
      inputProps={inputProps}
      durationInFrames={overlayDurationInFrames(source, overlay)}
      fps={FPS}
      compositionWidth={frame.width}
      compositionHeight={frame.height}
      style={{ width: '100%', aspectRatio: `${String(frame.width)} / ${String(frame.height)}` }}
      controls
      loop
    />
  );
};
