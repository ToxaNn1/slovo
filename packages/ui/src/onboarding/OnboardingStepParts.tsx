'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type HostInstance,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type AnimatedStyle,
} from 'react-native-reanimated';

import { fill, useEdition } from '../providers/EditionProvider';
import { useMascotShown } from '../decor/MascotShown';
import { WholeWordsText } from '../primitives/WholeWordsText';
import {
  minTouchTarget,
  onboardingLayout,
  roleTextSize,
  space,
  typeRoles,
  typeStyle,
} from '../tokens';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import type { OnboardingStepArtPlace } from './OnboardingStepLayout';

const { shout: shoutAt, dot, side } = onboardingLayout;

type AnimatedViewStyle = StyleProp<AnimatedStyle<StyleProp<ViewStyle>>>;

/** The design's black on red is the light Theme's ink in both Themes. */
function useInkOnRed() {
  return useSchemeColors('light').ink;
}

/**
 * The step's dots over its content, which say its number to VoiceOver; an
 * intro's content comes out with `reveal`.
 */
export function OnboardingStepBody({
  step,
  total,
  dots,
  reveal,
  children,
}: {
  step: number;
  total: number;
  dots: RefObject<HostInstance | null>;
  /** The intro's heading and card, shown as its red gives way; absent on other steps. */
  reveal: AnimatedViewStyle | undefined;
  children: ReactNode;
}) {
  const { colors } = useTokens();
  const { voice, strings } = useEdition();
  return (
    <>
      <View
        ref={dots}
        testID="onboarding-progress"
        accessible
        accessibilityLabel={fill(strings.onboarding.stepLabel, {
          step: String(step),
          total: String(total),
        })}
        {...voice}
        style={styles.dots}
      >
        {Array.from({ length: total }, (_, index) =>
          index + 1 === step ? (
            <CurrentDot key={`current-${String(step)}`} />
          ) : (
            <View
              key={index}
              style={[
                styles.dot,
                {
                  width: dot.width,
                  backgroundColor: index < step ? colors.accent : colors.silhouette,
                },
              ]}
            />
          ),
        )}
      </View>
      {reveal === undefined ? (
        children
      ) : (
        <Animated.View style={[styles.revealed, reveal]}>{children}</Animated.View>
      )}
    </>
  );
}

/** The current step's dot, which fills from left to right as its step opens; at once under Reduce Motion. */
function CurrentDot() {
  const { colors } = useTokens();
  const reduceMotion = useReduceMotion();
  // 1 once the dot is full.
  const filled = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (reduceMotion) return;
    filled.value = withTiming(1, {
      duration: dot.fill,
      easing: Easing.out(Easing.cubic),
      reduceMotion: ReduceMotion.Never,
    });
  }, [filled, reduceMotion]);
  const fillStyle = useAnimatedStyle(() => ({ width: `${String(filled.value * 100)}%` }));
  return (
    <View style={[styles.dot, { width: dot.currentWidth, backgroundColor: colors.silhouette }]}>
      <Animated.View style={[styles.dotFill, { backgroundColor: colors.accent }, fillStyle]} />
    </View>
  );
}

/**
 * Whether the shout word on art at `at` ends before the Mascot: a short red
 * top lowers the word under «Пропустити» down to the Mascot's horn (app pass
 * 07.12, B-04).
 */
export function useShoutBesideMascot(at: OnboardingStepArtPlace, mascot: ReactNode): boolean {
  const mascotShown = useMascotShown();
  const reachesMascot =
    mascotShown &&
    mascot !== undefined &&
    at.shoutTop + typeRoles.stepShout.lineHeight > onboardingLayout.mascot.top;
  // Once beside the Mascot, the word stays there: narrowed, it shrinks, its marks take less room
  // over it and it rises clear of the horn, which would widen it again, and on a tall Android
  // phone it went back and forth for good, a frame at a time broken («СЛО / ВО», #2869).
  const [beside, setBeside] = useState(false);
  if (reachesMascot && !beside) setBeside(true);
  return mascotShown && mascot !== undefined && (reachesMascot || beside);
}

/**
 * The red top's art laid out at `at`: the shout word flying in with `flyIn`
 * and the on-red Mascot, sliding in with its step by `mascotSlide`. With
 * `place`, the art's scale and the Mascot's shift follow the red top on its
 * way to its height; the shout word follows it inside `flyIn`. Only transforms
 * move: the art keeps the width it is laid out at.
 */
export function OnboardingStepArt({
  at,
  besideMascot,
  shout,
  mascot,
  flyIn,
  mascotSlide,
  place,
  onShoutHeight,
}: {
  at: OnboardingStepArtPlace;
  /** Whether the shout word ends before the Mascot (`useShoutBesideMascot`). */
  besideMascot: boolean;
  shout: string;
  mascot: ReactNode;
  flyIn: AnimatedViewStyle;
  mascotSlide?: AnimatedViewStyle;
  place?: { art: AnimatedViewStyle; mascot: AnimatedViewStyle } | undefined;
  onShoutHeight: (height: number) => void;
}) {
  const { fontFamilies } = useTokens();
  const inkOnRed = useInkOnRed();
  const mascotShown = useMascotShown();
  return (
    <Animated.View
      testID="onboarding-art"
      style={[
        styles.art,
        { width: at.artWidth, top: at.top ?? 0, transform: [{ scale: at.scale }] },
        place?.art,
      ]}
    >
      <Animated.View
        testID="onboarding-shout"
        onLayout={({ nativeEvent }) => {
          if (nativeEvent.layout.height > 0) onShoutHeight(nativeEvent.layout.height);
        }}
        style={[styles.shout, { top: at.shoutTop }, besideMascot && styles.shoutBeside, flyIn]}
      >
        {/* Scaled down until the whole word fits across the top, never cut. */}
        <WholeWordsText
          {...roleTextSize('stepShout')}
          text={shout}
          typeRole="stepShout"
          testID="onboarding-shout-word"
          accessible={false}
          style={[typeStyle('stepShout', { fontFamilies }), { color: inkOnRed }]}
        />
      </Animated.View>
      {mascotShown && mascot !== undefined && (
        <Animated.View style={[styles.mascot, place?.mascot]}>
          <Animated.View style={mascotSlide}>{mascot}</Animated.View>
        </Animated.View>
      )}
    </Animated.View>
  );
}

/** «Пропустити» at the right end of the top, and «До слів» at its left when there is `onExit`. */
export function OnboardingStepSkipRow({
  top,
  onSkip,
  onExit,
}: {
  top: number;
  onSkip: () => void;
  onExit: (() => void) | undefined;
}) {
  const { fontFamilies } = useTokens();
  const inkOnRed = useInkOnRed();
  const { voice, strings } = useEdition();
  const { onboarding } = strings;
  return (
    <View style={[styles.topRow, { paddingTop: top }]}>
      {onExit !== undefined && (
        <Pressable
          testID="onboarding-exit"
          accessibilityRole="button"
          accessibilityLabel={onboarding.exit}
          {...voice}
          onPress={onExit}
          hitSlop={space[2]}
          style={styles.skip}
        >
          {/* Lighter than «Пропустити»: it leaves every step after it. */}
          <Text
            {...roleTextSize('onboardingMeta')}
            style={[typeStyle('onboardingMeta', { fontFamilies }), { color: inkOnRed }]}
          >
            {onboarding.exit}
          </Text>
        </Pressable>
      )}
      <Pressable
        testID="onboarding-skip"
        accessibilityRole="button"
        accessibilityLabel={onboarding.skip}
        {...voice}
        onPress={onSkip}
        hitSlop={space[2]}
        style={[styles.skip, styles.skipEnd]}
      >
        <Text
          {...roleTextSize('quietAction')}
          style={[typeStyle('quietAction', { fontFamilies }), { color: inkOnRed }]}
        >
          {onboarding.skip}
        </Text>
      </Pressable>
    </View>
  );
}

/**
 * The step's buttons, opaque so content scrolled under them never shows
 * through; `buttons` brings an intro's in last.
 */
export function OnboardingStepFooter({
  bottom,
  short,
  underCover,
  buttons,
  onHeight,
  children,
}: {
  bottom: number;
  /** A short window's closer buttons and smaller room under them, where no home indicator is. */
  short: boolean;
  underCover: Pick<ViewProps, 'accessibilityElementsHidden' | 'importantForAccessibility'>;
  buttons: AnimatedViewStyle | false;
  onHeight: (height: number) => void;
  children: ReactNode;
}) {
  const { colors } = useTokens();
  return (
    <Animated.View
      testID="onboarding-footer"
      {...underCover}
      onLayout={({ nativeEvent }) => {
        onHeight(nativeEvent.layout.height);
      }}
      style={[
        styles.footer,
        // The board's room under the buttons, which holds the home indicator.
        {
          backgroundColor: colors.background,
          paddingBottom: Math.max(
            bottom,
            short ? onboardingLayout.short.bottom : onboardingLayout.bottom,
          ),
        },
        short && { paddingTop: onboardingLayout.short.top, gap: onboardingLayout.short.gap },
        buttons,
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // The intro's heading and card, as the framed content lays them out.
  revealed: { flex: 1, gap: onboardingLayout.gap },
  // The art is laid out at the board's size and scaled from its top left corner.
  art: {
    position: 'absolute',
    left: 0,
    top: 0,
    height: onboardingLayout.heroHeight,
    transformOrigin: 'top left',
  },
  shout: { position: 'absolute', left: shoutAt.left, right: side },
  // The word ends before the Mascot's figure, a step clear of it.
  shoutBeside: {
    right:
      onboardingLayout.mascot.right + onboardingLayout.mascot.width + onboardingLayout.mascot.clear,
  },
  mascot: {
    position: 'absolute',
    right: onboardingLayout.mascot.right,
    top: onboardingLayout.mascot.top,
  },
  // «До слів», when shown, at the left end; «Пропустити» always at the right.
  topRow: { paddingHorizontal: side, flexDirection: 'row' },
  skipEnd: { marginLeft: 'auto' },
  skip: { minHeight: minTouchTarget, minWidth: minTouchTarget, justifyContent: 'center' },
  footer: {
    paddingHorizontal: side,
    paddingTop: space[3],
    gap: space[3],
  },
  dots: { flexDirection: 'row', alignItems: 'center', gap: dot.gap },
  dot: { height: dot.height, transform: [{ skewX: dot.skew }] },
  dotFill: { position: 'absolute', top: 0, bottom: 0, left: 0 },
});
