import { DEFAULT_OVERLAY, POST_SLIDE } from '@slovo/contracts/studio';
import {
  type OverlayPieceProps,
  overlayPiece,
  WordPost,
  type WordPostProps,
} from '@slovo/studio-scenes';
import { Composition, registerRoot, Still } from 'remotion';

import { FreestyleRootComposition } from '../freestyle/freestyle-root';
import { metadataOf } from './piece-metadata';
import { OVERLAY_COMPOSITION_ID, POST_COMPOSITION_ID } from './composition-id';

/** The «Пост» slide's props as a plain record, the shape Remotion takes. */
type PostProps = Record<string, unknown> & WordPostProps;

const postProps: PostProps = { slide: 'cover', title: 'Слова, яких тобі бракувало.' };

const overlayProps: OverlayPieceProps = {
  sourceUrl: '',
  source: { seconds: 3, width: 1080, height: 1920 },
  overlay: DEFAULT_OVERLAY,
  size: '9:16',
};

/** The Remotion root the service bundles: an uploaded video with our overlay, a free-style video, a «Пост» slide. */
function Root() {
  const overlay = overlayPiece(overlayProps);
  return (
    <>
      <Composition
        id={OVERLAY_COMPOSITION_ID}
        component={overlay.component}
        fps={overlay.fps}
        {...metadataOf(overlay)}
        defaultProps={overlayProps}
        calculateMetadata={({ props }: { props: OverlayPieceProps }) =>
          metadataOf(overlayPiece(props))
        }
      />
      <FreestyleRootComposition />
      <Still
        id={POST_COMPOSITION_ID}
        component={(props: PostProps) => <WordPost {...props} />}
        {...POST_SLIDE}
        defaultProps={postProps}
      />
    </>
  );
}

registerRoot(Root);
