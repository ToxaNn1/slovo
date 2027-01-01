'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useEffect, type ReactNode } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  type StyleProp,
  type TextProps,
  type TextStyle,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { fallingMarkHeight } from '../tokens';

/** Marks in a text that fall into place, such as the Stress mark of a Lemma. */
export interface FallingMarksOf {
  /** The mark that falls, wherever it is in the text. */
  readonly mark: string;
  /** Whether the fall plays; until then, and once it stops, the marks wait above the text, unseen. */
  readonly playing: boolean;
}

/** The fall lasts 300 ms. */
const FALL = {
  duration: 300,
  easing: Easing.out(Easing.cubic),
  // The caller leaves the fall out with Reduce Motion.
  reduceMotion: ReduceMotion.Never,
};

/**
 * The text with every `mark` in `markStyle` and, given a `letterStyle`, the
 * letter each mark sits on in that one, such as a Lemma's stressed vowel.
 */
export function withMarks(
  text: string,
  mark: string,
  markStyle: StyleProp<TextStyle>,
  letterStyle?: StyleProp<TextStyle>,
): ReactNode {
  const parts = text.split(mark);
  // Android shapes each span of a text apart, so a mark in a span of its own leaves its letter and
  // stands after it (#2861): there the marked letter and its mark share the letter's span.
  if (Platform.OS === 'android' && letterStyle !== undefined) {
    return parts.flatMap((part, index) =>
      index < parts.length - 1 && part.length > 0
        ? [
            part.slice(0, -1),
            <Text key={`letter-${String(index)}`} style={letterStyle}>
              {part.slice(-1) + mark}
            </Text>,
          ]
        : index < parts.length - 1
          ? [
              part,
              <Text key={`mark-${String(index)}`} style={markStyle}>
                {mark}
              </Text>,
            ]
          : [part],
    );
  }
  return parts.flatMap((part, index) => {
    // Every part but the last ends on the letter the next mark sits on.
    const marked = letterStyle !== undefined && index < parts.length - 1 && part.length > 0;
    const head = marked
      ? [
          part.slice(0, -1),
          <Text key={`letter-${String(index)}`} style={letterStyle}>
            {part.slice(-1)}
          </Text>,
        ]
      : [part];
    return index === 0
      ? head
      : [
          <Text key={index} style={markStyle}>
            {mark}
          </Text>,
          ...head,
        ];
  });
}

/**
 * The marks of a text alone, laid out as the text under them, falling from
 * above into place while they fade in. The text under them draws its own
 * marks clear, so each mark lands on its character. It is drawn for the eye
 * alone: VoiceOver reads the text under it.
 */
export function FallingMarks({
  text,
  falling: { mark, playing },
  fontSize,
  textProps,
  style,
  markStyle,
  testID,
}: {
  text: string;
  falling: FallingMarksOf;
  /** How the marks look: in the text's colour unless given. */
  markStyle?: StyleProp<TextStyle> | undefined;
  fontSize: number;
  /** How the text under the marks lays out, so the marks lay out alike. */
  textProps: Pick<
    TextProps,
    | 'numberOfLines'
    | 'adjustsFontSizeToFit'
    | 'minimumFontScale'
    | 'allowFontScaling'
    | 'maxFontSizeMultiplier'
  >;
  style: StyleProp<TextStyle>;
  testID: string | undefined;
}) {
  const progress = useSharedValue(0);
  useEffect(() => {
    // Each play falls from above; a mark that stops playing waits above again.
    progress.value = playing ? withTiming(1, FALL) : 0;
  }, [playing, progress]);
  const height = fontSize * fallingMarkHeight;
  const fall = useAnimatedStyle(
    () => ({
      opacity: progress.value,
      transform: [{ translateY: (progress.value - 1) * height }],
    }),
    [height],
  );
  const color = StyleSheet.flatten(style)?.color;

  return (
    <Animated.View
      testID={testID}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.over, fall]}
    >
      <Text {...textProps} style={[style, styles.clear]}>
        {withMarks(text, mark, markStyle ?? { color })}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  over: { position: 'absolute', top: 0, left: 0, right: 0 },
  clear: { color: 'transparent' },
});

/** The style of the marks the text under the falling ones leaves clear. */
export const clearMarks = styles.clear;
