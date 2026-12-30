'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  type EasingFunction,
  type EasingFunctionFactory,
} from 'react-native-reanimated';
import Svg, { Path, Polygon } from 'react-native-svg';

import { useTokens } from '../providers/TokensProvider';
import { useReduceMotionKnown } from '../providers/useReduceMotion';
import { bezier } from '../primitives/timing';
import {
  gameRulesLayout,
  gameRulesMotion,
  motion,
  rightOptionFill,
  roleTextSize,
  typeStyle,
  type LoopFrame,
} from '../tokens';

/** What a rule's picture shows: a new kind of rule is a new kind here. */
export type GameRulePictureContent =
  /** The whole time of a Game over its emptying bar, with the Lives struck out: «60 секунд, без життів.». */
  | { readonly kind: 'timeWithoutLives'; readonly seconds: number }
  /** A Definition over its options, the right one picked: «Прочитай визначення, обери слово.». */
  | { readonly kind: 'pickedWord' }
  /** The play time a mistake takes, as the timer shows it, such as «−3 с». */
  | { readonly kind: 'timeLost'; readonly label: string };

/**
 * The picture of a Game Mode's rule on its plate (board 10A). It moves over
 * and over: the time runs out, the right option pulses, the lost time shakes.
 * Under Reduce Motion it stands still. It repeats the line beside it, so
 * VoiceOver skips it, and it keeps its size at every text size.
 */
export function GameRulePicture({
  picture,
  short,
  testID,
}: {
  picture: GameRulePictureContent;
  /** Whether the window is short (iPhone SE), which takes the board's smaller plate. */
  short: boolean;
  testID: string;
}) {
  const { colors, colorScheme } = useTokens();
  return (
    <View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.plate,
        gameRulesLayout[short ? 'short' : 'regular'].plate,
        { backgroundColor: rightOptionFill(colors, colorScheme) },
      ]}
    >
      <Drawing picture={picture} short={short} />
    </View>
  );
}

function Drawing({ picture, short }: { picture: GameRulePictureContent; short: boolean }) {
  switch (picture.kind) {
    case 'timeWithoutLives':
      return <TimeWithoutLives seconds={picture.seconds} short={short} />;
    case 'pickedWord':
      return <PickedWord short={short} />;
    case 'timeLost':
      return <TimeLost label={picture.label} short={short} />;
  }
}

/** The seconds of a Game, the struck-out hexagon of the Lives and the time's bar, which empties. */
function TimeWithoutLives({ seconds, short }: { seconds: number; short: boolean }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const size = gameRulesLayout[short ? 'short' : 'regular'];
  const { lives, bar } = gameRulesLayout.time;
  const role = short ? 'rulesSecondsShort' : 'rulesSeconds';
  const left = useLoop(gameRulesMotion.time, bar.still, Easing.linear);
  const leftStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: left.value }] }));
  return (
    <>
      <Text
        {...roleTextSize(role)}
        style={[
          typeStyle(role, tokens),
          styles.seconds,
          { top: size.secondsTop, color: colors.ink },
        ]}
      >
        {seconds}
      </Text>
      <Svg
        width={lives.width}
        height={lives.height}
        viewBox="0 0 24 24"
        style={[styles.lives, { top: size.livesTop }]}
      >
        <Polygon
          points="12,2 21,7 21,17 12,22 3,17 3,7"
          fill="none"
          stroke={colors.muted}
          strokeWidth={lives.stroke}
        />
        <Path d="M3 21L21 3" stroke={colors.ink} strokeWidth={lives.strike} />
      </Svg>
      <View style={[styles.bar, { bottom: size.barBottom, backgroundColor: colors.line }]}>
        <Animated.View
          testID="game-rule-time-left"
          style={[styles.left, { backgroundColor: colors.accent }, leftStyle]}
        />
      </View>
    </>
  );
}

/** A Definition as two lines over two options, the right one in the accent with its ✓, which pulses. */
function PickedWord({ short }: { short: boolean }) {
  const { colors } = useTokens();
  const size = gameRulesLayout[short ? 'short' : 'regular'];
  const { line, tick } = gameRulesLayout.picked;
  const scale = useLoop(gameRulesMotion.picked, 1);
  const rightStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <View style={styles.picked}>
      <View style={styles.pickedPart}>
        {line.shorter.map((marginRight) => (
          <View
            key={marginRight}
            style={[styles.line, { marginRight, backgroundColor: colors.muted }]}
          />
        ))}
      </View>
      <View style={styles.pickedPart}>
        <View
          style={[
            styles.option,
            {
              height: size.optionHeight + 2 * RING,
              backgroundColor: colors.tile,
              borderColor: colors.line,
            },
          ]}
        />
        <Animated.View
          testID="game-rule-picked"
          style={[
            styles.right,
            { height: size.rightHeight, backgroundColor: colors.accent },
            rightStyle,
          ]}
        >
          <Svg width={tick.side} height={tick.side} viewBox="0 0 24 24">
            <Path
              d="M5 12.5l4.5 4.5L19 7"
              fill="none"
              stroke={colors.onAccent}
              strokeWidth={tick.stroke}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </Animated.View>
      </View>
    </View>
  );
}

/** The time a mistake takes on its tilted ink label, which shakes. */
function TimeLost({ label, short }: { label: string; short: boolean }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const role = short ? 'rulesLostShort' : 'rulesLost';
  const shift = useLoop(gameRulesMotion.lost, 0);
  const shaken = useAnimatedStyle(() => ({
    transform: [{ rotate: gameRulesLayout.lost.tilt }, { translateX: shift.value }],
  }));
  return (
    <View style={styles.lostPlace}>
      <Animated.View
        testID="game-rule-time-lost"
        style={[
          styles.lost,
          {
            paddingVertical: gameRulesLayout[short ? 'short' : 'regular'].lostPadding,
            backgroundColor: colors.ink,
          },
          shaken,
        ]}
      >
        <Text
          {...roleTextSize(role)}
          numberOfLines={1}
          style={[typeStyle(role, tokens), { color: colors.background }]}
        >
          {label}
        </Text>
      </Animated.View>
    </View>
  );
}

const ease = bezier(motion.pop.easing);

/**
 * A value that plays its frames over and over, eased within each as a CSS
 * animation runs its keyframes; `still` under Reduce Motion and until the
 * system has said whether it is on.
 */
function useLoop(
  { duration, frames }: { readonly duration: number; readonly frames: readonly LoopFrame[] },
  still: number,
  easing: EasingFunction | EasingFunctionFactory = ease,
) {
  const animated = useReduceMotionKnown() === false;
  const value = useSharedValue(still);
  useEffect(() => {
    const [first, ...rest] = frames;
    if (!animated || first === undefined) {
      value.value = still;
      return;
    }
    value.value = first.value;
    value.value = withRepeat(
      withSequence(
        ...rest.map((frame, index) =>
          withTiming(frame.value, {
            duration: (frame.at - (frames[index]?.at ?? 0)) * duration,
            easing,
            reduceMotion: ReduceMotion.Never,
          }),
        ),
      ),
      -1,
      false,
      undefined,
      // Else a phone whose Reduce Motion was on at launch plays one round and stops.
      ReduceMotion.Never,
    );
    return () => {
      cancelAnimation(value);
    };
  }, [animated, duration, easing, frames, still, value]);
  return value;
}

const { time, picked, lost } = gameRulesLayout;
/** The option's ring, which the board draws around its box, not inside it. */
const RING = picked.option.border;

const styles = StyleSheet.create({
  plate: { borderRadius: gameRulesLayout.radius, overflow: 'hidden' },
  seconds: { position: 'absolute', left: time.left },
  lives: { position: 'absolute', right: time.lives.right },
  bar: {
    position: 'absolute',
    left: time.bar.side,
    right: time.bar.side,
    height: time.bar.height,
    transform: [{ skewX: time.bar.skew }],
  },
  left: { height: '100%', transformOrigin: 'left' },
  picked: { flex: 1, padding: picked.padding, justifyContent: 'space-between' },
  pickedPart: { gap: picked.gap },
  line: {
    height: picked.line.height,
    borderRadius: picked.line.radius,
    opacity: picked.line.opacity,
  },
  option: {
    borderRadius: picked.option.radius + RING,
    borderWidth: RING,
    margin: -RING,
  },
  right: {
    borderRadius: picked.right.radius,
    paddingRight: picked.right.paddingRight,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  lostPlace: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  lost: { paddingHorizontal: lost.paddingHorizontal },
});
