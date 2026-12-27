'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useEffect, useRef, useState, type RefObject } from 'react';
import { AccessibilityInfo, type HostInstance, type StyleProp, type ViewStyle } from 'react-native';
import {
  Easing,
  type AnimatedStyle,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { motion, onboardingLayout } from '../tokens';
import { useReduceMotionKnown } from '../providers/useReduceMotion';
import type { OnboardingArtFollow } from './OnboardingStepLayout';

/** How long a step takes to slide in. */
const SLIDE_MS = 300;
const { shout: shoutAt } = onboardingLayout;
const SHOUT_TURN = `${String(shoutAt.turn)}deg`;

/** A step's entrance: the system's Reduce Motion answer, its dots and its animated styles. */
export interface OnboardingStepEntrance {
  known: boolean | undefined;
  dots: RefObject<HostInstance | null>;
  slide: StyleProp<AnimatedStyle<StyleProp<ViewStyle>>>;
  flyIn: StyleProp<AnimatedStyle<StyleProp<ViewStyle>>>;
}

/**
 * How a step comes in: it slides in from the side and its shout word flies in
 * from the left; with Reduce Motion both only fade in where they are. Once a
 * step after the first has slid in, VoiceOver starts at its dots (`dots`).
 * `known` is the system's Reduce Motion answer, undefined until it comes.
 * With `follow`, the shout word also follows its red top on the way to a height.
 */
export function useOnboardingStepEntrance({
  step,
  intro,
  follow,
}: {
  step: number;
  intro: boolean;
  follow?: SharedValue<OnboardingArtFollow> | undefined;
}): OnboardingStepEntrance {
  // With Reduce Motion the step only fades in, so the timing runs whatever the system says.
  const known = useReduceMotionKnown();
  const reduceMotion = known === true;
  // The intro stands opaque in its place from its first frame: its red top is the entrance, and
  // a slide from clear would show the Feed and the tabs behind the onboarding first.
  const progress = useSharedValue(intro ? 1 : 0);
  const fly = useSharedValue(0);
  // A step after the welcome replaces the one VoiceOver was on: start at its number, once the
  // step has slid in, as VoiceOver cannot land on a view that is still clear.
  const [slidIn, setSlidIn] = useState(intro);
  useEffect(() => {
    if (intro) return;
    progress.value = withTiming(
      1,
      { duration: SLIDE_MS, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.Never },
      (finished) => {
        'worklet';
        if (finished === true) scheduleOnRN(setSlidIn, true);
      },
    );
  }, [intro, progress]);
  const dots = useRef<HostInstance>(null);
  useEffect(() => {
    if (!slidIn || step === 1) return;
    if (dots.current !== null) AccessibilityInfo.sendAccessibilityEvent(dots.current, 'focus');
  }, [slidIn, step]);
  // The shout word waits for the system's answer, so it never begins its full flight under Reduce Motion.
  useEffect(() => {
    if (known === undefined) return;
    const { duration, easing } = known ? motion.reduceMotion : motion.fly;
    const [x1, y1, x2, y2] = easing;
    fly.value = withTiming(1, {
      duration,
      easing: Easing.bezier(x1, y1, x2, y2),
      reduceMotion: ReduceMotion.Never,
    });
  }, [fly, known]);
  const { slideOpacity } = onboardingLayout;
  const slide = useAnimatedStyle(() => ({
    opacity: slideOpacity + (1 - slideOpacity) * progress.value,
    transform: [
      { translateX: reduceMotion ? 0 : (1 - progress.value) * onboardingLayout.slideDistance },
    ],
  }));
  const flyIn = useAnimatedStyle(() => {
    const place = follow?.value;
    const flown = known === false ? (1 - fly.value) * shoutAt.flyFrom : 0;
    return {
      opacity: Math.min(1, fly.value),
      transform: [
        { translateX: flown + (place?.shoutX ?? 0) },
        { translateY: place?.shoutY ?? 0 },
        { rotate: SHOUT_TURN },
        { scale: place?.shoutScale ?? 1 },
      ],
    };
  });
  return { known, dots, slide, flyIn };
}
