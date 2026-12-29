'use no memo';
// Reanimated code: the React Compiler skips this module.

import type { KnowledgeMark } from '@slovo/core';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { UnseenMeasure, useTextFit, useWaitingText } from '../primitives/TextFit';
import { bezier } from '../primitives/timing';
import { useEdition } from '../providers/EditionProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { useTokens } from '../providers/TokensProvider';
import {
  markSwitch,
  motion,
  pressedFade,
  roleAt,
  roleTextSize,
  typeRoles,
  typeStyle,
} from '../tokens';

/** The halves in the order drawn, as the side swipes go: left «Не знаю», right «Знаю». */
const HALVES: readonly KnowledgeMark[] = ['unknown', 'known'];

// The switch reads Reduce Motion itself and then takes no time at all.
const SLIDE = {
  duration: markSwitch.slide.duration,
  easing: bezier(markSwitch.slide.easing),
  reduceMotion: ReduceMotion.Never,
};
const APPEAR = {
  duration: markSwitch.appear,
  easing: bezier(motion.press.easing),
  reduceMotion: ReduceMotion.Never,
};

/** The tick and its gap: the label moves half as far aside, so the two stand centred together. */
const TICK_ROOM = markSwitch.tick.size + markSwitch.tick.gap;

/**
 * The «Не знаю» / «Знаю» switch of an Entry's «⋯» sheet (board 01A) and of an
 * Own Word's screen: the half of its mark is raised with a red tick, and
 * neither is with no mark.
 * A tap on the other half asks `onSet` and moves the raised plate there at
 * once, for under Reduce Motion the sheet closes on it and is drawn no more
 * with the new mark; a tap on the chosen half changes nothing, and neither does
 * any once `answered`. Under Reduce Motion the plate and
 * the tick change with no motion. VoiceOver reads the chosen half as selected.
 * Both labels are drawn at one size, at which no word of either breaks.
 */
export function MarkSwitch({
  mark,
  labels,
  answered,
  onSet,
  testID,
}: {
  mark: KnowledgeMark | undefined;
  labels: Readonly<Record<KnowledgeMark, string>>;
  /** Whether the reader has set a mark and the sheet is about to close. */
  answered: boolean;
  onSet: (mark: KnowledgeMark) => void;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors, colorScheme } = tokens;
  /** The half tapped, until the Entry's mark itself changes. */
  const [tapped, setTapped] = useState<{ over: KnowledgeMark | undefined; mark: KnowledgeMark }>();
  // Dropped once the mark changes, or a mark taken off, or due for Review, would show the old tap again.
  if (tapped !== undefined && tapped.over !== mark) setTapped(undefined);
  const chosen = tapped !== undefined && tapped.over === mark ? tapped.mark : mark;
  const [width, setWidth] = useState(0);
  const words = HALVES.flatMap((half) => labels[half].split(' ')).join('\n');
  const { scale, onRoomLayout, onMeasureLayout } = useTextFit(words);
  useWaitingText(scale === undefined);
  return (
    <View
      style={[
        styles.track,
        { backgroundColor: colorScheme === 'light' ? colors.surfaceSunken : colors.tile },
      ]}
    >
      <View
        testID={`${testID}-halves`}
        onLayout={({ nativeEvent }) => {
          setWidth(nativeEvent.layout.width);
        }}
        style={styles.halves}
      >
        <RaisedHalf chosen={chosen} travel={width / 2} testID={`${testID}-raised`} />
        {chosen === undefined && (
          <View pointerEvents="none" style={styles.dividerRoom}>
            <View style={[styles.divider, { backgroundColor: colors.line }]} />
          </View>
        )}
        {HALVES.map((half) => (
          <Half
            key={half}
            label={labels[half]}
            chosen={chosen === half}
            scale={scale}
            onRoomLayout={onRoomLayout}
            onPress={() => {
              if (answered || chosen === half) return;
              setTapped({ over: mark, mark: half });
              onSet(half);
            }}
            testID={`${testID}-${half}`}
          />
        ))}
      </View>
      {/* Every word of both labels on its own line, at the full size. */}
      <UnseenMeasure>
        <Text
          testID={`${testID}-words`}
          {...roleTextSize('menuMark')}
          onTextLayout={onMeasureLayout}
          style={typeStyle('menuMark', tokens)}
        >
          {words}
        </Text>
      </UnseenMeasure>
    </View>
  );
}

/**
 * The plate under the chosen half: it slides from half to half, and fades in in
 * its place with none before. It is laid out at the half it opened on, so it
 * stands there before the switch is measured, and moves from there.
 */
function RaisedHalf({
  chosen,
  travel,
  testID,
}: {
  chosen: KnowledgeMark | undefined;
  /** How far apart the halves stand; 0 until the switch is measured. */
  travel: number;
  testID: string;
}) {
  const { colors } = useTokens();
  const reduceMotion = useReduceMotion();
  const [home] = useState(chosen === 'known' ? 1 : 0);
  const side = useSharedValue(home);
  const shown = useSharedValue(chosen === undefined ? 0 : 1);
  const drawn = useRef(chosen);
  useEffect(() => {
    const before = drawn.current;
    if (before === chosen) return;
    drawn.current = chosen;
    if (chosen !== undefined) {
      const to = chosen === 'known' ? 1 : 0;
      side.value = reduceMotion || before === undefined ? to : withTiming(to, SLIDE);
    }
    const opacity = chosen === undefined ? 0 : 1;
    shown.value = reduceMotion ? opacity : withTiming(opacity, APPEAR);
  }, [chosen, reduceMotion, side, shown]);
  const place = useAnimatedStyle(
    () => ({
      opacity: shown.value,
      transform: [{ translateX: (side.value - home) * travel }],
    }),
    [home, travel],
  );
  return (
    <Animated.View
      testID={testID}
      pointerEvents="none"
      style={[
        styles.raised,
        home === 1 && styles.raisedRight,
        { backgroundColor: colors.surface, borderColor: colors.ink },
        place,
      ]}
    />
  );
}

/** One half of the switch: its label, and while it is chosen a red tick before it. */
function Half({
  label,
  chosen,
  scale,
  onRoomLayout,
  onPress,
  testID,
}: {
  label: string;
  chosen: boolean;
  /** How much of its size the label is drawn at; until it is known the label is not seen. */
  scale: number | undefined;
  onRoomLayout: ReturnType<typeof useTextFit>['onRoomLayout'];
  onPress: () => void;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const reduceMotion = useReduceMotion();
  /** How far in its box the label's widest line starts: iOS gives a wrapped text the whole room. */
  const [inset, setInset] = useState(0);
  const ticked = useSharedValue(chosen ? 1 : 0);
  useEffect(() => {
    const to = chosen ? 1 : 0;
    ticked.value = reduceMotion ? to : withTiming(to, APPEAR);
  }, [chosen, reduceMotion, ticked]);
  const aside = useAnimatedStyle(() => ({
    transform: [{ translateX: (ticked.value * TICK_ROOM) / 2 }],
  }));
  const tick = useAnimatedStyle(() => ({ opacity: ticked.value }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: chosen }}
      {...voice}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.half, pressed && !chosen && styles.pressed]}
    >
      <View testID={`${testID}-room`} onLayout={onRoomLayout} style={styles.labelRoom}>
        <Animated.View style={aside}>
          <Animated.View
            testID={`${testID}-tick`}
            style={[styles.tick, { left: inset - TICK_ROOM }, tick]}
          >
            <Svg
              width={markSwitch.tick.size}
              height={markSwitch.tick.size}
              viewBox="0 0 24 24"
              fill="none"
              stroke={colors.accent}
              strokeWidth={markSwitch.tick.stroke}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <Path d="M5 12.5l4.5 4.5L19 7" />
            </Svg>
          </Animated.View>
          <Text
            {...roleTextSize('menuMark')}
            {...voice}
            style={[
              typeStyle('menuMark', tokens),
              roleAt('menuMark', tokens, typeRoles.menuMark.size * (scale ?? 1)),
              styles.label,
              { color: colors.ink },
              scale === undefined && styles.hidden,
            ]}
            onTextLayout={({ nativeEvent: { lines } }) => {
              if (lines.length > 0) setInset(Math.min(...lines.map(({ x }) => x)));
            }}
          >
            {label}
          </Text>
        </Animated.View>
      </View>
    </Pressable>
  );
}

const { half, divider } = markSwitch;

const styles = StyleSheet.create({
  track: { padding: markSwitch.padding, borderRadius: markSwitch.radius },
  halves: { flexDirection: 'row' },
  raised: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: '0%',
    width: '50%',
    borderRadius: half.radius,
    borderWidth: half.border,
  },
  raisedRight: { left: '50%' },
  dividerRoom: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  divider: {
    width: divider.width,
    height: divider.height,
    transform: [{ skewX: divider.skew }],
  },
  half: {
    flex: 1,
    minHeight: half.minHeight,
    justifyContent: 'center',
    paddingVertical: half.padding,
    paddingHorizontal: half.border + half.padding + TICK_ROOM / 2,
  },
  // As wide as the half with the tick in it, chosen or not, so the label never changes its size.
  labelRoom: { alignItems: 'center' },
  tick: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  label: { textAlign: 'center' },
  hidden: { opacity: 0 },
  pressed: { opacity: pressedFade },
});
