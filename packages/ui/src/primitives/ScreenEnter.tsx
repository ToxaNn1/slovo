'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Polygon } from 'react-native-svg';

import { useReduceMotion } from '../providers/useReduceMotion';
import { useTokens } from '../providers/TokensProvider';
import { motion, screenEnter } from '../tokens';
import { useColumnWidth } from './useColumnWidth';

const screenEasing = Easing.bezier(...motion.screen.easing);
const sweepEasing = Easing.bezier(...motion.sweep.easing);
const fadeEasing = Easing.bezier(...motion.reduceMotion.easing);

/** How far the slanted edge reaches under the cover's body, so no hairline shows between them. */
const coverSeam = 1;

/**
 * How far in the entrance is drawn when it is `entered` of its way: it starts
 * `screenEnter.start` of its way in, so its first frame already shows part of the screen.
 */
function drawnAt(entered: number): number {
  'worklet';
  return screenEnter.start + (1 - screenEnter.start) * entered;
}

/**
 * A screen's entrance each time it gains focus: the screen slides in while
 * its slanted left edge wipes across it from the right, under a red band
 * sweeping over it. Under Reduce Motion the screen fades in once instead. Both
 * start part of their way in, so no frame shows the bare cover.
 */
export function ScreenEnter({
  focused,
  onEntered,
  barUnder = 0,
  cover,
  testID,
  children,
}: {
  /** Whether the screen is the one shown; it enters each time this turns on. */
  focused: boolean;
  /**
   * Called on the JS thread each time the entrance comes to rest, not when focus
   * cuts it short. Keep it one function: a new one starts the entrance again.
   */
  onEntered?: () => void;
  /**
   * The height of a see-through bar over the screen's foot, such as the tab
   * bar: the red band stops above it, so it never shows through (owner, 06.12).
   */
  barUnder?: number;
  /** The colour of the wipe, for a screen whose ground is not the Theme's; the background without it. */
  cover?: string | undefined;
  testID?: string;
  children: ReactNode;
}) {
  const { colors } = useTokens();
  const reduceMotion = useReduceMotion();
  const width = useColumnWidth();
  // 1 when the screen has entered, 0 where it starts.
  const entered = useSharedValue(0);
  const swept = useSharedValue(0);

  useEffect(() => {
    // Out of focus the screen is hidden; it waits there at the start, so it
    // enters from there.
    if (!focused) {
      entered.value = 0;
      swept.value = 0;
      return;
    }
    const atRest = (finished?: boolean) => {
      'worklet';
      if (finished === true && onEntered !== undefined) scheduleOnRN(onEntered);
    };
    // The hook already reads the system's Reduce Motion and «Менше руху».
    if (reduceMotion) {
      entered.value = withTiming(
        1,
        {
          duration: motion.reduceMotion.duration,
          easing: fadeEasing,
          reduceMotion: ReduceMotion.Never,
        },
        atRest,
      );
      swept.value = 1;
      return;
    }
    entered.value = withTiming(
      1,
      {
        duration: motion.screen.duration,
        easing: screenEasing,
        reduceMotion: ReduceMotion.Never,
      },
      atRest,
    );
    swept.value = withTiming(1, {
      duration: motion.sweep.duration,
      easing: sweepEasing,
      reduceMotion: ReduceMotion.Never,
    });
  }, [focused, reduceMotion, entered, swept, onEntered]);

  const contentStyle = useAnimatedStyle(() =>
    reduceMotion
      ? { opacity: drawnAt(entered.value), transform: [{ translateX: 0 }] }
      : {
          opacity: 1,
          transform: [{ translateX: (1 - drawnAt(entered.value)) * screenEnter.shift }],
        },
  );

  // The cover left of the slanted edge: it starts over the whole screen and
  // leaves by `travel` widths to the left. Only its slanted edge is an Svg:
  // Android draws an Svg into a bitmap of its size on the main thread, and one
  // of the whole cover held the entrance for 150 ms on a Galaxy S10e (31.12).
  const travel = screenEnter.travel * width;
  const slant = screenEnter.slant * width;
  const coverWidth = travel + width + slant;
  const coverColor = cover ?? colors.background;
  const coverStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -drawnAt(entered.value) * travel }],
  }));

  const bandWidth = screenEnter.band.width * width;
  const { from, to, skewX } = screenEnter.band;
  const bandStyle = useAnimatedStyle(() => ({
    // Slanted, the band at rest would still reach over an edge.
    opacity: swept.value > 0 && swept.value < 1 ? 1 : 0,
    transform: [{ translateX: (from + (to - from) * swept.value) * bandWidth }, { skewX }],
  }));

  return (
    <View style={styles.screen} testID={testID}>
      <Animated.View
        testID={testID === undefined ? undefined : `${testID}-content`}
        style={[styles.screen, contentStyle]}
      >
        {children}
      </Animated.View>
      {!reduceMotion && (
        <>
          <Animated.View
            testID={testID === undefined ? undefined : `${testID}-wipe`}
            pointerEvents="none"
            style={[styles.cover, { left: -travel, width: coverWidth }, coverStyle]}
          >
            <View
              testID={testID === undefined ? undefined : `${testID}-wipe-body`}
              style={[styles.coverBody, { right: slant, backgroundColor: coverColor }]}
            />
            <View
              testID={testID === undefined ? undefined : `${testID}-wipe-edge`}
              style={[styles.coverEdge, { width: slant + coverSeam }]}
            >
              <Svg
                width={slant + coverSeam}
                height="100%"
                viewBox={`0 0 ${String(slant + coverSeam)} 1`}
                preserveAspectRatio="none"
              >
                <Polygon
                  points={`0,0 ${String(slant + coverSeam)},0 ${String(coverSeam)},1 0,1`}
                  fill={coverColor}
                />
              </Svg>
            </View>
          </Animated.View>
          <Animated.View
            testID={testID === undefined ? undefined : `${testID}-sweep`}
            pointerEvents="none"
            style={[
              styles.band,
              { width: bandWidth, bottom: barUnder, backgroundColor: colors.accent },
              bandStyle,
            ]}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden' },
  cover: { position: 'absolute', top: 0, bottom: 0 },
  coverBody: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  coverEdge: { position: 'absolute', top: 0, bottom: 0, right: 0 },
  band: { position: 'absolute', top: 0, left: 0 },
});
