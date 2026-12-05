import type { Size } from '@slovo/contracts/studio';

/** A box in frame pixels: `right` and `bottom` are coordinates, not insets. */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** Where a scene puts things in a frame of one size. */
export interface Layout {
  readonly size: Size;
  readonly width: number;
  readonly height: number;
  /** One unit is one pixel of the 1080×1920 frame; the shorter frames scale it down. */
  readonly unit: number;
  /** Where everything that matters sits, clear of the platforms' interface. */
  readonly safe: Box;
  /** Рупор's corner, when a scene shows him beside its text. */
  readonly rupor: Box;
  /** The text's box while Рупор stands in his corner; without him the text takes `safe`. */
  readonly text: Box;
}

interface Spec {
  readonly width: number;
  readonly height: number;
  readonly unit: number;
  readonly safe: Box;
  /** Рупор's corner: a strip along the bottom of the safe area, or a column at its right. */
  readonly corner: {
    readonly at: 'bottom' | 'right';
    readonly span: number;
    readonly reach: number;
  };
}

const GAP = 24;

/**
 * 9:16 goes to Reels, TikTok and Shorts, whose interface covers the top, the
 * bottom and a strip of buttons on the right (the safe zone of apps/video);
 * 4:5 and 1:1 go to feeds with plain margins; 16:9 keeps 5% margins.
 */
const SPECS: Readonly<Record<Size, Spec>> = {
  '9:16': {
    width: 1080,
    height: 1920,
    unit: 1,
    safe: { left: 60, top: 240, right: 940, bottom: 1450 },
    corner: { at: 'bottom', span: 300, reach: 380 },
  },
  '4:5': {
    width: 1080,
    height: 1350,
    unit: 0.82,
    safe: { left: 72, top: 84, right: 1008, bottom: 1266 },
    corner: { at: 'bottom', span: 250, reach: 320 },
  },
  '1:1': {
    width: 1080,
    height: 1080,
    unit: 0.7,
    safe: { left: 64, top: 64, right: 1016, bottom: 1016 },
    corner: { at: 'bottom', span: 210, reach: 280 },
  },
  '16:9': {
    width: 1920,
    height: 1080,
    unit: 0.78,
    safe: { left: 96, top: 54, right: 1824, bottom: 1026 },
    corner: { at: 'right', span: 360, reach: 300 },
  },
};

/** The layout of a size: its frame, its unit, its safe area, Рупор's corner and the text beside him. */
export function layout(size: Size): Layout {
  const { width, height, unit, safe, corner } = SPECS[size];
  if (corner.at === 'bottom') {
    const centre = (safe.left + safe.right) / 2;
    const rupor = {
      left: centre - corner.reach / 2,
      top: safe.bottom - corner.span,
      right: centre + corner.reach / 2,
      bottom: safe.bottom,
    };
    return { size, width, height, unit, safe, rupor, text: { ...safe, bottom: rupor.top - GAP } };
  }
  const rupor = {
    left: safe.right - corner.span,
    top: safe.bottom - corner.reach,
    right: safe.right,
    bottom: safe.bottom,
  };
  return { size, width, height, unit, safe, rupor, text: { ...safe, right: rupor.left - GAP } };
}
