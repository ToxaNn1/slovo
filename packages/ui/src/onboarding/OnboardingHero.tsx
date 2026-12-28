'use no memo';
// Reanimated code: the React Compiler skips this module.

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedProps,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Defs, Path } from 'react-native-svg';

import { HalftoneDots } from '../primitives/HalftoneDots';
import { bezier } from '../primitives/timing';
import { useTokens } from '../providers/TokensProvider';
import { useReduceMotionKnown } from '../providers/useReduceMotion';
import { onboardingLayout, wedges } from '../tokens';

/** The red top's height of the step drawn last, which the next step starts from. */
interface HeroMemory {
  last: number | undefined;
}

const OnboardingHeroMemory = createContext<HeroMemory | undefined>(undefined);

/**
 * Holds the onboarding's steps, so each step's red top starts at the height of
 * the step before and goes to its own, as the board's red top does.
 */
export function OnboardingSteps({ children }: { children: ReactNode }) {
  const [memory] = useState<HeroMemory>(() => ({ last: undefined }));
  return <OnboardingHeroMemory.Provider value={memory}>{children}</OnboardingHeroMemory.Provider>;
}

/**
 * The red top's height as drawn: it stands at the step before's height until
 * the step is `ready` (measured, its content in), then goes to `target` in
 * 400 ms, and to each later `target` the same way; at once with Reduce Motion.
 * The very first step has no height before it: it shows its red top only once
 * ready (`shown`), at its own height, so it never jumps either.
 */
export function useOnboardingHeroHeight({ target, ready }: { target: number; ready: boolean }): {
  height: SharedValue<number>;
  shown: boolean;
} {
  const memory = useContext(OnboardingHeroMemory);
  const reduceMotion = useReduceMotionKnown();
  const [from] = useState(() => memory?.last);
  const height = useSharedValue(from ?? target);
  const [shown, setShown] = useState(from !== undefined);
  useEffect(() => {
    if (!ready) return;
    if (memory !== undefined) memory.last = target;
    if (!shown) {
      height.value = target;
      setShown(true);
      return;
    }
    // The system's answer first: a slide begun before it would move under Reduce Motion.
    if (reduceMotion === undefined) return;
    const { duration, easing } = onboardingLayout.heroResize;
    height.value = reduceMotion
      ? target
      : withTiming(target, { duration, easing: bezier(easing), reduceMotion: ReduceMotion.Never });
  }, [ready, target, shown, reduceMotion, height, memory]);
  return { height, shown };
}

const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * The red top's halftone ground at the height it is drawn at now, cut by the
 * board's wedge, so the cut follows the red top as it changes its height.
 */
export function OnboardingHeroGround({
  width,
  height,
}: {
  width: number;
  height: SharedValue<number>;
}) {
  const { colors } = useTokens();
  const cut = useAnimatedProps(() => ({
    d: `M${wedges.cut.map(([x, y]) => `${String(x * width)},${String(y * height.value)}`).join('L')}Z`,
  }));
  return (
    <Svg
      width={width}
      height={onboardingLayout.heroHeight}
      style={styles.ground}
      accessible={false}
    >
      <Defs>
        <HalftoneDots id="onboarding-top-dots" />
      </Defs>
      <AnimatedPath animatedProps={cut} fill={colors.accent} />
      <AnimatedPath animatedProps={cut} fill="url(#onboarding-top-dots)" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  // As tall as the tallest red top, laid from its top: the red top's own height cuts it.
  ground: { position: 'absolute', left: 0, top: 0 },
});
