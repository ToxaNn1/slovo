'use no memo';
// Reanimated code: the React Compiler skips this module.

import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInUp, FadeOutLeft } from 'react-native-reanimated';

import { useReduceMotion } from '../providers/useReduceMotion';
import { rarityTestLayout } from '../tokens';

const { swap, barStagger, barLight } = rarityTestLayout.motion;

/**
 * The Word the Rarity Test asks about: keyed by its place in the test, the
 * answered one slides out to the side as the next rises in; under Reduce
 * Motion the next one shows at once. The last one (`exits` false) goes with
 * its question when the result takes its place: sliding out, it peeped from
 * beside the result's card (owner's video, 26.12).
 */
export function AskedWord({
  enters,
  exits,
  children,
}: {
  enters: boolean;
  exits: boolean;
  children: ReactNode;
}) {
  const reduceMotion = useReduceMotion();
  return (
    <Animated.View
      // The first Word comes in with its step: only the Words after it rise in.
      {...(!reduceMotion && enters && { entering: FadeInUp.duration(swap) })}
      {...(!reduceMotion && exits && { exiting: FadeOutLeft.duration(swap) })}
    >
      {children}
    </Animated.View>
  );
}

/**
 * A row of skewed segments, coloured one by one; VoiceOver skips it, as the
 * text beside it says the same. With `lightUp` the segments coloured `lit`
 * light one after another over their `rest` colour, or all at once under
 * Reduce Motion.
 */
export function Segments({
  count,
  colorOf,
  style,
  lightUp,
}: {
  count: number;
  colorOf: (index: number) => string;
  style: { height: number; gap: number };
  lightUp?: { lit: (index: number) => boolean; rest: string } | undefined;
}) {
  const reduceMotion = useReduceMotion();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.segments, { gap: style.gap }]}
    >
      {Array.from({ length: count }, (_, index) =>
        lightUp?.lit(index) === true && !reduceMotion ? (
          <View
            key={index}
            style={[styles.segment, { height: style.height, backgroundColor: lightUp.rest }]}
          >
            <Animated.View
              entering={FadeIn.duration(barLight).delay(index * barStagger)}
              style={[StyleSheet.absoluteFill, { backgroundColor: colorOf(index) }]}
            />
          </View>
        ) : (
          <View
            key={index}
            style={[styles.segment, { height: style.height, backgroundColor: colorOf(index) }]}
          />
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  segments: { flexDirection: 'row', alignSelf: 'stretch' },
  segment: { flex: 1, transform: [{ skewX: rarityTestLayout.skew }] },
});
