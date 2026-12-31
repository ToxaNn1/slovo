import { drawnOn } from './platform-os';

/**
 * What the two phones draw differently, kept here so that no component reads
 * the platform: how the text engine lays out a line, how a hard shadow is
 * drawn, and how far the tabs reach into the system's bottom bar.
 */

/** A platform the app is drawn on. */
export type DrawnOn = 'ios' | 'android';

/**
 * Where the text engine puts a line set tighter than its font.
 * `foot`: from the line's foot, keeping the whole descent there, so the glyphs
 * ride high (iOS). `centred`: half the leading above the ascent and half below
 * the descent, as the boards' CSS does (Android, React Native's
 * `CustomLineHeightSpan`).
 */
export type TightLine = 'foot' | 'centred';

/** A hard shadow: no blur, `depth` points straight below (and `across` to the right). */
export interface HardShadow {
  readonly depth: number;
  readonly color: string;
  readonly across?: number;
}

/** A soft shadow, as the boards' CSS `box-shadow` writes it. */
export interface SoftShadow {
  readonly depth: number;
  readonly blur: number;
  readonly color: string;
  readonly opacity: number;
}

export interface PlatformDrawing {
  readonly tightLine: TightLine;
  /**
   * How far the tabs reach into the safe area under them. iOS: 19 points into the
   * home indicator's 34 (owner, 16.11). Android: none, the gesture bar's handle
   * sits in its own 24 points and would draw over the labels.
   */
  readonly homeIndicatorOverlap: number;
  /**
   * The window height under which a card that fills its page takes the room under it
   * (`swipeStampLayout.room`) for its own text. Android: the iPhone SE's 667, as its
   * 360 × 640 phones leave a tab one line without it. iOS: none is shorter than the SE.
   */
  readonly cardFillsBelow: number;
}

const drawings: Record<DrawnOn, PlatformDrawing> = {
  ios: {
    tightLine: 'foot',
    homeIndicatorOverlap: 19,
    cardFillsBelow: 0,
  },
  android: {
    tightLine: 'centred',
    homeIndicatorOverlap: 0,
    cardFillsBelow: 667,
  },
};

export { drawnOn };

/** What `on` draws its own way. */
export function platformDrawing(on: DrawnOn = drawnOn): PlatformDrawing {
  return drawings[on];
}

/**
 * The style of a hard shadow on `on`. iOS draws the layer's shadow; Android
 * draws no `shadow*` style and takes a `boxShadow`.
 */
export function hardShadow({ depth, color, across = 0 }: HardShadow, on: DrawnOn = drawnOn) {
  return on === 'ios'
    ? {
        shadowColor: color,
        shadowOffset: { width: across, height: depth },
        shadowOpacity: 1,
        shadowRadius: 0,
      }
    : { boxShadow: [{ offsetX: across, offsetY: depth, blurRadius: 0, color }] };
}

/**
 * The style of a soft shadow on `on`: the layer's shadow on iOS, with its radius
 * half the CSS blur; a `boxShadow` with the CSS blur on Android.
 */
export function softShadow({ depth, blur, color, opacity }: SoftShadow, on: DrawnOn = drawnOn) {
  return on === 'ios'
    ? {
        shadowColor: color,
        shadowOffset: { width: 0, height: depth },
        shadowOpacity: opacity,
        shadowRadius: blur / 2,
      }
    : {
        boxShadow: [
          { offsetX: 0, offsetY: depth, blurRadius: blur, color: withOpacity(color, opacity) },
        ],
      };
}

/** A `#rrggbb` colour at `opacity`, as `rgba()`. */
function withOpacity(hex: string, opacity: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  return `rgba(${channels.join(', ')}, ${String(opacity)})`;
}
