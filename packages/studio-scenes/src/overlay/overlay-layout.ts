import type { Overlay, Placement, Size, Source } from '@slovo/contracts/studio';
import { overlaySeconds } from '@slovo/contracts/studio';

import { type Box, layout } from '../layout';
import { ruporHeight } from '../rupor';
import { FPS, FRAME_SIZES } from '../timeline';

/** The logo's width to its height: the SLOVO wordmark on its badge. */
export const LOGO_ASPECT = 2.6;

/** Рупор's sticker width as a share of the frame's shorter side. */
const STICKER_SHARE = 0.24;
/** The text line's height as a share of the frame's shorter side. */
const TEXT_SHARE = 0.13;
const GAP = 24;

/** Where the overlay puts things in a frame of one size. */
export interface OverlayLayout {
  readonly size: Size;
  readonly width: number;
  readonly height: number;
  /** One unit is one pixel of the 1080×1920 frame, as in the Scenario's layout. */
  readonly unit: number;
  /** Where the source is drawn: over the frame (`crop`), or whole inside it (`fit`). */
  readonly video: Box;
  /** The blurred copy of the source behind a `fit` video; null for `crop`. */
  readonly backdrop: Box | null;
  readonly logo: Box;
  readonly sticker: Box | null;
  readonly text: Box | null;
}

const boxOf = (left: number, top: number, width: number, height: number): Box => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});
const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));

/** The source scaled to cover (`crop`) or fit inside (`fit`) the frame, centred. */
function scaled(
  frame: { width: number; height: number },
  source: { width: number; height: number },
  cover: boolean,
): Box {
  const scales = [frame.width / source.width, frame.height / source.height];
  const scale = cover ? Math.max(...scales) : Math.min(...scales);
  const width = source.width * scale;
  const height = source.height * scale;
  return boxOf((frame.width - width) / 2, (frame.height - height) / 2, width, height);
}

/** A box of a width and height placed in a corner of the safe area, or centred on a free point inside the frame. */
function placed(
  place: Placement,
  width: number,
  height: number,
  safe: Box,
  frame: { width: number; height: number },
): Box {
  if (place.kind === 'free') {
    const left = clamp(place.x * frame.width - width / 2, 0, frame.width - width);
    const top = clamp(place.y * frame.height - height / 2, 0, frame.height - height);
    return boxOf(left, top, width, height);
  }
  const [vertical, horizontal] = place.corner.split('-');
  const left = horizontal === 'left' ? safe.left : safe.right - width;
  const top = vertical === 'top' ? safe.top : safe.bottom - height;
  return boxOf(left, top, width, height);
}

const atTop = (place: Placement) => place.kind === 'corner' && place.corner.startsWith('top');
const atBottom = (place: Placement) => place.kind === 'corner' && place.corner.startsWith('bottom');

/**
 * The layout of an uploaded video with our overlay in a size: the video
 * cropped or fitted, the logo and Рупор's sticker in a corner of the safe
 * area or on a free point, the text line along the top or the bottom of the
 * safe area, clear of whatever sits in a corner on its side.
 */
export function overlayLayout(
  size: Size,
  source: Pick<Source, 'width' | 'height'>,
  overlay: Overlay,
): OverlayLayout {
  const frame = FRAME_SIZES[size];
  const { safe, unit } = layout(size);
  const shorter = Math.min(frame.width, frame.height);
  const cover = overlay.fit === 'crop';

  const logoWidth = shorter * overlay.logo.size;
  const logo = placed(overlay.logo.place, logoWidth, logoWidth / LOGO_ASPECT, safe, frame);

  const stickerWidth = shorter * STICKER_SHARE;
  const sticker =
    overlay.sticker === null
      ? null
      : placed(overlay.sticker.place, stickerWidth, ruporHeight(stickerWidth), safe, frame);

  let text: Box | null = null;
  if (overlay.text !== null) {
    const height = shorter * TEXT_SHARE;
    const corners = [
      { box: logo, place: overlay.logo.place },
      ...(sticker === null || overlay.sticker === null
        ? []
        : [{ box: sticker, place: overlay.sticker.place }]),
    ];
    if (overlay.text.at === 'top') {
      const top = Math.max(
        safe.top,
        ...corners.filter(({ place }) => atTop(place)).map(({ box }) => box.bottom + GAP),
      );
      text = {
        left: safe.left,
        top,
        right: safe.right,
        bottom: Math.min(safe.bottom, top + height),
      };
    } else {
      const bottom = Math.min(
        safe.bottom,
        ...corners.filter(({ place }) => atBottom(place)).map(({ box }) => box.top - GAP),
      );
      text = {
        left: safe.left,
        top: Math.max(safe.top, bottom - height),
        right: safe.right,
        bottom,
      };
    }
  }

  return {
    size,
    ...frame,
    unit,
    video: scaled(frame, source, cover),
    backdrop: cover ? null : scaled(frame, source, true),
    logo,
    sticker,
    text,
  };
}

/** The frames of the video an overlay makes: the source, then the end card. */
export const overlayDurationInFrames = (source: Pick<Source, 'seconds'>, overlay: Overlay) =>
  Math.max(1, Math.round(overlaySeconds(source, overlay) * FPS));
