'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import {
  stressLabel,
  type GivenAnswer,
  type Round,
  type RoundAnswer,
  type RoundOption,
  type TextRange,
  withoutStress,
} from '@slovo/core';
import { useEffect, useEffectEvent, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Animated, {
  FadeInUp,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useEdition } from '../providers/EditionProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { PressedTile } from '../primitives/PressedTile';
import { WholeWordsText } from '../primitives/WholeWordsText';
import {
  answerOption,
  answerOptionStamp,
  motion,
  quickQuestionCard,
  roundLayout,
  roundShort,
  space,
  typeStyle,
  roleTextSize,
} from '../tokens';
import { RoundCard, type RoundFace } from './RoundCard';
import { useShortRound } from './round-short';
import { type OptionFace, useRoundLook } from './round-look';
import { RIGHT_FILL, WRONG_FILL } from './round-motion';

/** The answer to a Round of the pick form. */
type PickAnswer = Extract<RoundAnswer, { form: 'pick' }>;

/** How far apart the options of a Round on the ground cascade in, in milliseconds. */
const OPTION_STAGGER = 50;

/** The ✕ on a wrong pick's key in place of its letter, drawn on a 14-unit square as the Round's exit glyph, so it sits in the key's centre whatever the font. */
const WRONG_MARK = 'M0 2L2 0L7 5L12 0L14 2L9 7L14 12L12 14L7 9L2 14L0 12L5 7Z';

/** The ✓ of a right option in the board's look, on the same 14-unit square, stroked. */
const RIGHT_MARK = 'M2 7.5L5.5 11L12 3.5';

/** The text tiers of the options, from the smallest text to the largest. */
const OPTION_TIERS = ['roundOptionWord', 'roundOptionSentence', 'roundOptionLong'] as const;
type OptionTier = (typeof OPTION_TIERS)[number];

/**
 * The tier an option's text takes alone: a Word is one word, a sentence runs
 * to `answerOption.sentenceMost` characters, a long text past that. In the
 * board's look a short option takes the word tier and any other a
 * sentence's or a long text's.
 */
function optionTier(text: string, optionStamp: boolean): OptionTier {
  // The Stress mark sits on its vowel and takes no room of its own.
  const letters = Array.from(withoutStress(text)).length;
  const short = optionStamp ? letters <= answerOptionStamp.shortMost : undefined;
  if (short === true || (short === undefined && !/\s/u.test(text.trim()))) return 'roundOptionWord';
  return letters <= answerOption.sentenceMost ? 'roundOptionSentence' : 'roundOptionLong';
}

/**
 * The one tier all the options of a Round take, so none reads bolder than
 * the others (owner, 16.11): the tier of the option whose text needs the largest.
 * Options in the text face never take the word tier, so every Round of the
 * mode reads in one weight (owner, 09.12).
 */
function setTier(
  options: readonly RoundOption[],
  optionStamp: boolean,
  optionFace: OptionFace,
): OptionTier {
  const tiers = options.map((option) => OPTION_TIERS.indexOf(optionTier(option.text, optionStamp)));
  const least = optionFace === 'text' ? OPTION_TIERS.indexOf('roundOptionSentence') : 0;
  return OPTION_TIERS[Math.max(least, ...tiers)] ?? 'roundOptionWord';
}

/**
 * A Round of the pick form: the prompt on its card under the Round's head,
 * then the four options, which show the answer once it is given.
 */
export function PickRound({
  round,
  label,
  prompt,
  highlight,
  face,
  onAnswer,
  onRightFoot,
}: {
  round: Extract<Round, { form: 'pick' }>;
  /** The label the card reads over the prompt. */
  label: string;
  prompt: string;
  /** The part of the prompt to mark, the Round's own unless its look moves it. */
  highlight: TextRange | undefined;
  /** The restyled look of the Round's card; the plain prompt if none. */
  face: RoundFace | undefined;
  onAnswer: (given: Extract<GivenAnswer, { form: 'pick' }>) => void;
  /** Hears where the right option's foot is in the Round, once it is answered. */
  onRightFoot: (foot: number) => void;
}) {
  const short = useShortRound();
  return (
    <>
      <RoundCard
        label={label}
        prompt={prompt}
        highlight={highlight}
        gap={round.gap}
        definition={round.definition}
        face={face}
      />
      <View style={[styles.room, short && styles.shortRoom]} />
      <AnswerOptions
        key={round.number}
        options={round.options}
        answer={round.answer?.form === 'pick' ? round.answer : undefined}
        onPick={(option) => {
          onAnswer({ form: 'pick', option });
        }}
        onRightFoot={onRightFoot}
      />
    </>
  );
}

/**
 * The options of a pick Round, one under another, as a Game's Round and a
 * Quick Question show them; a new set of options takes a new `key`. In a
 * Quick Question's card (board f3) a tile is lower and every option, a Word
 * too, reads in the text face, so one Quick Question reads as heavy as the
 * next (owner, 09.12).
 * In a Round on the ground they sit at the bottom of the screen
 * and rise in one after another, at once with Reduce Motion.
 */
export function AnswerOptions({
  options,
  answer,
  onPick,
  onRightFoot,
  inQuickQuestion = false,
}: {
  options: readonly RoundOption[];
  /** Whether the options stand in a Quick Question's card; a Game's Round's if not. */
  inQuickQuestion?: boolean;
  /** The option picked and the right one, once the Round is answered. */
  answer: Pick<PickAnswer, 'chosen' | 'correct'> | undefined;
  onPick: (option: number) => void;
  /** Hears where the right option's foot is in the view around the options, once answered. */
  onRightFoot?: ((foot: number) => void) | undefined;
}) {
  const keys = Array.from(useEdition().strings.game.round.optionKeys);
  const { onGround, optionStamp, optionFace } = useRoundLook();
  const short = useShortRound();
  const tier = setTier(options, optionStamp, inQuickQuestion ? 'text' : optionFace);
  const reduceMotion = useReduceMotion();
  const cascade = onGround && !reduceMotion;
  const top = useRef(0);
  const feet = useRef(new Map<number, number>());
  const correct = answer?.correct;
  const sayRightFoot = () => {
    const foot = correct === undefined ? undefined : feet.current.get(correct);
    if (foot !== undefined) onRightFoot?.(top.current + foot);
  };
  const sayOnAnswer = useEffectEvent(sayRightFoot);
  useEffect(() => {
    sayOnAnswer();
  }, [correct]);
  // The ✓ on the right option may wrap its text once more, so a later layout says it again.
  const laidOut = (place: number | undefined, { y, height }: { y: number; height: number }) => {
    if (place === undefined) top.current = y;
    else feet.current.set(place, y + height);
    sayRightFoot();
  };
  return (
    <View
      testID="game-options"
      onLayout={({ nativeEvent }) => {
        laidOut(undefined, nativeEvent.layout);
      }}
      style={[
        styles.options,
        onGround && styles.optionsAtBottom,
        onGround && short && styles.shortOptions,
      ]}
    >
      {options.map((option, place) => (
        <Animated.View
          key={String(place)}
          testID={`game-option-${String(place)}-place`}
          onLayout={({ nativeEvent }) => {
            laidOut(place, nativeEvent.layout);
          }}
          {...(cascade && {
            entering: FadeInUp.duration(motion.cascade.duration).delay(place * OPTION_STAGGER),
          })}
        >
          <AnswerOption
            option={option}
            place={place}
            optionKey={keys[place]}
            tier={tier}
            answer={answer}
            inQuickQuestion={inQuickQuestion}
            onPress={() => {
              onPick(place);
            }}
          />
        </Animated.View>
      ))}
    </View>
  );
}

/**
 * One option of a Round, board 07's answer tile, 66 pt tall, its key at its
 * left and its text sized for its tier. Once the Round is answered, the right
 * option turns red and pops; a wrong choice sinks, mutes and drops, with ✕ on
 * its key; the others fade. Under Reduce Motion nothing pops or drops.
 * Nothing shakes. VoiceOver reads the option with its Stress, then
 * «Правильно» or «Твій вибір»; an answered option takes no press but is never
 * read as unavailable (owner checks §10).
 *
 * In the board's look (D6), a Game's Round's, no option has a key (owner,
 * 15.11): a short one takes the large word tier, and the right one, short or
 * long, gets a round ✓ stamp. The wrong text is crossed out in red, the
 * choice drops less and the others fade further.
 */
function AnswerOption({
  option,
  place,
  optionKey,
  tier,
  answer,
  inQuickQuestion,
  onPress,
}: {
  option: RoundOption;
  /** The text tier of the Round's options, the same on each. */
  tier: OptionTier;
  /** Whether the option stands in a Quick Question's card. */
  inQuickQuestion: boolean;
  /** Its place among the options. */
  place: number;
  /** Its key, such as «А»; none past the Edition's keys. */
  optionKey: string | undefined;
  /** The Round's answer, once given. */
  answer: Pick<PickAnswer, 'chosen' | 'correct'> | undefined;
  onPress: () => void;
}) {
  const tokens = useTokens();
  const short = useShortRound();
  const { colors } = tokens;
  const keyInk = useSchemeColors('light').ink;
  const { strings, voice } = useEdition();
  const { optionStamp } = useRoundLook();
  // The board's options carry no key at all (owner, 15.11): a right one takes the ✓ stamp.
  const keyShown = optionKey !== undefined && !optionStamp;
  const { dimmedOpacity, drop } = optionStamp ? answerOptionStamp : answerOption;
  const look =
    answer === undefined
      ? 'rest'
      : // A wrong answer lights the right option too, under the banner as well, whose room
        // keeps the options in sight (owner 07.12).
        place === answer.correct
        ? 'right'
        : place === answer.chosen
          ? 'wrong'
          : 'dimmed';
  const reduceMotion = useReduceMotion();
  /** 0 before the answer, 1 once the option has popped, dropped or faded. */
  const answered = useSharedValue(answer === undefined ? 0 : 1);
  // Whether the option showed an answer before, so only the answer given now moves.
  const shownAnswered = useRef(answer !== undefined);

  useEffect(() => {
    if (look === 'rest' || shownAnswered.current) return;
    shownAnswered.current = true;
    answered.value = withTiming(1, look === 'right' ? RIGHT_FILL : WRONG_FILL);
    // The shared value is stable, so only the answer given moves the option.
  }, [look, answered]);

  const still = reduceMotion || look === 'rest';
  const optionMotion = useAnimatedStyle(() => {
    if (look === 'dimmed')
      return { opacity: 1 - (1 - dimmedOpacity) * answered.value, transform: [] };
    if (look === 'wrong')
      return {
        opacity: 1,
        transform: still ? [] : [{ translateY: drop * answered.value }],
      };
    return {
      opacity: 1,
      transform: still
        ? []
        : [{ scale: interpolate(answered.value, [0, 0.6, 1], [...answerOption.pop]) }],
    };
  });
  const testID = `game-option-${String(place)}`;
  return (
    <Animated.View testID={`${testID}-motion`} style={optionMotion} {...voice}>
      <PressedTile
        testID={testID}
        tone={look === 'right' ? 'accent' : look === 'wrong' ? 'none' : 'tile'}
        radius={answerOption.radius}
        accessibilityLabel={[
          stressLabel(strings.wordCard, option.text, option.stressedVowels),
          look === 'right'
            ? strings.game.round.correct
            : look === 'wrong'
              ? strings.game.round.chosen
              : undefined,
        ]
          .filter(Boolean)
          .join(', ')}
        inert={answer !== undefined}
        onPress={onPress}
        faceStyle={[
          styles.option,
          short && styles.shortOption,
          inQuickQuestion && styles.quickQuestionOption,
          look === 'wrong' && { backgroundColor: colors.surfaceSunken },
        ]}
      >
        {keyShown && (
          <View
            style={[
              styles.key,
              { borderColor: look === 'right' ? keyInk : colors.ink },
              look === 'wrong' && { backgroundColor: colors.accent, borderColor: colors.accent },
            ]}
          >
            {look === 'wrong' ? (
              <Svg
                testID={`${testID}-wrong-mark`}
                width={answerOption.key.wrongMark}
                height={answerOption.key.wrongMark}
                viewBox="0 0 14 14"
              >
                <Path d={WRONG_MARK} fill={colors.onAccent} />
              </Svg>
            ) : (
              <Text
                {...roleTextSize('roundOptionKey')}
                style={[
                  typeStyle('roundOptionKey', tokens),
                  { color: look === 'right' ? keyInk : colors.ink },
                ]}
              >
                {optionKey}
              </Text>
            )}
          </View>
        )}
        <View style={styles.optionText}>
          <WholeWordsText
            text={option.text}
            typeRole={tier}
            // The replacement an option of «Англіцизми» puts in its sentence (board g5); a wrong one stays crossed out whole.
            highlight={
              option.highlight === undefined || look === 'wrong'
                ? undefined
                : {
                    range: option.highlight,
                    style: {
                      textDecorationLine: 'underline',
                      textDecorationColor: look === 'right' ? keyInk : colors.accent,
                    },
                  }
            }
            style={[
              typeStyle(tier, tokens),
              { color: look === 'right' ? keyInk : look === 'wrong' ? colors.muted : colors.ink },
              optionStamp &&
                look === 'wrong' && {
                  textDecorationLine: 'line-through',
                  textDecorationColor: colors.accent,
                },
            ]}
          />
        </View>
        {optionStamp && look === 'right' && (
          <View testID={`${testID}-stamp`} style={[styles.stamp, { borderColor: keyInk }]}>
            <Svg
              width={answerOptionStamp.stamp.mark}
              height={answerOptionStamp.stamp.mark}
              viewBox="0 0 14 14"
            >
              <RightMarkPath color={keyInk} />
            </Svg>
          </View>
        )}
      </PressedTile>
    </Animated.View>
  );
}

/** The stroked ✓ of a right option, in a colour. */
function RightMarkPath({ color }: { color: string }) {
  return (
    <Path
      d={RIGHT_MARK}
      stroke={color}
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  );
}

const styles = StyleSheet.create({
  options: { gap: roundLayout.gap },
  // The other half of the room the question leaves, between it and the options.
  room: { flexGrow: 1, marginTop: -space[5] },
  // A short window's Round has a tighter gap: the room takes back that one, so a long question
  // keeps a whole gap over the options, not 4 pt (app pass 07.12, B-09).
  shortRoom: { marginTop: -roundShort.gap },
  optionsAtBottom: { marginTop: 'auto' },
  shortOptions: { gap: roundShort.optionGap },
  option: {
    minHeight: answerOption.minHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: answerOption.key.gap,
    paddingVertical: space[2],
    paddingLeft: answerOption.paddingLeft,
    paddingRight: answerOption.paddingRight,
  },
  // On a short window (iPhone SE) the options are lower, so «МИМО» leaves them in sight.
  shortOption: { minHeight: roundShort.optionMinHeight },
  quickQuestionOption: { minHeight: quickQuestionCard.optionMinHeight },
  optionText: { flex: 1 },
  key: {
    width: answerOption.key.side,
    height: answerOption.key.side,
    borderRadius: answerOption.key.radius,
    borderWidth: answerOption.key.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stamp: {
    width: answerOptionStamp.stamp.side,
    height: answerOptionStamp.stamp.side,
    borderRadius: answerOptionStamp.stamp.side / 2,
    borderWidth: answerOptionStamp.stamp.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
