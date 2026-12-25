'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useEffect, useRef } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { DigitText } from '../primitives/DigitText';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { useReduceMotionKnown } from '../providers/useReduceMotion';
import { roleTextSize, typeStyle } from '../tokens';
import { ease } from './round-motion';

/** How large each number lands from, and in how long. */
const LAND = { from: 1.4, duration: 300 };

/** The whole seconds left, counted up, so the countdown never shows 0. */
const secondsLeft = (remainingMs: number) => Math.max(1, Math.ceil(remainingMs / 1000));

/**
 * The countdown before a Game in a mode with one, such as «На час»: its
 * whole seconds left, 3, 2, 1, one big number in the middle of the Round's
 * room, each landing from larger as it comes; with Reduce Motion each stands
 * still. VoiceOver reads the first number with the Edition's words, such as
 * «Старт через 3», then each number once by itself. The screen ticks the time
 * left and stops it while the Game is held.
 */
export function GameCountdown({
  remainingMs,
  spoken,
  testID,
}: {
  /** The countdown left, in milliseconds. */
  remainingMs: number;
  /** The first number as VoiceOver reads it, such as «Старт через 3». */
  spoken: (seconds: number) => string;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const seconds = secondsLeft(remainingMs);
  const announced = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (seconds === announced.current) return;
    const first = announced.current === undefined;
    announced.current = seconds;
    AccessibilityInfo.announceForAccessibility(first ? spoken(seconds) : String(seconds));
  }, [seconds, spoken]);

  const reduceMotion = useReduceMotionKnown();
  /** 0 as the number comes, 1 landed. */
  const landed = useSharedValue(1);
  useEffect(() => {
    if (reduceMotion !== false) return;
    landed.value = 0;
    landed.value = withTiming(1, {
      duration: LAND.duration,
      easing: ease,
      reduceMotion: ReduceMotion.Never,
    });
  }, [landed, reduceMotion, seconds]);
  const landing = useAnimatedStyle(() => ({
    opacity: landed.value,
    transform: [{ scale: LAND.from - (LAND.from - 1) * landed.value }],
  }));
  return (
    <View testID={testID} style={styles.room}>
      <Animated.View style={landing}>
        <DigitText
          {...roleTextSize('countdownNumber')}
          accessibilityLabel={String(seconds)}
          {...voice}
          style={[typeStyle('countdownNumber', tokens), { color: colors.accent }]}
        >
          {String(seconds)}
        </DigitText>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  room: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
