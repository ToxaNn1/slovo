'use no memo';
import type { MascotFigure, MascotShape, MascotState } from '@slovo/contracts';
import { useEffect, useMemo, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { G, Path } from 'react-native-svg';

import { useDecor } from '../decor/DecorProvider';
import { DecorView } from '../decor/DecorView';
import { useMascotShown } from '../decor/MascotShown';
import { useEdition } from '../providers/EditionProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import {
  mascotBleed,
  mascotMotion,
  mascotRayFlicker,
  mascotPose,
  mascotSleepMarks,
  mascotWidth,
  space,
  typeStyle,
  type MascotFrame,
  roleTextSize,
} from '../tokens';
import { bezier, REDUCED_FADE } from './timing';
import { useFeedPage } from './FeedPage';

/** The colour of each paint role of the Mascot's vector. */
type Paints = Readonly<Record<'body' | 'ink' | 'accent', string>>;

/** What the Mascot stands on. */
export type MascotGround = 'screen' | 'ink' | 'accent';

/**
 * The Mascot in a state, drawn from the Edition's vector with its
 * design motion, and the Edition's short line for it under it. `ground` is what
 * it stands on: the screen, an ink plate, or the accent, where the figure is cream
 * in the key ink and its line takes `onAccent`; `width` sets a smaller figure, such as the
 * Round's. `plate` sets the line on an ink plate in the surface colour, for
 * a Mascot over any screen, as a celebration is; the figure on it is the
 * screen's. `still` draws the figure whole and unmoving, for a
 * picture captured at any moment. It is silent and takes no touch, so it never
 * stands in the reader's way. An Edition without a vector shows the line alone;
 * while the Mascot is off (`useMascotShown`) nothing shows, line and all.
 */
export function Mascot({
  state,
  line,
  ground = 'screen',
  plate = false,
  width = mascotWidth,
  still = false,
  testID = `mascot-${state}`,
}: {
  state: MascotState;
  /** The figure's width in points; the Mascot's own by default. */
  width?: number;
  /** Draws the figure at rest, with no motion and no fade. */
  still?: boolean;
  testID?: string;
} & (
  | { line?: string; ground?: MascotGround; plate?: false }
  | { line?: string; ground?: 'screen'; plate: true }
)) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const { mascot } = useDecor();
  const cream = useSchemeColors('light').background;
  if (!useMascotShown()) return null;
  const lineColor = { screen: colors.muted, ink: cream, accent: colors.onAccent }[ground];
  return (
    <View testID={testID} pointerEvents="none" style={styles.mascot}>
      {mascot !== undefined && (
        <Figure mascot={mascot} state={state} ground={ground} width={width} still={still} />
      )}
      {line !== undefined && (
        <View
          testID={`${testID}-line`}
          style={
            plate
              ? [styles.plate, { backgroundColor: colors.ink, borderRadius: tokens.radii.chip }]
              : undefined
          }
        >
          <Text
            {...roleTextSize('sub')}
            {...voice}
            testID={`${testID}-line-text`}
            style={[
              typeStyle('sub', tokens),
              styles.line,
              { color: plate ? colors.surface : lineColor },
            ]}
          >
            {line}
          </Text>
        </View>
      )}
    </View>
  );
}

/** The figure in its state, moving as the design moves it. */
function Figure({
  mascot,
  state,
  ground,
  width,
  still,
}: {
  mascot: MascotFigure;
  state: MascotState;
  ground: MascotGround;
  width: number;
  still: boolean;
}) {
  const { colors } = useTokens();
  // The design's black on red is the light Theme's ink in both Themes, its cream the light background.
  const key = useSchemeColors('light');
  const { mascotAccessory } = useDecor();
  const hatOff = state === 'hatOff';
  // The design's hat-off figure is muted on any ground, its eyes cream.
  const onGround: Paints = {
    screen: { body: colors.accent, ink: colors.ink, accent: colors.accent },
    ink: { body: colors.accent, ink: key.background, accent: colors.accent },
    accent: { body: key.background, ink: key.ink, accent: key.ink },
  }[ground];
  const paints: Paints = hatOff ? { ...onGround, body: colors.muted } : onGround;
  const accessory = hatOff ? undefined : mascotAccessory;
  // An accessory worn instead of the hat is headwear: it drops as the hat does.
  const onHead = accessory?.replacesHat === true;
  const [pivotX, pivotY] = mascot.pivot;
  const turn = state === 'sad' ? mascotPose.sadTurn : hatOff ? mascotPose.hatOffTurn : 0;
  const hatDrop = state === 'cringes' ? mascotPose.cringeHatDrop : 0;
  const style = useFigureMotion(state, still);

  return (
    <DecorView>
      <Animated.View
        testID="mascot-figure"
        style={[styles.figure, { width, height: (width * mascot.height) / mascot.width }, style]}
      >
        <Canvas mascot={mascot} width={width}>
          <G transform={`rotate(${String(turn)} ${String(pivotX)} ${String(pivotY)})`}>
            <Shapes testID="mascot-body" shapes={mascot.figure} paints={paints} />
            {!hatOff && <Shapes testID="mascot-shine" shapes={mascot.shine} paints={paints} />}
            <Shapes testID="mascot-eyes" shapes={mascot.eyes[state]} paints={paints} />
            {!hatOff && !onHead && (
              <G transform={`translate(0 ${String(hatDrop)})`}>
                <Shapes testID="mascot-hat" shapes={mascot.hat} paints={paints} />
              </G>
            )}
            {accessory !== undefined && (
              <G transform={`translate(0 ${String(onHead ? hatDrop : 0)})`}>
                <Shapes testID="mascot-accessory" shapes={accessory.shapes} paints={paints} />
              </G>
            )}
          </G>
          {hatOff && (
            <Shapes testID="mascot-hat-on-ground" shapes={mascot.hatOnGround} paints={paints} />
          )}
          {state === 'celebrates' && (
            <Shapes testID="mascot-confetti" shapes={mascot.confetti} paints={paints} />
          )}
        </Canvas>
        {(state === 'shouts' || state === 'celebrates') && (
          <Rays mascot={mascot} paints={paints} width={width} />
        )}
        {state === 'sleeps' &&
          mascot.sleepMarks.map((shape, index) => (
            <SleepMark
              key={index}
              mascot={mascot}
              shape={shape}
              index={index}
              paints={paints}
              width={width}
            />
          ))}
      </Animated.View>
    </DecorView>
  );
}

/**
 * The vector's frame at `width`, laid out at the frame's size, with room past
 * it (`mascotBleed`) so parts the design lets overflow are never cut.
 */
function Canvas({
  mascot,
  width,
  children,
}: {
  mascot: MascotFigure;
  width: number;
  children: ReactNode;
}) {
  const scale = width / mascot.width;
  const boxWidth = mascot.width + 2 * mascotBleed;
  const boxHeight = mascot.height + 2 * mascotBleed;
  return (
    <Svg
      width={boxWidth * scale}
      height={boxHeight * scale}
      viewBox={`${String(-mascotBleed)} ${String(-mascotBleed)} ${String(boxWidth)} ${String(boxHeight)}`}
      testID="mascot-canvas"
      style={[styles.canvas, { left: -mascotBleed * scale, top: -mascotBleed * scale }]}
    >
      {children}
    </Svg>
  );
}

/** The rays of a shouting or celebrating figure, over it, flickering as the design's do. */
function Rays({ mascot, paints, width }: { mascot: MascotFigure; paints: Paints; width: number }) {
  const style = useRayFlicker();
  return (
    <Animated.View
      testID="mascot-rays-flicker"
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, style]}
    >
      <Canvas mascot={mascot} width={width}>
        <Shapes testID="mascot-rays" shapes={mascot.rays} paints={paints} />
      </Canvas>
    </Animated.View>
  );
}

/** One mark of a sleeping figure, drifting up and fading as the design's `z` does. */
function SleepMark({
  mascot,
  shape,
  index,
  paints,
  width,
}: {
  mascot: MascotFigure;
  shape: MascotShape;
  index: number;
  paints: Paints;
  width: number;
}) {
  const style = useSleepMarkDrift(index, width / mascot.width);
  return (
    <Animated.View
      testID={`mascot-sleep-mark-${String(index)}-drift`}
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, style]}
    >
      <Canvas mascot={mascot} width={width}>
        <Shape testID={`mascot-sleep-marks-${String(index)}`} shape={shape} paints={paints} />
      </Canvas>
    </Animated.View>
  );
}

/** The sleep marks' easing, built once rather than on every frame of their endless drift. */
const SLEEP_MARK_EASE = Easing.bezierFn(...mascotSleepMarks.easing);

/**
 * The drift of the `index`-th sleep mark (`mascotSleepMarks`), `scale` points
 * to the vector's unit. Until its delay it stands still and whole, as the
 * design's mark does; under Reduce Motion it stays so.
 */
function useSleepMarkDrift(index: number, scale: number) {
  const reduceMotion = useReduceMotion();
  // Below 0 the mark has not started.
  const cycle = useSharedValue(-1);
  const { duration, delays, from, to } = mascotSleepMarks;
  const delay = delays[index] ?? 0;

  // A page waiting off screen in the Feed keeps its loops still (27.11 pass).
  const onScreen = useFeedPage().phase !== 'waiting';

  useEffect(() => {
    cancelAnimation(cycle);
    cycle.value = -1;
    if (reduceMotion || !onScreen) return;
    cycle.value = withDelay(
      delay,
      withSequence(
        withTiming(0, { duration: 0, reduceMotion: ReduceMotion.Never }),
        withRepeat(
          withTiming(1, { duration, easing: Easing.linear, reduceMotion: ReduceMotion.Never }),
          -1,
        ),
      ),
    );
  }, [cycle, delay, duration, reduceMotion, onScreen]);

  return useAnimatedStyle(() => {
    const t = cycle.value;
    if (t < 0) return { opacity: 1, transform: [] };
    const eased = SLEEP_MARK_EASE;
    const opacity = t < 0.5 ? eased(t * 2) : 1 - eased((t - 0.5) * 2);
    const rise = eased(t);
    return {
      opacity,
      transform: [
        { translateX: (from.x + (to.x - from.x) * rise) * scale },
        { translateY: (from.y + (to.y - from.y) * rise) * scale },
      ],
    };
  });
}

/** The rays' flicker (`mascotRayFlicker`), in steps; under Reduce Motion they hold still. */
function useRayFlicker() {
  const reduceMotion = useReduceMotion();
  const cycle = useSharedValue(0);
  const { duration, opacities } = mascotRayFlicker;
  const onScreen = useFeedPage().phase !== 'waiting';

  useEffect(() => {
    cancelAnimation(cycle);
    cycle.value = 0;
    if (reduceMotion || !onScreen) return;
    cycle.value = withRepeat(
      withTiming(1, { duration, easing: Easing.linear, reduceMotion: ReduceMotion.Never }),
      -1,
    );
  }, [cycle, duration, reduceMotion, onScreen]);

  return useAnimatedStyle(() => {
    const step = Math.min(opacities.length - 1, Math.floor(cycle.value * opacities.length));
    return { opacity: opacities[step] ?? 1 };
  });
}

/** One part of the vector, each shape in the colour its paint resolves to. */
function Shapes({
  shapes,
  paints,
  testID,
}: {
  shapes: readonly MascotShape[];
  paints: Paints;
  testID: string;
}) {
  return (
    <G testID={testID}>
      {shapes.map((shape, index) => (
        <Shape key={index} testID={`${testID}-${String(index)}`} shape={shape} paints={paints} />
      ))}
    </G>
  );
}

/** One shape of the vector, filled or stroked in the colour its paint resolves to. */
function Shape({ shape, paints, testID }: { shape: MascotShape; paints: Paints; testID: string }) {
  return 'fill' in shape ? (
    <Path
      testID={testID}
      d={shape.path}
      fill={paintOf(shape.fill, paints)}
      opacity={shape.opacity ?? 1}
    />
  ) : (
    <Path
      testID={testID}
      d={shape.path}
      fill="none"
      stroke={paintOf(shape.stroke, paints)}
      strokeWidth={shape.width}
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity={shape.opacity ?? 1}
    />
  );
}

function paintOf(paint: string, paints: Paints): string {
  return paint === 'body' || paint === 'ink' || paint === 'accent' ? paints[paint] : paint;
}

/**
 * The figure's motion in `state` (`mascotMotion`); under Reduce Motion a
 * single fade in place instead, and the hat-off state and a `still` figure
 * stay whole and still.
 */
function useFigureMotion(state: MascotState, still: boolean) {
  const reduceMotion = useReduceMotion() && !still;
  const progress = useSharedValue(0);
  const shown = useSharedValue(reduceMotion ? 0 : 1);
  // Off screen it stands still and moves once its page comes on screen.
  const onScreen = useFeedPage().phase !== 'waiting';
  const plan = reduceMotion || still || !onScreen ? undefined : mascotMotion[state];

  useEffect(() => {
    cancelAnimation(progress);
    progress.value = 0;
    if (reduceMotion) {
      shown.value = 0;
      shown.value = withTiming(1, REDUCED_FADE);
      return;
    }
    shown.value = 1;
    if (plan === undefined) return;
    // As in CSS, the easing shapes each step between two frames.
    const steps = plan.frames.slice(1).map((frame, index) =>
      withTiming(frame.at, {
        duration: (frame.at - (plan.frames[index]?.at ?? 0)) * plan.duration,
        easing: bezier(plan.easing),
        reduceMotion: ReduceMotion.Never,
      }),
    );
    const [first, ...rest] = steps;
    if (first === undefined) return;
    const cycle = rest.length === 0 ? first : withSequence(first, ...rest);
    progress.value =
      plan.repeat === 'once' ? cycle : withRepeat(cycle, -1, plan.repeat === 'alternate');
  }, [plan, progress, reduceMotion, shown]);

  // The frames' channels, laid out once per plan rather than on every frame of an endless loop.
  const channels = useMemo(
    () =>
      plan === undefined
        ? undefined
        : {
            at: plan.frames.map((frame) => frame.at),
            y: plan.frames.map((frame: MascotFrame) => frame.y ?? 0),
            rotate: plan.frames.map((frame: MascotFrame) => frame.rotate ?? 0),
            scaleX: plan.frames.map((frame: MascotFrame) => frame.scaleX ?? 1),
            scaleY: plan.frames.map((frame: MascotFrame) => frame.scaleY ?? 1),
          },
    [plan],
  );

  return useAnimatedStyle(() => {
    if (channels === undefined) return { opacity: shown.value, transform: [] };
    const channel = (values: readonly number[]) => interpolate(progress.value, channels.at, values);
    return {
      opacity: shown.value,
      transform: [
        { translateY: channel(channels.y) },
        { rotate: `${String(channel(channels.rotate))}deg` },
        { scaleX: channel(channels.scaleX) },
        { scaleY: channel(channels.scaleY) },
      ],
    };
  });
}

const styles = StyleSheet.create({
  mascot: { alignItems: 'center', gap: space[2], padding: space[4] },
  // The design turns the figure about 30% across and 60% down.
  figure: { transformOrigin: '30% 60%' },
  canvas: { position: 'absolute' },
  line: { textAlign: 'center' },
  plate: { paddingHorizontal: space[3], paddingVertical: space[2] },
});
