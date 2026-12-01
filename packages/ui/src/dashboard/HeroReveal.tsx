'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useEffect, type ReactNode } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { flyInStyle } from '../primitives/FlyingText';
import { useCascade } from '../primitives/useCascade';
import { useReduceMotion } from '../providers/useReduceMotion';
import { dashboard, entryReveal, fontScaleCap, motion } from '../tokens';
import { useFitToRoom } from './useFitToRoom';

const { reveal } = dashboard.hero;
const flyEasing = Easing.bezier(...entryReveal.headlineEasing);
const fadeEasing = Easing.bezier(...motion.reduceMotion.easing);

/**
 * The open hero's Lemma flying in letter by letter as the hero opens:
 * each letter from below, small and turned, `stagger` ms after
 * the one before, and the row drawn small enough to fit its line, as the
 * Lemma under it is. The row's width is measured on the whole Lemma at full
 * size in a room of its own: the last letter's end in the row, which is no
 * wider than its line, left a long Lemma at full size, under the card
 * (sim 01.12, «ПРИГЛАДЖУВАТИСЯ»). Under Reduce Motion the letters only fade
 * in. It is drawn for the eye alone: VoiceOver reads the Lemma under it.
 */
export function FlyingLemma({ text, style }: { text: string; style: StyleProp<TextStyle> }) {
  const { scale = 1, onRoomLayout, measured } = useFitToRoom();
  const letters = Array.from(text);
  return (
    <View
      testID="dashboard-hero-flying"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.over}
      onLayout={onRoomLayout}
    >
      <View testID="dashboard-hero-flying-row" style={[styles.row, { transform: [{ scale }] }]}>
        {letters.map((letter, index) => (
          <FlyingLetter
            // The letters of one Lemma never move.
            key={index}
            letter={letter}
            index={index}
            style={style}
          />
        ))}
      </View>
      <View style={styles.measure}>
        <Text
          testID="dashboard-hero-flying-measure"
          maxFontSizeMultiplier={fontScaleCap.fixed}
          onTextLayout={(event) => {
            measured(Math.max(...event.nativeEvent.lines.map((line) => line.width)));
          }}
          style={style}
        >
          {text}
        </Text>
      </View>
    </View>
  );
}

function FlyingLetter({
  letter,
  index,
  style,
}: {
  letter: string;
  index: number;
  style: StyleProp<TextStyle>;
}) {
  const reduceMotion = useReduceMotion();
  // 0 away and unseen, 1 in place.
  const landed = useSharedValue(0);
  useEffect(() => {
    landed.value = reduceMotion
      ? withTiming(1, {
          duration: motion.reduceMotion.duration,
          easing: fadeEasing,
          reduceMotion: ReduceMotion.Never,
        })
      : withDelay(
          reveal.letters.delay + index * reveal.letters.stagger,
          withTiming(1, {
            duration: reveal.letters.duration,
            easing: flyEasing,
            reduceMotion: ReduceMotion.Never,
          }),
          ReduceMotion.Never,
        );
  }, [landed, index, reduceMotion]);
  const from = { ...entryReveal.from, x: entryReveal.from.x - index * reveal.letters.shift };
  const fly = useAnimatedStyle(() =>
    reduceMotion ? { opacity: landed.value } : flyInStyle(landed.value, from),
  );
  return (
    <Animated.View style={[styles.letter, fly]}>
      <Text
        testID="dashboard-hero-flying-letter"
        // The Lemma it flies in over keeps the board's size at every text size.
        maxFontSizeMultiplier={fontScaleCap.fixed}
        style={style}
      >
        {letter}
      </Text>
    </Animated.View>
  );
}

/** A part of the opening hero that rises in at its moment: the card, then the button. */
export function RisesIn({
  at,
  style,
  children,
}: {
  at: 'card' | 'button';
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const rise = useCascade(0, { variant: 'rise', stagger: 0, ...reveal[at] });
  return <Animated.View style={[style, rise]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  over: StyleSheet.absoluteFill,
  row: { flexDirection: 'row', alignSelf: 'flex-start', transformOrigin: 'left top' },
  // A letter keeps its width in a row wider than its line; the row is drawn smaller to fit.
  letter: { flexShrink: 0 },
  // Wide enough that the measured Lemma never wraps.
  measure: { position: 'absolute', top: 0, left: 0, width: 10000, opacity: 0 },
});
