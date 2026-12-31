import { useId, useState } from 'react';
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { scrollMoreHint } from '../tokens';
import { Icon } from './Icon';

/** What a box that scrolls inside itself reports, and whether more of it lies below. */
export interface ScrollMore {
  readonly more: boolean;
  /** Whether the content is taller than the box, wherever it is scrolled to. */
  readonly overruns: boolean;
  readonly onLayout: (event: LayoutChangeEvent) => void;
  readonly onContentSizeChange: (width: number, height: number) => void;
  readonly onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** The bottom of the box in its content's points, as a page's `PagerScrollView` tells it. */
  readonly onScrolledTo: (depth: number) => void;
}

/**
 * Whether a scroll view has more of its content below what shows: its
 * height, its content's height and how far it has scrolled, as it reports them.
 * `blank` is the empty room at the content's foot, such as its bottom padding:
 * while no more than that lies below, nothing is cut and no sign is due.
 */
export function useScrollMore(blank = 0): ScrollMore {
  const [box, setBox] = useState({ height: 0, content: 0, offset: 0 });
  const hidden = box.content - box.offset - box.height;
  return {
    overruns: box.content - box.height > scrollMoreHint.slack && box.height > 0,
    more: hidden > blank + scrollMoreHint.slack && box.height > 0,
    onLayout: ({ nativeEvent }) => {
      const { height } = nativeEvent.layout;
      setBox((now) => (now.height === height ? now : { ...now, height }));
    },
    onContentSizeChange: (_, content) => {
      setBox((now) => (now.content === content ? now : { ...now, content }));
    },
    onScroll: ({ nativeEvent }) => {
      const offset = nativeEvent.contentOffset.y;
      setBox((now) => (now.offset === offset ? now : { ...now, offset }));
    },
    onScrolledTo: (depth) => {
      setBox((now) => {
        const offset = Math.max(depth - now.height, 0);
        return now.offset === offset ? now : { ...now, offset };
      });
    },
  };
}

/**
 * The sign at the bottom of a box that scrolls inside itself while more of
 * it lies below: `color`, the box's own, fading in upwards, with a down arrow
 * in `ink` over it. Over a photo the box has no ground of its own, so the
 * colour gets only `photoScrim` strong, fades out again below the box and
 * reaches past the page's sides: no edge of it shows. It lies over the box's
 * bottom edge, catches no touches and is hidden from VoiceOver, which reaches
 * every row anyway.
 */
export function ScrollMoreHint({
  more,
  color,
  ink,
  photoScrim,
  testID,
}: {
  more: boolean;
  color: string;
  ink: string;
  photoScrim?: number | undefined;
  testID?: string | undefined;
}) {
  const gradient = useId();
  if (!more) return null;
  const overPhoto = photoScrim !== undefined;
  return (
    <View
      testID={testID}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.hint}
    >
      <Svg style={overPhoto ? styles.overPhoto : StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={0} />
            <Stop offset={overPhoto ? 0.5 : 1} stopColor={color} stopOpacity={photoScrim ?? 1} />
            <Stop offset="1" stopColor={color} stopOpacity={overPhoto ? 0 : 1} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${gradient})`} />
      </Svg>
      <View style={styles.arrow}>
        <Icon name="up" color={ink} size={scrollMoreHint.arrow} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hint: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: scrollMoreHint.fade,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  // As far below the box as above its edge, and wider than any card's margin to the page's side.
  overPhoto: {
    position: 'absolute',
    top: 0,
    bottom: -scrollMoreHint.fade,
    left: -scrollMoreHint.photoReach,
    right: -scrollMoreHint.photoReach,
  },
  // The «up» arrow turned over.
  arrow: { transform: [{ rotate: '180deg' }], marginBottom: scrollMoreHint.arrow / 2 },
});
