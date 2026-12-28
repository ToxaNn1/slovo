'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { type SharedValue } from 'react-native-reanimated';
import Svg, { Polygon } from 'react-native-svg';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { goalReachedCard as card, typeStyle, roleTextSize, withAlpha } from '../tokens';
import { DigitText } from '../primitives/DigitText';
import { PLATES, useRise, useTitleEntrance, useWordEntrance } from './use-goal-reached-entrance';

const { enter } = card;

/**
 * The card's head: the label with the plate of the goal, the title, the
 * message, and the first Words Seen today under «СЬОГОДНІ ЗІБРАНО» (none while
 * no Word is left, as after History is cleared), «+ ще …» taking the last
 * place past the plates the card shows.
 */
export function GoalReachedCardHead({
  goal,
  words,
  clock,
  onLayout,
}: {
  goal: number;
  words: readonly string[];
  clock: SharedValue<number>;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  const { strings, count, voice } = useEdition();
  const tokens = useTokens();
  const { onPanel, panelButton, onPanelButton } = tokens.colors;
  const { label, plate, title, message, collected, more } = strings.feedNotices.goalReached;
  const titleStyle = useTitleEntrance(clock);
  const topStyle = useRise(clock, enter.cascade.top);
  const messageStyle = useRise(clock, enter.cascade.message);
  const captionStyle = useRise(clock, enter.cascade.caption);
  const plates =
    words.length === 0
      ? []
      : goal <= PLATES
        ? words.slice(0, goal).map((word) => ({ text: word, word: true }))
        : [
            ...words.slice(0, PLATES - 1).map((word) => ({ text: word, word: true })),
            { text: count(more, goal - (PLATES - 1)), word: false },
          ];
  return (
    <View testID="goal-reached-head" onLayout={onLayout}>
      <Animated.View testID="goal-reached-top" style={[styles.top, topStyle]}>
        <Text
          {...roleTextSize('goalReachedLabel')}
          style={[typeStyle('goalReachedLabel', tokens), { color: onPanel }]}
        >
          {label}
        </Text>
        <View style={[styles.plate, { backgroundColor: panelButton }]}>
          <DigitText
            {...roleTextSize('goalReachedPlate')}
            style={[typeStyle('goalReachedPlate', tokens), { color: onPanelButton }]}
          >
            {count(plate, goal)}
          </DigitText>
        </View>
      </Animated.View>
      <Animated.View testID="goal-reached-title" style={[styles.title, titleStyle]}>
        <Text
          {...roleTextSize('goalReachedTitle')}
          accessibilityRole="header"
          numberOfLines={2}
          adjustsFontSizeToFit
          style={[typeStyle('goalReachedTitle', tokens), { color: onPanel }]}
        >
          {title}
        </Text>
      </Animated.View>
      <Animated.View style={[styles.text, messageStyle]}>
        <Text
          {...roleTextSize('goalReachedText')}
          style={[typeStyle('goalReachedText', tokens), { color: onPanel }]}
        >
          {message}
        </Text>
      </Animated.View>
      {plates.length > 0 && (
        <View style={styles.words}>
          <Animated.View style={captionStyle}>
            <Text
              {...roleTextSize('goalReachedCaption')}
              style={[typeStyle('goalReachedCaption', tokens), { color: onPanel }]}
            >
              {collected}
            </Text>
          </Animated.View>
          {plates.map(({ text, word }, index) => {
            const last = index === plates.length - 1;
            return (
              <WordPlate
                key={text}
                index={index}
                clock={clock}
                ground={last ? withAlpha(onPanel, card.word.moreAlpha) : panelButton}
              >
                <Text
                  {...roleTextSize('goalReachedWord')}
                  {...(word ? voice : {})}
                  style={[
                    typeStyle('goalReachedWord', tokens),
                    { color: last ? onPanel : onPanelButton },
                  ]}
                >
                  {text}
                </Text>
              </WordPlate>
            );
          })}
        </View>
      )}
    </View>
  );
}

/**
 * A Word plate with its cut corners, drawn under its text once its size is
 * known; it slides in from its left, one after the plate before (`fgWord`).
 */
function WordPlate({
  index,
  clock,
  ground,
  children,
}: {
  index: number;
  clock: SharedValue<number>;
  ground: string;
  children: ReactNode;
}) {
  const [size, setSize] = useState<{ width: number; height: number }>();
  const style = useWordEntrance(clock, index, size?.width ?? 0, card.word.turns[index] ?? 0);
  return (
    <Animated.View
      testID={`goal-reached-word-${String(index)}`}
      onLayout={({ nativeEvent: { layout } }) => {
        setSize({ width: layout.width, height: layout.height });
      }}
      style={[styles.word, { marginLeft: card.word.steps[index] }, style]}
    >
      {size !== undefined && (
        <Svg
          style={StyleSheet.absoluteFill}
          width={size.width}
          height={size.height}
          accessible={false}
        >
          <Polygon
            points={card.word.cut
              .map(([x, y]) => `${String(x * size.width)},${String(y * size.height)}`)
              .join(' ')}
            fill={ground}
          />
        </Svg>
      )}
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  plate: {
    paddingVertical: card.plate.padding.vertical,
    paddingHorizontal: card.plate.padding.horizontal,
    transform: [{ skewX: card.plate.skew }],
  },
  title: {
    marginTop: card.titleGap,
    maxWidth: card.width - 2 * card.padding.horizontal,
    transformOrigin: 'left center',
  },
  text: { marginTop: card.textGap, maxWidth: card.textWidth },
  words: { marginTop: card.wordsGap, alignItems: 'flex-start', gap: card.wordGap },
  word: {
    paddingVertical: card.word.padding.vertical,
    paddingHorizontal: card.word.padding.horizontal,
  },
});
