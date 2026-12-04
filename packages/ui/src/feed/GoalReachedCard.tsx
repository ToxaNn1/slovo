'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path, Polygon } from 'react-native-svg';

import { useEdition } from '../providers/EditionProvider';
import { useMascotShown } from '../decor/MascotShown';
import { useReduceMotionKnown } from '../providers/useReduceMotion';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import {
  flameIcon,
  goalReachedCard as card,
  motion,
  tightLineDrop,
  typeStyle,
  roleTextSize,
} from '../tokens';
import { HalftoneGround } from '../primitives/HalftoneGround';
import { boxScale } from '../primitives/TextFit';
import { REDUCED_FADE, bezierFn } from '../primitives/timing';
import { useIsInPager, useIsPageOnScreen, useTurnToNextPage } from '../primitives/VerticalPager';
import { DigitText } from '../primitives/DigitText';

/** The most Word plates the card shows before «+ ще …» takes the last place. */
const PLATES = 3;

const { enter } = card;
const cardEase = bezierFn(enter.card.easing);
const bandEase = bezierFn(enter.band.easing);
const titleEase = bezierFn(enter.title.easing);
const wordEase = bezierFn(enter.words.easing);
const mascotEase = bezierFn(enter.mascot.easing);
const shardEase = bezierFn(enter.shards.easing);
const riseEase = bezierFn(motion.cascade.easing);

/** When the last part of the entrance comes to rest, in ms from the card's mount. */
const ENTERED = Math.max(
  enter.card.delay + enter.card.duration,
  enter.band.delay + enter.band.duration,
  enter.title.delay + enter.title.duration,
  enter.words.delay + (PLATES - 1) * enter.words.stagger + enter.words.duration,
  enter.mascot.delay + enter.mascot.duration,
  enter.shards.delay +
    (enter.shards.flights.length - 1) * enter.shards.stagger +
    enter.shards.duration,
  ...Object.values(enter.cascade).map((wait) => wait + motion.cascade.duration),
);

/** How far a part of the entrance is through its motion, from 0 to 1, `clock` ms in. */
function through(clock: number, delay: number, duration: number) {
  'worklet';
  return Math.min(Math.max((clock - delay) / duration, 0), 1);
}

/**
 * The share of the card still covered from its top at its `side`, `clock` ms
 * in (`fgIn`): the cut edge runs from its left to its right and straightens
 * as it reaches past the top.
 */
function covered(clock: number, side: 'left' | 'right' = 'right') {
  'worklet';
  const { delay, duration, edge, top } = enter.card;
  const from = edge[side];
  return Math.max(from + (top - from) * cardEase(through(clock, delay, duration)), 0);
}

/**
 * The entrance's clock, in ms from its start, and how much of the card shows:
 * the clock runs once the page is on screen and the system has answered on
 * Reduce Motion. Under Reduce Motion it stands at the end, so nothing moves,
 * and the card only fades in.
 */
function useEntranceClock(): {
  clock: SharedValue<number>;
  shown: SharedValue<number>;
  still: boolean;
} {
  const reduceMotion = useReduceMotionKnown();
  const onScreen = useIsPageOnScreen();
  const clock = useSharedValue(reduceMotion === true ? ENTERED : 0);
  const shown = useSharedValue(reduceMotion === true ? 0 : 1);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    if (reduceMotion === true) {
      started.current = true;
      clock.value = ENTERED;
      shown.value = 0;
      shown.value = withTiming(1, REDUCED_FADE);
    } else if (reduceMotion === false && onScreen) {
      started.current = true;
      clock.value = withTiming(ENTERED, {
        duration: ENTERED,
        easing: Easing.linear,
        reduceMotion: ReduceMotion.Never,
      });
    }
  }, [reduceMotion, onScreen, clock, shown]);
  return { clock, shown, still: reduceMotion === true };
}

/** A part that rises into place as a cascade (`slCasc`), `wait` ms into the entrance. */
function useRise(clock: SharedValue<number>, wait: number) {
  return useAnimatedStyle(() => {
    const eased = riseEase(through(clock.value, wait, motion.cascade.duration));
    return {
      opacity: eased,
      transform: [{ translateY: (1 - eased) * motion.cascade.rise }],
    };
  });
}

/**
 * «Ціль дня виконано!»: the red card of the day's Daily Goal met,
 * its plate with the goal, the first Words Seen today (no «СЬОГОДНІ ЗІБРАНО»
 * while none is left, as after History is cleared), the celebrating Mascot
 * `mascot` draws at the width it is given, and the Streak, or no Streak while the reader doesn't see it or it is 0. The
 * button turns to the next card as a swipe would, and so closes the card.
 * It keeps the design's colours in both schemes, as the design draws it.
 */
export function GoalReachedCard({
  goal,
  words,
  streak,
  mascot,
}: {
  /** The Words Seen the day's Daily Goal asked for. */
  goal: number;
  /** The Lemmas of the first Words Seen today, in the order Seen. */
  words: readonly string[];
  /** The Streak, or undefined while the reader doesn't see it; a Streak of 0 shows nothing. */
  streak: number | undefined;
  /** The celebrating Mascot at `width`, or nothing while its Feature Switch is off. */
  mascot: (width: number) => ReactNode;
}) {
  const { strings, count, voice } = useEdition();
  const mascotShown = useMascotShown();
  const tokens = useTokens();
  const { accentEdge, background: cream, ink } = useSchemeColors('light');
  const {
    label,
    plate,
    title,
    message,
    collected,
    more,
    streak: streakLabel,
    next,
  } = strings.feedNotices.goalReached;
  const turnToNext = useTurnToNextPage();
  const inPager = useIsInPager();
  const [size, setSize] = useState<{ width: number; height: number }>();
  const [head, setHead] = useState<number>();
  const [foot, setFoot] = useState<number>();
  const { clock, shown, still } = useEntranceClock();
  const height = size?.height ?? 0;
  // No larger than the board's, no wider than the card, and the measured head and foot with the
  // padding no taller than it.
  const scale =
    size === undefined
      ? 1
      : boxScale(size, {
          width: card.width,
          height:
            head === undefined || foot === undefined
              ? 0
              : card.padding.top + head + foot + card.padding.bottom,
        });
  // The content is laid out at the board's card width, or wider on a page
  // taller than the board's, and drawn at the scale that fits it to the page.
  const drawn =
    size === undefined
      ? styles.unsized
      : {
          width: size.width / scale,
          height: size.height / scale,
          transform: [{ scale }],
        };
  const corners = { borderRadius: card.radius * scale };
  // The card rises past its place and settles, each leg on the curve, as it
  // is uncovered from its foot up: the frame drops by the hidden part and its
  // inside lifts by as much, so only the uncovered part shows.
  const insideStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -covered(clock.value) * height }],
  }));
  const frameStyle = useAnimatedStyle(() => {
    const { delay, duration, rise, overshoot, turn } = enter.card;
    const done = through(clock.value, delay, duration);
    const shift =
      done < turn
        ? rise - (rise + overshoot) * cardEase(done / turn)
        : overshoot * (cardEase((done - turn) / (1 - turn)) - 1);
    return {
      opacity: shown.value,
      transform: [{ translateY: shift + covered(clock.value) * height }],
    };
  });
  // Over the frame's straight top, a wedge of the page's colour cuts its edge
  // slanted. It stands the card's height and is squeezed from the top, so the
  // frames move it on the UI thread with no layout (27.11 pass).
  const cutStyle = useAnimatedStyle(() => ({
    transform: [{ scaleY: covered(clock.value, 'left') - covered(clock.value) }],
  }));
  const bandStyle = useAnimatedStyle(() => {
    const eased = bandEase(through(clock.value, enter.band.delay, enter.band.duration));
    return {
      transform: [{ rotate: card.band.turn }, { translateY: (1 - eased) * enter.band.rise }],
    };
  });
  const titleStyle = useAnimatedStyle(() => {
    const eased = titleEase(through(clock.value, enter.title.delay, enter.title.duration));
    return {
      opacity: Math.min(eased, 1),
      transform: [
        { scale: enter.title.scale + (1 - enter.title.scale) * eased },
        { rotate: `${String((1 - eased) * enter.title.turn)}deg` },
      ],
    };
  });
  const mascotStyle = useAnimatedStyle(() => {
    const eased = mascotEase(through(clock.value, enter.mascot.delay, enter.mascot.duration));
    return {
      opacity: Math.min(eased, 1),
      transform: [
        { translateY: (1 - eased) * enter.mascot.rise },
        { rotate: `${String((1 - eased) * enter.mascot.turn)}deg` },
      ],
    };
  });
  const topStyle = useRise(clock, enter.cascade.top);
  const messageStyle = useRise(clock, enter.cascade.message);
  const captionStyle = useRise(clock, enter.cascade.caption);
  const streakStyle = useRise(clock, enter.cascade.streak);
  const buttonStyle = useRise(clock, enter.cascade.button);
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
    <View
      testID="goal-reached"
      style={styles.card}
      onLayout={({ nativeEvent: { layout } }) => {
        setSize({ width: layout.width, height: layout.height });
      }}
    >
      <Animated.View testID="goal-reached-enter" style={[styles.frame, corners, frameStyle]}>
        <Animated.View style={[styles.inside, corners, insideStyle]}>
          {size !== undefined && (
            <HalftoneGround id="goal-reached" width={size.width} height={size.height} />
          )}
          <View testID="goal-reached-layout" style={[styles.layer, styles.padded, drawn]}>
            <Animated.View style={[styles.band, { backgroundColor: accentEdge }, bandStyle]} />
            <View
              testID="goal-reached-head"
              onLayout={({ nativeEvent: { layout } }) => {
                setHead(layout.height);
              }}
            >
              <Animated.View testID="goal-reached-top" style={[styles.top, topStyle]}>
                <Text
                  {...roleTextSize('goalReachedLabel')}
                  style={[typeStyle('goalReachedLabel', tokens), { color: ink }]}
                >
                  {label}
                </Text>
                <View style={[styles.plate, { backgroundColor: ink }]}>
                  <DigitText
                    {...roleTextSize('goalReachedPlate')}
                    style={[typeStyle('goalReachedPlate', tokens), { color: cream }]}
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
                  style={[typeStyle('goalReachedTitle', tokens), { color: ink }]}
                >
                  {title}
                </Text>
              </Animated.View>
              <Animated.View style={[styles.text, messageStyle]}>
                <Text
                  {...roleTextSize('goalReachedText')}
                  style={[typeStyle('goalReachedText', tokens), { color: ink }]}
                >
                  {message}
                </Text>
              </Animated.View>
              {plates.length > 0 && (
                <View style={styles.words}>
                  <Animated.View style={captionStyle}>
                    <Text
                      {...roleTextSize('goalReachedCaption')}
                      style={[typeStyle('goalReachedCaption', tokens), { color: ink }]}
                    >
                      {collected}
                    </Text>
                  </Animated.View>
                  {plates.map(({ text, word }, index) => {
                    const last = index === plates.length - 1;
                    return (
                      <WordPlate key={text} index={index} clock={clock} ground={last ? ink : cream}>
                        <Text
                          {...roleTextSize('goalReachedWord')}
                          {...(word ? voice : {})}
                          style={[
                            typeStyle('goalReachedWord', tokens),
                            { color: last ? cream : ink },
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
            <View style={styles.fill} />
            <View
              testID="goal-reached-foot"
              onLayout={({ nativeEvent: { layout } }) => {
                setFoot(layout.height);
              }}
            >
              <View style={styles.foot}>
                <Animated.View testID="goal-reached-mascot" style={mascotStyle}>
                  {mascotShown && mascot(card.mascot)}
                </Animated.View>
                {streak !== undefined && streak > 0 && (
                  <Animated.View testID="goal-reached-streak" style={[styles.streak, streakStyle]}>
                    <View style={styles.streakNumber}>
                      <Svg
                        width={card.flame.width}
                        height={card.flame.height}
                        viewBox={`0 0 ${String(flameIcon.width)} ${String(flameIcon.height)}`}
                        accessible={false}
                      >
                        <Path d={flameIcon.path} fill={cream} />
                      </Svg>
                      <DigitText
                        {...roleTextSize('goalReachedStreak')}
                        style={[typeStyle('goalReachedStreak', tokens), { color: cream }]}
                      >
                        {streak}
                      </DigitText>
                    </View>
                    <Text
                      {...roleTextSize('goalReachedCaption')}
                      style={[
                        typeStyle('goalReachedCaption', tokens),
                        styles.right,
                        { color: cream },
                      ]}
                    >
                      {count(streakLabel, streak)}
                    </Text>
                  </Animated.View>
                )}
              </View>
              {/* Without the Feed's pager there is no next card to turn to, so no button. */}
              {inPager ? (
                <Animated.View
                  testID="goal-reached-button"
                  style={[styles.buttonPlace, buttonStyle]}
                >
                  <Pressable
                    testID="goal-reached-next"
                    accessibilityRole="button"
                    accessibilityLabel={next}
                    onPress={() => turnToNext?.()}
                    style={({ pressed }) => [
                      styles.button,
                      {
                        backgroundColor: ink,
                        boxShadow: [
                          {
                            offsetX: 0,
                            offsetY: pressed ? 1 : card.button.shadow,
                            blurRadius: 0,
                            color: card.button.shadowColor,
                          },
                        ],
                        transform: [{ translateY: pressed ? card.button.shadow - 1 : 0 }],
                      },
                    ]}
                  >
                    <Text
                      {...roleTextSize('goalReachedButton')}
                      style={[typeStyle('goalReachedButton', tokens), labelLevel, { color: cream }]}
                    >
                      {next}
                    </Text>
                    <Svg
                      width={card.button.arrow.width}
                      height={card.button.arrow.height}
                      viewBox="0 0 14 18"
                      accessible={false}
                    >
                      <Polygon points="7,0 14,7 10,7 10,18 4,18 4,7 0,7" fill={cream} />
                    </Svg>
                  </Pressable>
                </Animated.View>
              ) : null}
            </View>
          </View>
        </Animated.View>
        <Animated.View
          testID="goal-reached-cut"
          pointerEvents="none"
          style={[styles.cut, { height }, cutStyle]}
        >
          <Svg
            width="100%"
            height="100%"
            viewBox="0 0 1 1"
            preserveAspectRatio="none"
            accessible={false}
          >
            <Polygon points="0,0 1,0 0,1" fill={tokens.colors.background} />
          </Svg>
        </Animated.View>
      </Animated.View>
      {!still && (
        <View pointerEvents="none" style={[styles.layer, drawn]}>
          {enter.shards.flights.map((flight, index) => (
            <Shard key={index} index={index} flight={flight} clock={clock} color={cream} />
          ))}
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
  const width = size?.width ?? 0;
  const turn = card.word.turns[index] ?? 0;
  const style = useAnimatedStyle(() => {
    const { delay, stagger, duration, behind, turn: startTurn } = enter.words;
    const eased = wordEase(through(clock.value, delay + index * stagger, duration));
    return {
      opacity: Math.min(eased, 1),
      transform: [
        { translateX: (eased - 1) * behind * width },
        { rotate: `${String(startTurn + (turn - startTurn) * eased)}deg` },
      ],
    };
  });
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

/** A shard thrown out from the card's middle, one after the one before, that fades away (`fgShard`). */
function Shard({
  index,
  flight,
  clock,
  color,
}: {
  index: number;
  flight: (typeof enter.shards.flights)[number];
  clock: SharedValue<number>;
  color: string;
}) {
  const { delay, stagger, duration, scale, peak, origin, shape } = enter.shards;
  const style = useAnimatedStyle(() => {
    const done = through(clock.value, delay + index * stagger, duration);
    const eased = shardEase(done);
    return {
      opacity: done < peak ? shardEase(done / peak) : 1 - shardEase((done - peak) / (1 - peak)),
      transform: [
        { translateX: eased * flight.x },
        { translateY: eased * flight.y },
        { rotate: `${String(eased * flight.turn)}deg` },
        { scale: scale + (1 - scale) * eased },
      ],
    };
  });
  return (
    <Animated.View
      testID={`goal-reached-shard-${String(index)}`}
      pointerEvents="none"
      style={[
        styles.shard,
        { left: `${String(origin.x * 100)}%`, top: `${String(origin.y * 100)}%` },
        style,
      ]}
    >
      <Svg width={flight.width} height={flight.height} accessible={false}>
        <Polygon
          points={shape
            .map(([x, y]) => `${String(x * flight.width)},${String(y * flight.height)}`)
            .join(' ')}
          fill={color}
        />
      </Svg>
    </Animated.View>
  );
}

/**
 * Moves the button's tight label line down on iOS to where the board's CSS
 * draws it, so its capitals sit level with the arrow beside them.
 */
const labelLevel =
  Platform.OS === 'ios' ? { transform: [{ translateY: tightLineDrop('goalReachedButton') }] } : {};

const styles = StyleSheet.create({
  card: { flex: 1, alignSelf: 'stretch' },
  frame: { flex: 1, overflow: 'hidden' },
  inside: { flex: 1, overflow: 'hidden' },
  layer: { position: 'absolute', left: 0, top: 0, transformOrigin: 'left top' },
  unsized: { right: 0, bottom: 0 },
  cut: { position: 'absolute', left: 0, right: 0, top: 0, transformOrigin: 'top' },
  padded: {
    paddingTop: card.padding.top,
    paddingHorizontal: card.padding.horizontal,
    paddingBottom: card.padding.bottom,
  },
  band: {
    position: 'absolute',
    left: -card.band.outside,
    right: -card.band.outside,
    bottom: -card.band.below,
    height: card.band.height,
    transformOrigin: 'left top',
  },
  shard: { position: 'absolute' },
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
  fill: { flex: 1 },
  foot: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: card.footGap,
  },
  streak: { alignItems: 'flex-end', gap: card.streakGap, marginBottom: card.streakGap },
  streakNumber: { flexDirection: 'row', alignItems: 'center', gap: card.flame.gap },
  right: { textAlign: 'right' },
  buttonPlace: { marginTop: card.buttonGap },
  button: {
    height: card.button.height,
    borderRadius: card.button.radius,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: card.button.gap,
  },
});
