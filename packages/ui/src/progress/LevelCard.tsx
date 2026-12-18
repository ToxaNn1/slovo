'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { Wedge } from '../primitives/Wedge';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { levelCard, motion, STACK_AT_FONT_SCALE, typeStyle, roleTextSize } from '../tokens';
import { useTextScale } from '../text-scale';
import { WholeWordsText } from '../primitives/WholeWordsText';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const { ring } = levelCard;
const CIRCUMFERENCE = 2 * Math.PI * ring.radius;

/** One line of the card's words, beside the ring. */
export interface LevelCardLine {
  readonly testID: string;
  readonly text: string;
}

/**
 * The Profile's Level card: a tile card with a red wedge and ink words, the `number` over its `label` inside a red ring that fills to
 * `progress` of `toNext`,
 * and beside it the Level's name, loud, over the card's quieter lines. The
 * ring fills as the card shows; under Reduce Motion it is drawn full at once.
 * The number carries the test ID `${testID}-number`, the name `${testID}-name`.
 */
export function LevelCard({
  number,
  label,
  name,
  progress,
  toNext,
  lines,
  testID,
}: {
  /** The number in the ring: the Level, or the XP before the first Level. */
  number: number;
  /** The word under the number, such as «Рівень» or «XP». */
  label: string;
  /** The Level's name. */
  name: string;
  progress: number;
  toNext: number;
  lines: readonly LevelCardLine[];
  testID?: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const reduceMotion = useReduceMotion();
  // At the largest text sizes the words take the card's whole width above the ring, which sits
  // beside the red corner, so no word breaks and no line runs over the wedge.
  const stacked = useTextScale() > STACK_AT_FONT_SCALE;
  // The top Level has nothing left to reach, so its ring is full.
  const share = toNext > 0 ? Math.min(Math.max(0, progress / toNext), 1) : 1;
  const filled = useSharedValue(reduceMotion ? share : 0);
  useEffect(() => {
    filled.value = reduceMotion
      ? share
      : withTiming(share, {
          duration: motion.ring.duration,
          easing: Easing.bezier(...motion.ring.easing),
          reduceMotion: ReduceMotion.Never,
        });
  }, [filled, share, reduceMotion]);
  const ringProps = useAnimatedProps(() => ({
    strokeDashoffset: CIRCUMFERENCE * (1 - filled.value),
  }));

  return (
    <View
      testID={testID}
      style={[styles.card, stacked && styles.stackedCard, { backgroundColor: colors.tile }]}
    >
      <Wedge
        points={levelCard.wedgeShape}
        color={colors.accent}
        width={levelCard.wedge.side}
        height={levelCard.wedge.side}
        style={styles.wedge}
      />
      <View style={styles.ring}>
        <Svg width={ring.box} height={ring.box} style={styles.turned}>
          <Circle
            cx={ring.box / 2}
            cy={ring.box / 2}
            r={ring.radius}
            fill="none"
            stroke={ring.track}
            strokeWidth={ring.stroke}
          />
          <AnimatedCircle
            cx={ring.box / 2}
            cy={ring.box / 2}
            r={ring.radius}
            fill="none"
            stroke={colors.accent}
            strokeWidth={ring.stroke}
            strokeDasharray={CIRCUMFERENCE}
            animatedProps={ringProps}
          />
        </Svg>
        <View accessible style={[StyleSheet.absoluteFill, styles.centre]} {...voice}>
          <Text
            {...roleTextSize('levelNumber')}
            testID={testID === undefined ? undefined : `${testID}-number`}
            style={[typeStyle('levelNumber', tokens), { color: colors.ink }]}
          >
            {String(number)}
          </Text>
          <Text
            {...roleTextSize('levelLabel')}
            style={[typeStyle('levelLabel', tokens), { color: colors.ink }]}
          >
            {label}
          </Text>
        </View>
      </View>
      <View style={[styles.lines, stacked && styles.stackedLines]}>
        <WholeWordsText
          {...roleTextSize('levelName')}
          {...voice}
          testID={testID === undefined ? undefined : `${testID}-name`}
          // A Level name is one word: it shrinks to the line rather than break mid-word.
          lines={1}
          style={[typeStyle('levelName', tokens), { color: colors.ink }]}
          leastScale={0.7}
          text={name}
          typeRole="levelName"
        />
        {lines.map((line, index) => (
          <Text
            {...voice}
            key={line.testID}
            testID={line.testID}
            {...roleTextSize(index === 0 ? 'levelXp' : 'meta')}
            style={[
              index === 0 ? typeStyle('levelXp', tokens) : typeStyle('meta', tokens),
              { color: colors.ink },
              index > 0 && styles.quiet,
            ]}
          >
            {line.text}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: levelCard.gap,
    padding: levelCard.padding,
    borderRadius: levelCard.radius,
    overflow: 'hidden',
  },
  wedge: {
    position: 'absolute',
    right: levelCard.wedge.right,
    bottom: levelCard.wedge.bottom,
    opacity: levelCard.wedge.opacity,
  },
  // Words first on the page, the ring under them: the ring's row clears the wedge's height.
  stackedCard: { flexDirection: 'column-reverse', alignItems: 'flex-start' },
  ring: { width: ring.box, height: ring.box, flex: 0 },
  turned: { transform: [{ rotate: '-90deg' }] },
  centre: { alignItems: 'center', justifyContent: 'center' },
  lines: { flex: 1, minWidth: 0, gap: levelCard.linesGap },
  stackedLines: { flex: 0, alignSelf: 'stretch' },
  quiet: { opacity: levelCard.quietOpacity },
});
