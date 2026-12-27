import { type RoundAnswer, type RoundOption, stressLabel } from '@slovo/core';
import { useEffect, useEffectEvent, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { PressedTile } from '../primitives/PressedTile';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import {
  offsetShadow,
  quickQuestionCard,
  quickQuestionOption,
  rightOptionFill,
  roleTextSize,
  space,
  typeStyle,
} from '../tokens';
import { useShortRound } from './round-short';

const WRONG_MARK = 'M6 6l12 12M18 6L6 18';
const RIGHT_MARK = 'M5 12.5l4.5 4.5L19 7';

/**
 * The options of a Quick Question (board 03), one under another, each in a
 * frame with its key. Once answered, the right one takes the red frame, its
 * key red, and a ✓; a wrong choice the ink frame, crossed out, and a ✕; the
 * others go muted. VoiceOver reads an option with its Stress, then
 * «Правильно» or «Твій вибір»; an answered one takes no press but is never
 * read as unavailable.
 */
export function QuickQuestionOptions({
  options,
  answer,
  onPick,
  onRightFoot,
}: {
  options: readonly RoundOption[];
  answer: Pick<Extract<RoundAnswer, { form: 'pick' }>, 'chosen' | 'correct'> | undefined;
  onPick: (option: number) => void;
  /** Hears where the right option's foot is in the view around the options, once answered. */
  onRightFoot: (foot: number) => void;
}) {
  const keys = Array.from(useEdition().strings.game.round.optionKeys);
  const { optionGap } = quickQuestionCard[useShortRound() ? 'short' : 'regular'];
  const top = useRef(0);
  const feet = useRef(new Map<number, number>());
  const correct = answer?.correct;
  const say = () => {
    const foot = correct === undefined ? undefined : feet.current.get(correct);
    if (foot !== undefined) onRightFoot(top.current + foot);
  };
  const sayOnAnswer = useEffectEvent(say);
  useEffect(() => {
    sayOnAnswer();
  }, [correct]);
  return (
    <View
      testID="game-options"
      onLayout={({ nativeEvent }) => {
        top.current = nativeEvent.layout.y;
        say();
      }}
      // Each tile leaves the room of its edge under it, which counts into the gap.
      style={[styles.options, { gap: optionGap - offsetShadow.key.depth }]}
    >
      {options.map((option, place) => (
        <View
          key={String(place)}
          onLayout={({ nativeEvent }) => {
            feet.current.set(place, nativeEvent.layout.y + nativeEvent.layout.height);
            say();
          }}
        >
          <Option
            option={option}
            testID={`game-option-${String(place)}`}
            optionKey={keys[place]}
            look={
              answer === undefined
                ? 'rest'
                : place === answer.correct
                  ? 'right'
                  : place === answer.chosen
                    ? 'wrong'
                    : 'dimmed'
            }
            onPress={() => {
              onPick(place);
            }}
          />
        </View>
      ))}
    </View>
  );
}

function Option({
  option,
  testID,
  optionKey,
  look,
  onPress,
}: {
  option: RoundOption;
  testID: string;
  /** Its key, such as «А»; none past the Edition's keys. */
  optionKey: string | undefined;
  look: 'rest' | 'right' | 'wrong' | 'dimmed';
  onPress: () => void;
}) {
  const tokens = useTokens();
  const { colors, colorScheme } = tokens;
  const { strings, voice } = useEdition();
  const short = useShortRound();
  const role =
    look === 'right'
      ? short
        ? 'quickQuestionRightShort'
        : 'quickQuestionRight'
      : short
        ? 'quickQuestionOptionShort'
        : 'quickQuestionOption';
  const ink = look === 'dimmed' ? colors.muted : colors.ink;
  const frame = {
    borderWidth: quickQuestionOption.frame[look === 'dimmed' ? 'rest' : look],
    borderColor: look === 'right' ? colors.accent : look === 'wrong' ? colors.ink : colors.line,
  };
  const said =
    look === 'right'
      ? strings.game.round.correct
      : look === 'wrong'
        ? strings.game.round.chosen
        : undefined;
  return (
    <View {...voice}>
      <PressedTile
        testID={testID}
        tone="none"
        depth="key"
        radius={quickQuestionOption.radius}
        accessibilityLabel={[
          stressLabel(strings.wordCard, option.text, option.stressedVowels),
          said,
        ]
          .filter(Boolean)
          .join(', ')}
        inert={look !== 'rest'}
        onPress={onPress}
        faceStyle={[
          styles.option,
          { minHeight: quickQuestionCard[short ? 'short' : 'regular'].optionMinHeight },
          look === 'right' && { backgroundColor: rightOptionFill(colors, colorScheme) },
        ]}
      >
        {/* Drawn over the face, so a wider frame moves no text. */}
        <View testID={`${testID}-frame`} style={[styles.frame, frame]} />
        {optionKey !== undefined && (
          <View
            style={[
              styles.key,
              look === 'right'
                ? { backgroundColor: colors.accent, borderColor: colors.accent }
                : { borderColor: ink },
            ]}
          >
            <Text
              {...roleTextSize('quickQuestionKey')}
              style={[
                typeStyle('quickQuestionKey', tokens),
                { color: look === 'right' ? colors.onAccent : ink },
              ]}
            >
              {optionKey}
            </Text>
          </View>
        )}
        <View style={styles.text}>
          <WholeWordsText
            text={option.text}
            typeRole={role}
            // The replacement an option of «Англіцизми» puts in its sentence; a wrong one stays crossed out whole.
            highlight={
              option.highlight === undefined || look === 'wrong'
                ? undefined
                : {
                    range: option.highlight,
                    style: { textDecorationLine: 'underline', textDecorationColor: colors.accent },
                  }
            }
            style={[typeStyle(role, tokens), { color: ink }, look === 'wrong' && styles.crossedOut]}
          />
        </View>
        {look === 'wrong' && (
          <Mark
            testID={`${testID}-wrong-mark`}
            path={WRONG_MARK}
            color={ink}
            stroke="wrongStroke"
          />
        )}
        {look === 'right' && (
          <View
            testID={`${testID}-stamp`}
            style={[styles.rightMark, { backgroundColor: colors.accent }]}
          >
            <Mark path={RIGHT_MARK} color={colors.onAccent} stroke="rightStroke" />
          </View>
        )}
      </PressedTile>
    </View>
  );
}

function Mark({
  path,
  color,
  stroke,
  testID,
}: {
  path: string;
  color: string;
  stroke: 'wrongStroke' | 'rightStroke';
  testID?: string | undefined;
}) {
  const { mark } = quickQuestionOption;
  return (
    <Svg
      {...(testID !== undefined && { testID })}
      width={mark.side}
      height={mark.side}
      viewBox="0 0 24 24"
    >
      <Path
        d={path}
        stroke={color}
        strokeWidth={mark[stroke]}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

const { key, mark } = quickQuestionOption;
const styles = StyleSheet.create({
  options: { marginBottom: -offsetShadow.key.depth },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: quickQuestionOption.gap,
    paddingVertical: space[2],
    paddingHorizontal: quickQuestionOption.paddingHorizontal,
  },
  frame: {
    ...StyleSheet.absoluteFill,
    borderRadius: quickQuestionOption.radius,
    pointerEvents: 'none',
  },
  key: {
    width: key.side,
    height: key.side,
    borderRadius: key.radius,
    borderWidth: key.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1 },
  crossedOut: { textDecorationLine: 'line-through' },
  rightMark: {
    width: mark.box,
    height: mark.box,
    borderRadius: mark.boxRadius,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
