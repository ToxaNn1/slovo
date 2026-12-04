import type { ComponentType } from 'react';

import {
  FreestyleComposition,
  type FreestyleCompositionProps,
} from './freestyle/freestyle-composition';
import { freestyleDurationInFrames } from './freestyle/freestyle-api';
import { FREESTYLE_AUDIO_TAGS } from './freestyle/freestyle-sound';
import { OverlayComposition, type OverlayCompositionProps } from './overlay/overlay-composition';
import { overlayDurationInFrames } from './overlay/overlay-layout';
import { FPS, FRAME_SIZES } from './timeline';

/** A composition's props as a plain record, the shape Remotion takes. */
type Props<P> = Record<string, unknown> & P;

/**
 * One piece of video as Remotion takes it: the composition, its props, its
 * rate, length and frame, and the audio tags it plays through. The render
 * service's root, the Studio's player and its browser Render hand it on
 * without knowing which kind of video it is.
 */
export interface VideoPiece<P extends Record<string, unknown> = Record<string, unknown>> {
  readonly component: ComponentType<P>;
  readonly inputProps: P;
  readonly fps: number;
  readonly durationInFrames: number;
  readonly compositionWidth: number;
  readonly compositionHeight: number;
  /** Set only for a piece that plays its own sounds; Remotion's default otherwise. */
  readonly numberOfSharedAudioTags?: number;
}

export type OverlayPieceProps = Props<OverlayCompositionProps>;
export type FreestylePieceProps = Props<FreestyleCompositionProps>;

function OverlayPiece(props: OverlayPieceProps) {
  return <OverlayComposition {...props} />;
}

function FreestylePiece(props: FreestylePieceProps) {
  return <FreestyleComposition {...props} />;
}

/** An uploaded video with our overlay. */
export function overlayPiece(props: OverlayCompositionProps): VideoPiece<OverlayPieceProps> {
  const frame = FRAME_SIZES[props.size];
  return {
    component: OverlayPiece,
    inputProps: { ...props },
    fps: FPS,
    durationInFrames: overlayDurationInFrames(props.source, props.overlay),
    compositionWidth: frame.width,
    compositionHeight: frame.height,
  };
}

/** A free-style video: the module draws it in the browser that plays or renders it. */
export function freestylePiece(props: FreestyleCompositionProps): VideoPiece<FreestylePieceProps> {
  const frame = FRAME_SIZES[props.video.size];
  return {
    component: FreestylePiece,
    inputProps: { ...props },
    fps: FPS,
    durationInFrames: freestyleDurationInFrames(props.video),
    compositionWidth: frame.width,
    compositionHeight: frame.height,
    numberOfSharedAudioTags: FREESTYLE_AUDIO_TAGS,
  };
}
