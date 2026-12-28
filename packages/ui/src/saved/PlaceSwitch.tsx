'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { motion, placeSwitch } from '../tokens';

/** How far the knob travels from off to on. */
const TRAVEL = placeSwitch.width - placeSwitch.knob - 2 * placeSwitch.inset;

const SLIDE = { duration: motion.switch.duration, easing: Easing.bezier(...motion.switch.easing) };
const FADE = {
  duration: motion.reduceMotion.duration,
  easing: Easing.bezier(...motion.reduceMotion.easing),
};

/** The knob's marks on a 24 × 24 box: a tick while on, a cross while off. */
const TICK = 'M5 12.5l4.5 4.5L19 7';
const CROSS = 'M6 6l12 12M18 6L6 18';

/**
 * The drawing of a row's switch on «Де показувати» (boards QdA): a slanted
 * track, filled in an accent ring while on and an empty muted ring while off,
 * its knob sliding over. Under Reduce Motion the knob fades in at its new
 * place. The row around it takes the tap and is what VoiceOver reads.
 */
export function PlaceSwitch({ value, testID }: { value: boolean; testID?: string | undefined }) {
  const { colors } = useTokens();
  const reduceMotion = useReduceMotion();
  const position = useSharedValue(value ? 1 : 0);
  const shown = useSharedValue(1);
  const drawn = useRef(value);

  useEffect(() => {
    if (drawn.current === value) return;
    drawn.current = value;
    if (reduceMotion) {
      position.value = value ? 1 : 0;
      shown.value = 0;
      shown.value = withTiming(1, FADE);
    } else {
      position.value = withTiming(value ? 1 : 0, SLIDE);
    }
  }, [value, reduceMotion, position, shown]);

  const knob = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateX: position.value * TRAVEL }],
  }));

  const ring = `0 0 0 ${String(placeSwitch.ring)}px`;
  return (
    <View
      testID={testID}
      style={[
        styles.track,
        value
          ? { backgroundColor: colors.fill, boxShadow: `${ring} ${colors.fillEdge}` }
          : { boxShadow: `inset ${ring} ${colors.muted}` },
      ]}
    >
      <Animated.View
        style={[styles.knob, { backgroundColor: value ? colors.onFill : colors.muted }, knob]}
      >
        <Svg width={placeSwitch.mark} height={placeSwitch.mark} viewBox="0 0 24 24">
          <Path
            d={value ? TICK : CROSS}
            stroke={value ? colors.fill : colors.surface}
            strokeWidth={placeSwitch.markStroke}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: placeSwitch.width,
    height: placeSwitch.height,
    borderRadius: placeSwitch.radius,
    padding: placeSwitch.inset,
    transform: [{ skewX: `${String(placeSwitch.slant)}deg` }],
  },
  knob: {
    width: placeSwitch.knob,
    height: placeSwitch.knob,
    borderRadius: placeSwitch.knobRadius,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
