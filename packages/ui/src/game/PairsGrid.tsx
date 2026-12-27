'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import {
  stressLabel,
  type GridCell,
  type GridCellState,
  type RoundAnswer,
  type RoundOption,
} from '@slovo/core';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { PressedTile, type TileTone } from '../primitives/PressedTile';
import { bezier, REDUCED_FADE } from '../primitives/timing';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useEdition } from '../providers/EditionProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { motion, pairsGridLayout, space, typeStyle, roleTextSize } from '../tokens';
import { useAnswerMotion } from './useAnswerMotion';

/** How far a wrong pair's cells turn (a Word left, a Definition right), how much it fades. */
const CELL_TURN = 3;
const WRONG_OPACITY = 0.6;

/** A cell of an answered pair shrinks as it fades, as a tile taken out of its grid does. */
const SHRINK = {
  duration: motion.shrinkTile.duration,
  easing: bezier(motion.shrinkTile.easing),
  reduceMotion: ReduceMotion.Never,
};

/** The face of a cell in each look. */
const TONES: Record<Look, TileTone> = {
  rest: 'tile',
  selected: 'ink',
  right: 'accent',
  wrong: 'none',
};

/** The answer to a Round of the pairs form. */
type PairsAnswer = Extract<RoundAnswer, { form: 'pairs' }>;

/** What a cell shows: at rest, the selected Word, or a judged pair's right or wrong look. */
type Look = 'rest' | 'selected' | 'right' | 'wrong';

/**
 * A pairs grid: its Words in a column on the left and its Definitions on the
 * right, each a tile of the design. A tap on a Word selects it, a tap on it
 * again or on another Word changes the selection, and a tap on a Definition
 * then gives the pair, which leaves nothing selected; a Definition tapped
 * before a Word does nothing. The selected Word turns ink. Once the pair is
 * judged, a right pair turns red and pops; a wrong one sinks, mutes, drops
 * and turns aside, a Word left and a Definition right. Under Reduce Motion
 * nothing pops, drops or turns. Nothing shakes; the screen plays the
 * answer's haptic. A pair answered shrinks as it fades once the next Round
 * comes, which takes taps meanwhile, and leaves its places empty, which
 * VoiceOver skips; under Reduce Motion it only fades. VoiceOver reads each Word with its Stress and
 * each Definition by its text, a judged pair's cells then right or chosen. It stays through the
 * Rounds of one grid; key it by the grid, so a new one comes in whole.
 */
export function PairsGrid({
  words,
  definitions,
  answer,
  onAnswer,
}: {
  /** The grid's Words, in the order shown. */
  words: readonly GridCell<RoundOption>[];
  /** The grid's Definitions, in the order shown. */
  definitions: readonly GridCell<string>[];
  /** The Round's answer, once given. */
  answer: PairsAnswer | undefined;
  /** The place of the Word tapped among the Words, then of the Definition among the Definitions. */
  onAnswer: (word: number, definition: number) => void;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const keyInk = useSchemeColors('light').ink;
  const { strings } = useEdition();
  const [selected, setSelected] = useState<number>();
  // A cell of a found pair stays red while it leaves; one of a missed pair keeps its look too: its
  // Word was the wrong choice, its own Definition was never tapped.
  const lookOf = (
    { state }: GridCell<unknown>,
    judged: boolean,
    on: boolean,
    missed: Look,
  ): Look => {
    if (state === 'found') return 'right';
    if (state === 'missed') return missed;
    if (answer !== undefined && judged) return answer.right ? 'right' : 'wrong';
    return on ? 'selected' : 'rest';
  };
  const textColor = (look: Look): string =>
    ({ rest: colors.ink, selected: colors.background, right: keyInk, wrong: colors.muted })[look];
  /** What VoiceOver reads after a judged cell, as a pick Round's options say right and chosen. */
  const labelOf = (text: string, look: Look): string =>
    look === 'right'
      ? `${text}, ${strings.game.round.correct}`
      : look === 'wrong'
        ? `${text}, ${strings.game.round.chosen}`
        : text;
  /** Whether a cell leaves its place empty: answered in an earlier Round. */
  const emptyOf = (state: GridCellState) => state !== 'open';
  const inert = answer !== undefined;

  const wordCell = (place: number) => {
    const cell = words[place];
    if (cell === undefined) return null;
    const { shown, state } = cell;
    const on = selected === place;
    const look = lookOf(cell, place === answer?.word, on, 'wrong');
    return (
      <Cell
        key={place}
        testID={`pairs-word-${String(place)}`}
        label={labelOf(stressLabel(strings.wordCard, shown.text, shown.stressedVowels), look)}
        look={look}
        turn={-CELL_TURN}
        empty={emptyOf(state)}
        inert={inert}
        onPress={() => {
          setSelected(on ? undefined : place);
        }}
      >
        <WholeWordsText
          {...roleTextSize('pairsWord')}
          text={shown.text}
          typeRole="pairsWord"
          tracking={0}
          style={[typeStyle('pairsWord', tokens), styles.word, { color: textColor(look) }]}
        />
      </Cell>
    );
  };
  const definitionCell = (place: number) => {
    const cell = definitions[place];
    if (cell === undefined) return null;
    const { shown, state } = cell;
    const look = lookOf(cell, place === answer?.definition, false, 'rest');
    return (
      <Cell
        key={place}
        testID={`pairs-definition-${String(place)}`}
        label={labelOf(shown, look)}
        look={look}
        turn={CELL_TURN}
        empty={emptyOf(state)}
        inert={inert}
        onPress={() => {
          if (selected === undefined) return;
          setSelected(undefined);
          onAnswer(selected, place);
        }}
      >
        <Text
          {...roleTextSize('pairsDefinition')}
          style={[typeStyle('pairsDefinition', tokens), { color: textColor(look) }]}
        >
          {shown}
        </Text>
      </Cell>
    );
  };

  return (
    <View testID="pairs" style={styles.grid}>
      <View style={styles.words}>{words.map((_, place) => wordCell(place))}</View>
      <View style={styles.definitions}>{definitions.map((_, place) => definitionCell(place))}</View>
    </View>
  );
}

/**
 * A Word or a Definition of the grid on a pressed tile. Its face carries
 * `${testID}-face`, what pops, drops or turns it `${testID}-motion` and what
 * shrinks it once its pair is answered `${testID}-place`.
 */
function Cell({
  testID,
  label,
  look,
  turn,
  empty,
  inert,
  onPress,
  children,
}: {
  testID: string;
  label: string;
  look: Look;
  /** How far a wrong cell turns, in degrees. */
  turn: number;
  /** Whether its pair is answered and its place left empty. */
  empty: boolean;
  /** Whether it takes no tap. */
  inert: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const { colors } = useTokens();
  const { voice } = useEdition();
  const judged = useAnswerMotion(look === 'right' || look === 'wrong' ? look : undefined, {
    translateY: pairsGridLayout.cellDrop,
    rotate: turn,
    opacity: WRONG_OPACITY,
  });
  const leaving = useLeaving(empty);
  return (
    <Animated.View
      testID={`${testID}-place`}
      accessibilityElementsHidden={empty}
      importantForAccessibility={empty ? 'no-hide-descendants' : 'auto'}
      style={leaving}
    >
      <Animated.View testID={`${testID}-motion`} style={judged} {...voice}>
        <PressedTile
          testID={testID}
          tone={TONES[look]}
          radius={pairsGridLayout.cellRadius}
          accessibilityLabel={label}
          accessibilityState={{ selected: look === 'selected', disabled: empty }}
          inert={inert || empty}
          onPress={onPress}
          faceStyle={[styles.cell, look === 'wrong' && { backgroundColor: colors.surfaceSunken }]}
        >
          {children}
        </PressedTile>
      </Animated.View>
    </Animated.View>
  );
}

/** The style of a cell that shrinks as it fades once `empty`; a cell empty from the start shows nothing. */
function useLeaving(empty: boolean) {
  const reduceMotion = useReduceMotion();
  /** 1 in its place, 0 gone. */
  const left = useSharedValue(empty ? 0 : 1);
  useEffect(() => {
    left.value = empty ? withTiming(0, reduceMotion ? REDUCED_FADE : SHRINK) : 1;
  }, [empty, reduceMotion, left]);
  const { resize } = motion.shrinkTile;
  return useAnimatedStyle(() => ({
    opacity: left.value,
    transform: reduceMotion ? [] : [{ scale: resize + (1 - resize) * left.value }],
  }));
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', gap: pairsGridLayout.cellGap },
  // The design's columns, .8 and 1.2 of the width.
  words: { flex: 2, gap: pairsGridLayout.cellGap },
  definitions: { flex: 3, gap: pairsGridLayout.cellGap },
  cell: {
    minHeight: pairsGridLayout.cellHeight,
    justifyContent: 'center',
    paddingHorizontal: space[3],
    paddingVertical: space[2],
  },
  word: { textAlign: 'center' },
});
