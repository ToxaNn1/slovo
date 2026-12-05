'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useEffect, useState } from 'react';
import type { ViewProps } from 'react-native';
import {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { motion, onboardingLayout } from '../tokens';

const { intro: introLayout } = onboardingLayout;

/** The red gives way to its band, after `delay` ms; `done` runs once it is there. */
function giveWay(open: SharedValue<number>, done: (value: boolean) => void, delay = 0) {
  const [x1, y1, x2, y2] = motion.screen.easing;
  open.value = withDelay(
    delay,
    withTiming(
      1,
      {
        duration: introLayout.giveWay,
        easing: Easing.bezier(x1, y1, x2, y2),
        reduceMotion: ReduceMotion.Never,
      },
      (finished) => {
        'worklet';
        if (finished === true) scheduleOnRN(done, true);
      },
    ),
  );
}

/**
 * An `intro` step's red top over the whole screen, which travels up by
 * `travel` to its band: after the shout word has flown in and held, or at
 * `giveWayNow` (a tap), and at once with Reduce Motion (`known`). Until it has
 * given way (`opened`), the content and the buttons stay out of reach of
 * VoiceOver (`underCover`). A step that is not an intro is opened from the start.
 */
export function useOnboardingStepIntro({
  intro,
  known,
  travel,
}: {
  intro: boolean;
  known: boolean | undefined;
  travel: number;
}) {
  // 0 while the red covers the screen, 1 once it has given way to its band.
  const open = useSharedValue(intro ? 0 : 1);
  const [givenWay, setGivenWay] = useState(false);
  const opened = !intro || givenWay || known === true;
  // Under the red, the content and the buttons stay out of reach of VoiceOver.
  const underCover: Pick<ViewProps, 'accessibilityElementsHidden' | 'importantForAccessibility'> = {
    accessibilityElementsHidden: !opened,
    importantForAccessibility: opened ? 'auto' : 'no-hide-descendants',
  };
  useEffect(() => {
    if (!intro || known === undefined) return;
    if (known) open.value = 1;
    else giveWay(open, setGivenWay, motion.fly.duration + introLayout.hold);
  }, [intro, known, open]);
  const coverStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -open.value * travel }],
  }));
  const follow = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - open.value) * travel }],
  }));
  // The heading and the card come out from under the red's edge as it rises.
  const reveal = useAnimatedStyle(() => ({ opacity: open.value }));
  // The buttons last, in the give-way's second half.
  const buttons = useAnimatedStyle(() => ({
    opacity: Math.max(0, 2 * open.value - 1),
    transform: [{ translateY: (1 - open.value) * motion.cascade.rise }],
  }));
  const giveWayNow = () => {
    giveWay(open, setGivenWay);
  };
  return { opened, underCover, coverStyle, follow, reveal, buttons, giveWayNow };
}
