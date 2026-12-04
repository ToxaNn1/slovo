import type { VideoPiece } from '@slovo/studio-scenes';

/** What Remotion asks of a composition for the props of one job: the piece's length and frame. */
export function metadataOf(
  piece: Pick<VideoPiece, 'durationInFrames' | 'compositionWidth' | 'compositionHeight'>,
): {
  readonly durationInFrames: number;
  readonly width: number;
  readonly height: number;
} {
  return {
    durationInFrames: piece.durationInFrames,
    width: piece.compositionWidth,
    height: piece.compositionHeight,
  };
}
