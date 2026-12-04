import { type FreestylePieceProps, freestylePiece } from '@slovo/studio-scenes';
import { Composition } from 'remotion';

import { metadataOf } from '../remotion/piece-metadata';

import { FREESTYLE_COMPOSITION_ID, type FreestyleProps } from './freestyle-piece';

const defaults: FreestyleProps = {
  video: {
    module:
      "function Video({ h, width, height, colors }) { return h('svg', { width, height }, h('rect', { width, height, fill: colors.paper })); }",
    seconds: 5,
    size: '9:16',
    screenshots: [],
    endCard: true,
    look: 'clean',
  },
};

/** The free-style composition the service's root registers: the module draws in the render browser. */
export function FreestyleRootComposition() {
  const piece = freestylePiece(defaults);
  return (
    <Composition
      id={FREESTYLE_COMPOSITION_ID}
      component={piece.component}
      fps={piece.fps}
      {...metadataOf(piece)}
      defaultProps={piece.inputProps}
      calculateMetadata={({ props }: { props: FreestylePieceProps }) =>
        metadataOf(freestylePiece(props))
      }
    />
  );
}
