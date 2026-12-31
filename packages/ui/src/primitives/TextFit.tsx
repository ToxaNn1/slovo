import {
  createContext,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  PixelRatio,
  Platform,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type TextLayoutEvent,
} from 'react-native';

/**
 * Drawing a text whole in its room at every Text size: the one rule every
 * text that measures itself to fit follows. A text that shrinks to fit is
 * measured in an unseen copy (`UnseenMeasure`), the measure counts only for
 * what it was taken for (`useTextFit`'s key), a room not laid out yet never
 * scales a text away, and a text stays hidden until it is settled.
 */

/**
 * Slack against rounding: a text shrunk to its room's width is drawn a point
 * narrower than the room, so rounding never pushes it back over the edge, and
 * a measured height may run half a point past its room and still fit.
 */
const fitSlack = { width: 1, height: 0.5 } as const;

/**
 * The scale a line `natural` wide at full size is drawn at in a room `room`
 * wide: its full size while it fits, else just under the room. A line that
 * fits keeps its size, so a view that hugs the text never narrows it again.
 */
export function widthScale(room: number, natural: number): number {
  return natural > room ? (room - fitSlack.width) / natural : 1;
}

/** Whether a line `natural` wide fits a room `room` wide with the slack to spare. */
export function fitsWidth(natural: number, room: number): boolean {
  return natural + fitSlack.width <= room;
}

/** Whether what was measured `measured` tall fits a room `room` tall. */
export function fitsHeight(measured: number, room: number): boolean {
  return measured <= room + fitSlack.height;
}

/**
 * The scale content `natural` big at full size is drawn at in a room `room`
 * big: never above its full size, and no wider or taller than the room. A
 * side not measured yet (0) does not limit it.
 */
export function boxScale(
  room: { readonly width: number; readonly height: number },
  natural: { readonly width: number; readonly height: number },
): number {
  return Math.min(
    1,
    natural.width > 0 ? room.width / natural.width : 1,
    natural.height > 0 ? room.height / natural.height : 1,
  );
}

/**
 * The scale a wrapping text drawn at `scale`, measured `measured` tall with
 * `padding` around it, takes to fit a room `room` tall: the same while it
 * fits, smaller by about the share of its area missing when it does not, by
 * `margin` more, and never under `floor`. Lines grow with the font size and so
 * does every line's length: a text's area goes as the square of its scale.
 */
export function areaScale({
  measured,
  room,
  scale,
  padding,
  floor,
  margin,
}: {
  readonly measured: number;
  readonly room: number | undefined;
  readonly scale: number;
  readonly padding: number;
  readonly floor: number;
  readonly margin: number;
}): number {
  if (room === undefined || fitsHeight(measured, room) || scale <= floor) return scale;
  const space = room - padding;
  const text = measured - padding;
  if (space <= 0 || text <= 0) return scale;
  return Math.max(floor, scale * Math.sqrt(space / text) * margin);
}

/**
 * The font size a text `fontSize` big at full size is drawn at, shrunk to
 * `scale`. Android draws a font size rounded up to a whole pixel, so a text
 * shrunk by less than a pixel was drawn at its full size and a word measured
 * to fit broke inside itself («Мист / ецтво», #2869). With `pixelsPerPoint`,
 * a shrunk size is rounded down to a whole pixel, a hair under it, so the
 * rounding up lands on that pixel and never above the scale. A text at its full
 * size keeps it, as its measured copy does. Never under a pixel: Android closes the app on a
 * font size of 0.
 */
export function shrunkFontSize(
  fontSize: number,
  scale: number,
  pixelsPerPoint: number | undefined,
): number {
  const size = fontSize * scale;
  if (scale >= 1 || pixelsPerPoint === undefined) return size;
  return (Math.max(1, Math.floor(size * pixelsPerPoint + 1e-6)) - 0.01) / pixelsPerPoint;
}

/**
 * The pixels a point of font size takes on Android at the user's text size,
 * capped by `maxFontSizeMultiplier` as React Native caps it; `undefined` on
 * iOS, which draws a font size as given.
 */
export function fontPixelsPerPoint({
  allowFontScaling,
  maxFontSizeMultiplier,
}: {
  readonly allowFontScaling?: boolean | undefined;
  readonly maxFontSizeMultiplier?: number | null | undefined;
}): number | undefined {
  if (Platform.OS !== 'android') return undefined;
  const fontScale = allowFontScaling === false ? 1 : PixelRatio.getFontScale();
  const capped =
    maxFontSizeMultiplier != null && maxFontSizeMultiplier >= 1
      ? Math.min(fontScale, maxFontSizeMultiplier)
      : fontScale;
  return PixelRatio.get() * capped;
}

/** How far a text that steps down to fit shrinks at a time, as a share of its full size. */
export const shrinkStep = 0.05;

/**
 * A scale that steps down by `shrinkStep` while what is drawn at it does not
 * fit, until `floor`. Each report names the scale it was measured at, so a
 * stale measure never steps twice. It is `settled` once a measure at its
 * scale fits or finds it at its floor: a text that steps stays hidden until then.
 */
export function useShrinkSteps(
  floor: number,
): [scale: number, report: (measuredAt: number, fits: boolean) => void, settled: boolean] {
  const [steps, setSteps] = useState<{ scale: number; settledAt: number | undefined }>({
    scale: 1,
    settledAt: undefined,
  });
  const report = useCallback(
    (measuredAt: number, fits: boolean) => {
      setSteps((current) => {
        if (current.scale !== measuredAt) return current;
        if (fits || current.scale <= floor) {
          return current.settledAt === measuredAt ? current : { ...current, settledAt: measuredAt };
        }
        return {
          scale: Math.max(floor, Math.round((current.scale - shrinkStep) * 100) / 100),
          settledAt: undefined,
        };
      });
    },
    [floor],
  );
  return [steps.scale, report, steps.settledAt === steps.scale];
}

/**
 * The room a text is drawn in and its widest line as measured, for one
 * `key`: whatever the measure depends on, such as the text and the size it
 * was tried at. A measure taken for another key is passed over, and so is a
 * room not laid out yet, which reports no width. `scale` is `widthScale` of
 * the two, `undefined` until both are known; the text is settled then.
 */
export function useTextFit(key: string): {
  readonly room: number | undefined;
  readonly widest: number | undefined;
  readonly scale: number | undefined;
  readonly onRoomLayout: (event: LayoutChangeEvent) => void;
  readonly onMeasureLayout: (event: TextLayoutEvent) => void;
} {
  const [room, setRoom] = useState<number>();
  const [measure, setMeasure] = useState<{ readonly key: string; readonly width: number }>();
  const widest = measure?.key === key ? measure.width : undefined;
  return {
    room,
    widest,
    scale: room === undefined || widest === undefined ? undefined : widthScale(room, widest),
    onRoomLayout: (event) => {
      const { width } = event.nativeEvent.layout;
      if (width > 0) setRoom(width);
    },
    onMeasureLayout: (event) => {
      const width = Math.max(0, ...event.nativeEvent.lines.map((line) => line.width));
      if (Number.isFinite(width)) setMeasure({ key, width });
    },
  };
}

type TellWaiting = (id: string, waiting: boolean) => void;

/** Where the fitting texts of content drawn anew tell that they still wait for their measure. */
const WaitingTextsContext = createContext<TellWaiting | undefined>(undefined);

/** Tells the `TextsSettling` around a text whether the text still waits, unseen, for its measure. */
export function useWaitingText(waiting: boolean): void {
  const tell = useContext(WaitingTextsContext);
  const id = useId();
  useLayoutEffect(() => {
    if (!waiting) return;
    tell?.(id, true);
    return () => tell?.(id, false);
  }, [tell, id, waiting]);
}

/**
 * Whether any text of the content drawn in `TextsSettling` with this `tell`
 * still waits for its measure, so what the content takes the place of stays in
 * sight until every text of it shows. Known once the content is laid out.
 */
export function useTextsSettling(): { readonly waiting: boolean; readonly tell: TellWaiting } {
  const [texts, setTexts] = useState<ReadonlySet<string>>(() => new Set());
  const tell = useCallback<TellWaiting>((id, waiting) => {
    setTexts((now) => {
      const next = new Set(now);
      if (waiting) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  return { waiting: texts.size > 0, tell };
}

/** The content whose texts `useTextsSettling` waits for. */
export function TextsSettling({ tell, children }: { tell: TellWaiting; children: ReactNode }) {
  return <WaitingTextsContext value={tell}>{children}</WaitingTextsContext>;
}

/** A line wide enough that no measured line of a fitting text wraps in it. */
const unbounded = 10000;

/**
 * The unseen copy a fitting text is measured in: out of the layout, at the
 * top left of its parent, so nothing clips it and it moves nothing; never
 * seen, touched or read by VoiceOver. It is `width` wide, or wide enough that
 * no line wraps.
 */
export function UnseenMeasure({
  width = unbounded,
  children,
}: {
  width?: number | undefined;
  children: ReactNode;
}) {
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.unseen, { width }]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  unseen: { position: 'absolute', top: 0, left: 0, opacity: 0 },
});
