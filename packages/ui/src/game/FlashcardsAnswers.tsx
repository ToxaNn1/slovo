'use no memo';
// Reanimated code: the React Compiler skips this module.

import type { KnowledgeMark } from '@slovo/core';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useEdition } from '../providers/EditionProvider';
import { useInterfaceSounds } from '../providers/InterfaceSoundsProvider';
import { useTapped } from '../providers/TapsProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { flashcard, motion, pressedFade, roleTextSize, typeStyle } from '../tokens';
import { useShortRound } from './round-short';

const { answers: layout } = flashcard;
const PRESS = { duration: motion.press.duration, reduceMotion: ReduceMotion.Never };

const arrows = {
  unknown: 'M20 12H5M11 6l-6 6 6 6',
  known: 'M4 12h15M13 6l6 6-6 6',
} as const;

/**
 * The two answers under a Flashcard (board 07 А), one row cut by a slant:
 * «← Не знаю» on the tile and «Знаю →» on the red. `lean` says where the card
 * goes, from -1 (Unknown) to 1 (Known): that button widens, Unknown turning to
 * the Theme's ink, and the other one fades. Under Reduce Motion the cut stays
 * and only the fades play. Without `onAnswer` the row is a picture, which
 * takes no tap and VoiceOver skips.
 */
export function FlashcardsAnswers({
  lean,
  unknownHint,
  onAnswer,
}: {
  lean: SharedValue<number>;
  /** What VoiceOver says «Не знаю» does where it is not the answer yet, on the card's front. */
  unknownHint?: string | undefined;
  onAnswer: ((mark: KnowledgeMark) => void) | undefined;
}) {
  /** The row's width as laid out, which the cut's travel is a share of. */
  const width = useSharedValue(0);
  const still = onAnswer === undefined;
  return (
    <View
      testID="flashcards-answers"
      onLayout={({ nativeEvent }) => {
        width.value = nativeEvent.layout.width;
      }}
      pointerEvents={still ? 'none' : 'auto'}
      accessibilityElementsHidden={still}
      importantForAccessibility={still ? 'no-hide-descendants' : 'auto'}
      style={styles.row}
    >
      {(['unknown', 'known'] as const).map((mark) => (
        <Half
          key={mark}
          mark={mark}
          lean={lean}
          width={width}
          hint={mark === 'unknown' ? unknownHint : undefined}
          onPress={() => onAnswer?.(mark)}
        />
      ))}
    </View>
  );
}

function Half({
  mark,
  lean,
  width,
  hint,
  onPress,
}: {
  mark: KnowledgeMark;
  lean: SharedValue<number>;
  width: SharedValue<number>;
  hint: string | undefined;
  onPress: () => void;
}) {
  const { colors } = useTokens();
  const keyInk = useSchemeColors('light').ink;
  const { strings, voice } = useEdition();
  const sounds = useInterfaceSounds();
  const reduceMotion = useReduceMotion();
  const pressed = useSharedValue(0);
  const short = useShortRound();
  const height = (short ? flashcard.short : flashcard.regular).answersHeight;
  const testID = `flashcards-answer-${mark}`;
  const tap = useTapped(testID, () => {
    sounds.play('tap');
    onPress();
  });
  const label = strings.game.flashcards.answers[mark];
  const known = mark === 'known';
  const skew = `-${String((Math.atan(layout.slant / height) * 180) / Math.PI)}deg`;

  /** How far the cut between the two has gone: to the left as the card heads for Known. */
  const cut = (share: number) => {
    'worklet';
    return reduceMotion ? 0 : -share * width.value * (layout.leadShare - 0.5);
  };
  const half = useAnimatedStyle(() => {
    const away = Math.max(0, known ? -lean.value : lean.value);
    const held = reduceMotion ? 1 - pressed.value * (1 - pressedFade) : 1;
    return { opacity: (1 - away * (1 - layout.faded)) * held };
  });
  const fill = useAnimatedStyle(() => ({
    transform: [{ translateX: cut(lean.value) }, { skewX: skew }],
  }));
  const face = useAnimatedStyle(() => ({
    transform: [{ translateY: reduceMotion ? 0 : pressed.value * layout.sink }],
  }));
  const words = useAnimatedStyle(() => ({
    transform: [
      { translateX: cut(lean.value) / 2 },
      { translateY: reduceMotion ? 0 : pressed.value * layout.sink },
    ],
  }));
  const rest = useAnimatedStyle(() => ({ opacity: known ? 1 : 1 - Math.max(0, -lean.value) }));
  const lead = useAnimatedStyle(() => ({ opacity: Math.max(0, -lean.value) }));
  const press = (to: number) => {
    pressed.value = withTiming(to, PRESS);
  };

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      {...voice}
      onPress={tap}
      onPressIn={() => {
        press(1);
      }}
      onPressOut={() => {
        press(0);
      }}
      style={[styles.half, { height }]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, half]}>
        <Animated.View
          style={[
            styles.fill,
            known ? styles.fillKnown : styles.fillUnknown,
            { backgroundColor: known ? colors.accentEdge : colors.tileEdge },
            fill,
          ]}
        >
          <Animated.View
            style={[styles.face, { backgroundColor: known ? colors.accent : colors.tile }, face]}
          >
            {!known && (
              <Animated.View
                style={[StyleSheet.absoluteFill, { backgroundColor: colors.ink }, lead]}
              />
            )}
          </Animated.View>
        </Animated.View>
        <Animated.View style={[styles.words, words]}>
          <Animated.View style={rest}>
            <Label mark={mark} label={label} color={known ? keyInk : colors.ink} />
          </Animated.View>
          {!known && (
            <Animated.View style={[styles.lead, lead]}>
              <Label mark={mark} label={label} color={colors.background} />
            </Animated.View>
          )}
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

/** The button's word with its arrow on the side the card goes to. */
function Label({ mark, label, color }: { mark: KnowledgeMark; label: string; color: string }) {
  const tokens = useTokens();
  const { voice } = useEdition();
  return (
    <View style={[styles.label, mark === 'known' && styles.labelKnown]}>
      <Svg width={layout.icon} height={layout.icon} viewBox="0 0 24 24" accessible={false}>
        <Path
          d={arrows[mark]}
          fill="none"
          stroke={color}
          strokeWidth={layout.iconStroke}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
      <Text
        {...roleTextSize('flashcardsAnswer')}
        {...voice}
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[typeStyle('flashcardsAnswer', tokens), styles.text, { color }]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', borderRadius: layout.radius, overflow: 'hidden' },
  half: { flex: 1 },
  // Each face runs past its half, so the row's own corners cut it wherever the slant stands.
  fill: { position: 'absolute', top: 0, bottom: 0 },
  fillUnknown: { left: -layout.reach, right: layout.cut / 2 },
  fillKnown: { left: layout.cut / 2, right: -layout.reach },
  face: { position: 'absolute', top: 0, left: 0, right: 0, bottom: layout.lip },
  words: {
    ...StyleSheet.absoluteFill,
    bottom: layout.lip,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: layout.slant,
  },
  lead: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  label: { flexDirection: 'row', alignItems: 'center', gap: layout.labelGap },
  labelKnown: { flexDirection: 'row-reverse' },
  text: { flexShrink: 1 },
});
