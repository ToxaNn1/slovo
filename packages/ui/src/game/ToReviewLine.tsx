'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useEffect } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { minTouchTarget, motion, pressedFade, roleTextSize, typeStyle } from '../tokens';

const fadeEasing = Easing.bezier(...motion.pop.easing);

/**
 * The line «Огляд раундів» across the foot of the end poster's first screen,
 * a tap on it scrolling down to the Game Review. It fades out while the
 * Review's own heading is on screen, so the same words never stand twice one
 * over the other, and fades back once the heading leaves it (owner, 08.12);
 * under Reduce Motion it goes and comes back at once. Hidden, it takes no tap
 * and VoiceOver passes it by, but keeps its room, so nothing under it moves.
 */
export function ToReviewLine({
  shown,
  onPress,
  onHeight,
}: {
  /** Whether the line shows: not while the Review's heading is on screen. */
  shown: boolean;
  onPress: () => void;
  /** Its height as laid out. */
  onHeight: (height: number) => void;
}) {
  const tokens = useTokens();
  const { strings, voice } = useEdition();
  const label = strings.game.finals.review;
  const reduceMotion = useReduceMotion();
  const opacity = useSharedValue(shown ? 1 : 0);

  useEffect(() => {
    const to = shown ? 1 : 0;
    opacity.value = reduceMotion
      ? to
      : withTiming(to, {
          duration: motion.pop.duration,
          easing: fadeEasing,
          reduceMotion: ReduceMotion.Never,
        });
  }, [opacity, shown, reduceMotion]);

  const faded = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View
      testID="game-end-to-review-line"
      style={[styles.line, faded]}
      pointerEvents={shown ? 'auto' : 'none'}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
      onLayout={({ nativeEvent }) => {
        onHeight(nativeEvent.layout.height);
      }}
    >
      <Pressable
        testID="game-end-to-review"
        accessibilityRole="button"
        accessibilityLabel={label}
        {...voice}
        onPress={onPress}
        style={({ pressed }) => [styles.press, { opacity: pressed ? pressedFade : 1 }]}
      >
        <Text
          {...roleTextSize('eyebrow')}
          numberOfLines={1}
          style={[typeStyle('eyebrow', tokens), { color: tokens.colors.ink }]}
        >
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Across the foot of the first screen.
  line: { marginTop: 'auto' },
  // A whole tap target.
  press: { minHeight: minTouchTarget, alignItems: 'center', justifyContent: 'center' },
});
