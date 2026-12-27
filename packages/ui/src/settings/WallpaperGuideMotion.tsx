'use no memo';
// Reanimated code: the React Compiler skips this module.

import type { MascotState } from '@slovo/contracts';
import { useEffect, useRef, type ReactNode } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useMascotShown } from '../decor/MascotShown';
import { Mascot } from '../primitives/Mascot';
import { useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { wallpaperGuide } from '../tokens';
import { useGuideSize } from './wallpaper-guide-size';

const { bubble, progress } = wallpaperGuide;
const { tail } = bubble;

const timing = (duration: number) => ({
  duration,
  easing: Easing.out(Easing.quad),
  reduceMotion: ReduceMotion.Never,
});

/** One segment of the bar: it fills from its left as the reader comes to its step, and empties on the way back. */
function Segment({ full, startsFull }: { full: boolean; startsFull: boolean }) {
  const { colors } = useTokens();
  const reduceMotion = useReduceMotion();
  const filled = useSharedValue(startsFull ? 1 : 0);
  useEffect(() => {
    const to = full ? 1 : 0;
    filled.value = reduceMotion ? to : withTiming(to, timing(progress.fill));
  }, [full, reduceMotion, filled]);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: filled.value }] }));
  return (
    <View style={[styles.segment, { backgroundColor: colors.silhouette }]}>
      <Animated.View style={[styles.fill, { backgroundColor: colors.accent }, style]} />
    </View>
  );
}

/** The guide's bar: a slanted segment for each of `total` steps, filled up to the `n`-th. */
export function GuideBar({ n, total }: { n: number; total: number }) {
  return (
    <View style={styles.bar}>
      {Array.from({ length: total }, (_, index) => (
        <Segment key={index} full={index < n} startsFull={index < n - 1} />
      ))}
    </View>
  );
}

/**
 * What the Mascot says, in an outlined bubble with a tail down to it. Mounted anew for each
 * line, it grows out of its tail, or fades in under Reduce Motion. A line too long for the
 * room, as at the largest text sizes, scrolls inside the bubble. With the Mascot off it has
 * no tail.
 */
export function GuideBubble({ testID, children }: { testID: string; children: ReactNode }) {
  const { colors } = useTokens();
  const { at } = useGuideSize();
  const { width } = useWindowDimensions();
  const mascotShown = useMascotShown();
  const reduceMotion = useReduceMotion();
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.value = withTiming(1, timing(reduceMotion ? bubble.fade : bubble.grow));
  }, [reduceMotion, shown]);
  const style = useAnimatedStyle(() =>
    reduceMotion
      ? { opacity: shown.value, transform: [{ scale: 1 }] }
      : { opacity: 1, transform: [{ scale: shown.value }] },
  );
  const tip = width - 2 * at(wallpaperGuide.side) - tail.right - tail.width + tail.tip;
  return (
    <Animated.View
      testID={testID}
      style={[styles.bubble, { transformOrigin: [tip, '100%', 0] }, style]}
    >
      <View style={[styles.box, { borderColor: colors.ink, backgroundColor: colors.surface }]}>
        <ScrollView
          alwaysBounceVertical={false}
          style={styles.scroll}
          contentContainerStyle={{
            paddingVertical: at(bubble.paddingVertical),
            paddingHorizontal: at(bubble.paddingHorizontal),
          }}
        >
          {children}
        </ScrollView>
      </View>
      {mascotShown && (
        <Svg
          width={tail.width}
          height={tail.height}
          viewBox={`0 0 ${String(tail.width)} ${String(tail.height)}`}
          accessible={false}
          style={styles.tail}
        >
          <Path
            d="M2 0L34 27L36 0"
            fill={colors.surface}
            stroke={colors.ink}
            strokeWidth={bubble.border}
            strokeLinejoin="round"
          />
          {/* Opens the bubble's outline over the tail. */}
          <Path d="M4 0H35" stroke={colors.surface} strokeWidth={tail.seam} />
        </Svg>
      )}
    </Animated.View>
  );
}

/** The Mascot under the bubble's tail, hopping at each new `line`; it stands still under Reduce Motion. */
export function GuideMascot({ state, line }: { state: MascotState; line: number }) {
  const { at } = useGuideSize();
  const mascotShown = useMascotShown();
  const reduceMotion = useReduceMotion();
  const up = useSharedValue(0);
  const hopped = useRef<number>(undefined);
  useEffect(() => {
    if (hopped.current === line) return;
    hopped.current = line;
    if (reduceMotion) return;
    const half = timing(wallpaperGuide.mascot.hopDuration / 2);
    up.value = withSequence(withTiming(-wallpaperGuide.mascot.hop, half), withTiming(0, half));
  }, [line, reduceMotion, up]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: up.value }] }));
  if (!mascotShown) return null;
  return (
    <Animated.View style={[styles.mascot, { marginRight: at(wallpaperGuide.mascot.right) }, style]}>
      <Mascot state={state} width={at(wallpaperGuide.mascot.width)} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: { flex: 1, flexDirection: 'row', gap: progress.gap },
  segment: {
    flex: 1,
    height: progress.height,
    overflow: 'hidden',
    transform: [{ skewX: progress.skew }],
  },
  fill: { ...StyleSheet.absoluteFill, transformOrigin: 'left' },
  bubble: { flexShrink: 1 },
  box: {
    flexShrink: 1,
    borderWidth: bubble.border,
    borderRadius: bubble.radius,
    overflow: 'hidden',
  },
  scroll: { flexGrow: 0 },
  tail: { position: 'absolute', right: tail.right, bottom: -tail.drop },
  mascot: { alignSelf: 'flex-end' },
});
