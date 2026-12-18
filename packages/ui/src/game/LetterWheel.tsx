'use no memo';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  ReduceMotion,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path, Polyline } from 'react-native-svg';

import { Button } from '../primitives/Button';
import { PressedTile } from '../primitives/PressedTile';
import { useEdition } from '../providers/EditionProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { useTokens } from '../providers/TokensProvider';
import {
  crossingCrosswordLayout,
  fontScaleCap,
  roleSize,
  roleTextSize,
  tightLineDrop,
  typeStyle,
} from '../tokens';
import { useTextScale } from '../text-scale';
import { ease } from './round-motion';
import { useTraceDrag, type TraceFollow, type TraceHit } from './useTraceDrag';
import { WholeWordsText } from '../primitives/WholeWordsText';

/** A trace that spelled no Word: its letters show in ink and the chips shake; a new `key` plays it again. */
export interface WheelMiss {
  readonly key: number;
  readonly letters: readonly string[];
}

const { wheel, tile, chip, orbit } = crossingCrosswordLayout;

/** The centre of each of `count` tiles on the circle, the first at the top, clockwise. */
const centresOf = (count: number) =>
  Array.from({ length: count }, (_, i) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(count, 1);
    return { x: wheel / 2 + orbit * Math.cos(angle), y: wheel / 2 + orbit * Math.sin(angle) };
  });

/**
 * The lines of help the slot keeps room for: one, as the help shrinks to its line, so on a
 * short screen at a large text size the help never takes the room of the wheel.
 */
const HELP_LINES = 1;

/** How far the help may shrink to keep to its one line. */
const HELP_SHRINK = 0.6;

const STEP = { easing: ease, reduceMotion: ReduceMotion.Never } as const;

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** A path that draws nothing, for a trace with no tile. */
const NO_LINE = 'M0,0';

/**
 * The trace after the finger reaches `tile`, as the crossword itself extends it (the Core's
 * `extend`): back onto the tile before the last steps back, a tile already traced changes
 * nothing, any other tile joins. The wheel draws this at once and the crossword's own trace,
 * a frame or more behind, spells the chips and is what a release checks.
 */
function traceWith(trace: readonly number[], tile: number): number[] {
  'worklet';
  if (trace[trace.length - 2] === tile) return trace.slice(0, -1);
  if (trace.includes(tile)) return [...trace];
  return [...trace, tile];
}

/**
 * The Letter Wheel of the crossing Daily Crossword (board 08): the
 * current Word's letters on square tiles round a sunken disc, traced by finger
 * with a red line, and, at the top of the room it fills, the slot where the
 * path chips spell the trace and `help` shows while there is no trace. The drag runs on the UI
 * thread and hit-tests the tile under the finger; there, in the frame of the touch, each tile
 * it reaches turns red and the line runs on to the finger, without waiting for the app. The
 * wheel decides nothing: it
 * asks `onExtend` for each tile the finger reaches and `onRelease` when it
 * lifts; a drag the system cancels steps back through its whole trace instead. A trace that spelled nothing (`miss`) shows its letters in ink and
 * shakes. A hand coach sweeps over the first tiles while `coach` holds. In
 * accessible mode the tiles are buttons: a tap extends the trace, a tap on its
 * last tile steps back, and «Перевірити» releases it. Reduce Motion calms the
 * shake and the coach.
 */
export function LetterWheel({
  letters,
  trace,
  miss,
  coach,
  accessibleMode,
  onExtend,
  onStepBack,
  onRelease,
  help,
  texts,
  style,
  testID,
}: {
  /** The wheel's letters, tile by tile. */
  letters: readonly string[];
  /** The tiles of the trace, first to last. */
  trace: readonly number[];
  miss?: WheelMiss | undefined;
  /** Whether the hand coach shows, until the reader's first touch. */
  coach: boolean;
  /** Tiles as buttons and «Перевірити», as with VoiceOver on. */
  accessibleMode: boolean;
  onExtend: (tile: number) => void;
  onStepBack: () => void;
  onRelease: () => void;
  /**
   * The line the path slot shows while there is no trace, such as how to trace, muted, or a
   * miss, in ink: one line of the hint role, shrinking rather than push the wheel off the screen.
   */
  help: { readonly text: string; readonly tone: 'muted' | 'ink'; readonly testID?: string };
  texts: {
    /** What VoiceOver reads for a tile. */
    tileLabel: (letter: string) => string;
    /** «Перевірити». */
    check: string;
  };
  /** How its area yields in the board's column. */
  style: StyleProp<ViewStyle>;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors, radii } = tokens;
  const { voice } = useEdition();
  const reduceMotion = useReduceMotion();
  const centres = useMemo(() => centresOf(letters.length), [letters.length]);
  const hit = useCallback(
    (x: number, y: number): TraceHit<number> | undefined => {
      'worklet';
      const reach = tile * crossingCrosswordLayout.hitRadius;
      for (let i = 0; i < centres.length; i += 1) {
        const centre = centres[i];
        if (centre === undefined) continue;
        if (Math.hypot(x - centre.x, y - centre.y) <= reach) return { index: i, place: i };
      }
      return undefined;
    },
    [centres],
  );
  // The trace as the finger draws it, on the UI thread: ahead of `trace`, which the app
  // answers with a frame or more later. A drag's end empties it, as it empties the app's.
  const live = useSharedValue<number[]>([]);
  // The finger's point while it drags, kept inside the disc so the line never leaves it.
  const finger = useSharedValue<{ x: number; y: number } | undefined>(undefined);
  const follow = useMemo(
    (): TraceFollow => ({
      reach: (index) => {
        'worklet';
        live.value = traceWith(live.value, index);
      },
      move: (x, y) => {
        'worklet';
        const fromCentre = { x: x - wheel / 2, y: y - wheel / 2 };
        const far = Math.hypot(fromCentre.x, fromCentre.y);
        const most = (wheel - crossingCrosswordLayout.trace) / 2;
        const pull = far > most ? most / far : 1;
        finger.value = { x: wheel / 2 + fromCentre.x * pull, y: wheel / 2 + fromCentre.y * pull };
      },
      end: () => {
        'worklet';
        live.value = [];
        finger.value = undefined;
      },
    }),
    [live, finger],
  );
  // With the tiles as buttons no drag runs, so the app's trace is the one to start from if
  // VoiceOver goes off in the middle of it.
  useEffect(() => {
    if (accessibleMode) live.value = [...trace];
  }, [accessibleMode, trace, live]);
  const line = useAnimatedProps(() => {
    let d = '';
    for (const index of live.value) {
      const centre = centres[index];
      if (centre !== undefined)
        d += `${d === '' ? 'M' : 'L'}${String(centre.x)},${String(centre.y)}`;
    }
    const at = finger.value;
    if (d !== '' && at !== undefined) d += `L${String(at.x)},${String(at.y)}`;
    return { d: d === '' ? NO_LINE : d };
  });
  const drag = useTraceDrag({
    hit,
    enabled: !accessibleMode,
    testID,
    follow,
    onExtend,
    onRelease,
    // A cancelled drag drops its trace unchecked, tile by tile from the last.
    // The trace read at render can lag the drag's last tiles, so it steps back
    // once per letter: a trace never holds more, and a step on none does nothing.
    onCancel: () => {
      letters.forEach(() => {
        onStepBack();
      });
    },
  });

  const shake = useSharedValue(0);
  useEffect(() => {
    if (miss === undefined || reduceMotion) return;
    const { shake: far, shakeBeat } = crossingCrosswordLayout;
    shake.value = withSequence(
      withTiming(far, { ...STEP, duration: shakeBeat }),
      withTiming(-far, { ...STEP, duration: shakeBeat }),
      withTiming(far / 2, { ...STEP, duration: shakeBeat }),
      withTiming(0, { ...STEP, duration: shakeBeat }),
    );
  }, [miss, reduceMotion, shake]);
  const shaking = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));

  const missed = trace.length === 0 && miss !== undefined;
  const chips = missed ? miss.letters : trace.map((index) => letters[index] ?? '');
  const points = trace
    .map((index) => centres[index])
    .filter((centre) => centre !== undefined)
    .map(({ x, y }) => `${String(x)},${String(y)}`)
    .join(' ');

  // The slot keeps the room of its tallest state, a missed trace's chips over the help, so
  // what is over the wheel keeps its size as the reader traces and misses. The help keeps one
  // capped line: a text that shrinks to fit still measures at its unshrunk height.
  const fontScale = useTextScale();
  const helpLine = roleSize('hint').lineHeight * fontScale;
  // iOS draws the chip letter's tight line high, so its capital sat two points over the
  // chip's middle; the letter moves down by as much, at the size it is drawn.
  const chipLetterLevel =
    Platform.OS === 'ios'
      ? {
          transform: [
            {
              translateY:
                tightLineDrop('crosswordPathLetter') * Math.min(fontScale, fontScaleCap.number),
            },
          ],
        }
      : undefined;
  const slot = Math.max(
    crossingCrosswordLayout.slot,
    chip + crossingCrosswordLayout.pathGap + HELP_LINES * helpLine,
  );
  // The wheel draws at the room the grid and the clue bar leave it, never above its own side.
  // The room's size comes from the column, never from the wheel, so the scale loops back to
  // nothing; the drag keeps the wheel's own points, as touches land in its untransformed frame.
  const [room, setRoom] = useState<{ width: number; height: number } | undefined>(undefined);
  const [check, setCheck] = useState(0);
  const scale =
    room === undefined ? 1 : Math.max(0, Math.min(1, room.width / wheel, room.height / wheel));
  const side = wheel * scale;

  return (
    <View
      testID={`${testID}-area`}
      style={[
        styles.wheelArea,
        style,
        {
          flexBasis: crossingCrosswordLayout.slotGap + slot + wheel + (accessibleMode ? check : 0),
        },
      ]}
    >
      <View testID={`${testID}-slot`} style={[styles.slot, { height: slot }]}>
        <Animated.View
          testID={`${testID}-path`}
          accessible={chips.length > 0}
          accessibilityLabel={chips.join('')}
          style={[styles.path, shaking]}
        >
          {chips.map((letter, i) => (
            <View
              key={i}
              testID={`${testID}-chip-${String(i)}`}
              style={[
                styles.chip,
                {
                  borderRadius: radii.tile,
                  backgroundColor: missed ? colors.ink : colors.accent,
                },
              ]}
            >
              <Text
                {...roleTextSize('crosswordPathLetter')}
                {...voice}
                style={[
                  typeStyle('crosswordPathLetter', tokens),
                  { color: missed ? colors.background : colors.onAccent },
                  chipLetterLevel,
                ]}
              >
                {letter}
              </Text>
            </View>
          ))}
        </Animated.View>
        {trace.length === 0 && (
          <View style={[styles.help, { height: helpLine }]}>
            <WholeWordsText
              testID={help.testID}
              {...voice}
              lines={HELP_LINES}
              leastScale={HELP_SHRINK}
              {...roleTextSize('hint')}
              style={[
                typeStyle('hint', tokens),
                styles.helpText,
                { color: help.tone === 'ink' ? colors.ink : colors.muted },
              ]}
              text={help.text}
              typeRole="hint"
            />
          </View>
        )}
      </View>
      <View
        testID={`${testID}-room`}
        style={styles.room}
        onLayout={({ nativeEvent: { layout } }) => {
          setRoom({ width: layout.width, height: layout.height });
        }}
      >
        <View style={{ width: side, height: side }}>
          <GestureDetector gesture={drag}>
            <View
              testID={testID}
              style={[
                styles.wheel,
                scale < 1 && { margin: (side - wheel) / 2, transform: [{ scale }] },
              ]}
            >
              <View
                style={[
                  styles.disc,
                  {
                    backgroundColor: colors.surfaceSunken,
                    boxShadow: `inset 0 ${String(crossingCrosswordLayout.discEdge)}px 0 ${colors.tileEdge}`,
                  },
                ]}
              />
              {(!accessibleMode || trace.length > 1) && (
                <Svg
                  pointerEvents="none"
                  style={StyleSheet.absoluteFill}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                >
                  {accessibleMode ? (
                    <Polyline
                      points={points}
                      fill="none"
                      stroke={colors.accent}
                      strokeWidth={crossingCrosswordLayout.trace}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : (
                    <AnimatedPath
                      testID={`${testID}-line`}
                      animatedProps={line}
                      fill="none"
                      stroke={colors.accent}
                      strokeWidth={crossingCrosswordLayout.trace}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                </Svg>
              )}
              {letters.map((letter, index) => {
                const centre = centres[index];
                if (centre === undefined) return null;
                const traced = trace.includes(index);
                // As buttons the tiles take the app's trace; under the finger each stays cream
                // and its red twin over it shows as the drag reaches it, on the UI thread.
                const red = accessibleMode && traced;
                const face = (tone: 'tile' | 'accent', id: string | undefined) => (
                  <PressedTile
                    testID={id}
                    tone={tone}
                    accessibilityLabel={texts.tileLabel(letter)}
                    accessibilityState={{ selected: traced }}
                    inert={!accessibleMode}
                    radius={crossingCrosswordLayout.tileRadius}
                    onPress={() => {
                      if (trace[trace.length - 1] === index) onStepBack();
                      else onExtend(index);
                    }}
                    faceStyle={styles.tileFace}
                  >
                    <Text
                      {...roleTextSize('crosswordLetter')}
                      {...voice}
                      style={[
                        typeStyle('crosswordLetter', tokens),
                        { color: tone === 'accent' ? colors.onAccent : colors.ink },
                      ]}
                    >
                      {letter}
                    </Text>
                  </PressedTile>
                );
                return (
                  <View
                    key={index}
                    style={[styles.tile, { left: centre.x - tile / 2, top: centre.y - tile / 2 }]}
                  >
                    {face(red ? 'accent' : 'tile', `${testID}-tile-${String(index)}`)}
                    {!accessibleMode && (
                      <TracedTile
                        index={index}
                        live={live}
                        testID={`${testID}-tile-${String(index)}-traced`}
                      >
                        {face('accent', undefined)}
                      </TracedTile>
                    )}
                  </View>
                );
              })}
              {coach && !accessibleMode && centres.length > 1 && (
                <Coach centres={centres} reduceMotion={reduceMotion} testID={`${testID}-coach`} />
              )}
            </View>
          </GestureDetector>
        </View>
      </View>
      {accessibleMode && (
        <View
          style={styles.check}
          onLayout={({ nativeEvent: { layout } }) => {
            setCheck(layout.height);
          }}
        >
          <Button
            variant="neutral"
            label={texts.check}
            disabled={trace.length === 0}
            onPress={onRelease}
            testID={`${testID}-check`}
          />
        </View>
      )}
    </View>
  );
}

/** A tile's red twin over it, shown while the drag's trace holds the tile. */
function TracedTile({
  index,
  live,
  testID,
  children,
}: {
  index: number;
  live: SharedValue<number[]>;
  testID: string;
  children: ReactNode;
}) {
  const shown = useAnimatedStyle(() => ({ opacity: live.value.includes(index) ? 1 : 0 }));
  return (
    <Animated.View
      testID={testID}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, shown]}
    >
      {children}
    </Animated.View>
  );
}

/** The hand coach: a fingertip sweeping from the first tile to the second, still under Reduce Motion. */
function Coach({
  centres,
  reduceMotion,
  testID,
}: {
  centres: readonly { x: number; y: number }[];
  reduceMotion: boolean;
  testID: string;
}) {
  const { colors } = useTokens();
  const from = centres[0] ?? { x: 0, y: 0 };
  const to = centres[1] ?? from;
  const progress = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    progress.value = withRepeat(
      withTiming(1, { ...STEP, duration: crossingCrosswordLayout.coachSweep }),
      -1,
      false,
    );
    return () => {
      cancelAnimation(progress);
    };
  }, [progress, reduceMotion]);
  const size = crossingCrosswordLayout.coach;
  const moving = useAnimatedStyle(() => ({
    transform: [
      { translateX: from.x + (to.x - from.x) * progress.value - size / 2 },
      { translateY: from.y + (to.y - from.y) * progress.value - size / 2 },
    ],
  }));
  return (
    <Animated.View
      testID={testID}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.coach,
        { width: size, height: size, borderRadius: size / 2, borderColor: colors.ink },
        moving,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  wheelArea: { alignSelf: 'stretch', alignItems: 'center' },
  help: { alignSelf: 'stretch', justifyContent: 'center', overflow: 'hidden' },
  helpText: { textAlign: 'center' },
  room: {
    flex: 1,
    minHeight: 0,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  check: { alignSelf: 'stretch', alignItems: 'center' },
  slot: {
    alignSelf: 'stretch',
    marginTop: crossingCrosswordLayout.slotGap,
    gap: crossingCrosswordLayout.pathGap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  path: { flexDirection: 'row', gap: crossingCrosswordLayout.pathGap },
  chip: { minWidth: chip, height: chip, alignItems: 'center', justifyContent: 'center' },
  wheel: { width: wheel, height: wheel },
  disc: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: wheel / 2 },
  tile: { position: 'absolute', width: tile, height: tile },
  tileFace: { width: tile, height: tile, alignItems: 'center', justifyContent: 'center' },
  coach: {
    position: 'absolute',
    left: 0,
    top: 0,
    borderWidth: crossingCrosswordLayout.coachRing,
    opacity: 0.6,
  },
});
