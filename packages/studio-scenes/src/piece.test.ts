import { DEFAULT_OVERLAY, overlaySeconds, type Size } from '@slovo/contracts/studio';
import { describe, expect, it } from 'vitest';

import { FREESTYLE_AUDIO_TAGS } from './freestyle/freestyle-sound';
import {
  type FreestylePieceProps,
  freestylePiece,
  type OverlayPieceProps,
  overlayPiece,
  type VideoPiece,
} from './piece';
import { FPS, FRAME_SIZES } from './timeline';

const SIZES: readonly Size[] = ['9:16', '1:1', '16:9'];

type AnyPiece = VideoPiece<OverlayPieceProps> | VideoPiece<FreestylePieceProps>;

function pieces(size: Size): readonly { piece: AnyPiece; seconds: number }[] {
  const source = { seconds: 7, width: 1080, height: 1920 };
  const video = {
    module: 'function Video({ h }) { return h("svg", {}); }',
    seconds: 8,
    size,
    screenshots: [],
    endCard: true,
    look: 'clean' as const,
  };
  return [
    {
      piece: overlayPiece({ sourceUrl: 'blob:video', source, overlay: DEFAULT_OVERLAY, size }),
      seconds: overlaySeconds(source, DEFAULT_OVERLAY),
    },
    { piece: freestylePiece({ video }), seconds: video.seconds },
  ];
}

describe('a piece of video', () => {
  it.each(SIZES)('gives Remotion a valid input for every kind in %s', (size) => {
    for (const { piece, seconds } of pieces(size)) {
      expect(piece.fps).toBe(FPS);
      expect(piece.compositionWidth).toBe(FRAME_SIZES[size].width);
      expect(piece.compositionHeight).toBe(FRAME_SIZES[size].height);
      expect(Number.isInteger(piece.durationInFrames)).toBe(true);
      expect(piece.durationInFrames).toBe(Math.max(1, Math.round(seconds * FPS)));
      expect(typeof piece.component).toBe('function');
    }
  });

  it('hands its props on as they came', () => {
    const [overlay, freestyle] = pieces('1:1');
    expect(overlay?.piece.inputProps).toMatchObject({ sourceUrl: 'blob:video', size: '1:1' });
    expect(freestyle?.piece.inputProps).toMatchObject({ video: { seconds: 8, size: '1:1' } });
  });

  it("asks for audio tags only for a free-style video's own sounds", () => {
    const [overlay, freestyle] = pieces('9:16');
    expect(overlay?.piece).not.toHaveProperty('numberOfSharedAudioTags');
    expect(freestyle?.piece.numberOfSharedAudioTags).toBe(FREESTYLE_AUDIO_TAGS);
  });
});
