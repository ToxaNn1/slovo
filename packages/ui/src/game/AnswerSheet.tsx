'use no memo';
// Reanimated code: the React Compiler skips this module.

import type { AnswerSheet as RoundSheet, PlayedRound, RoundAnswer } from '@slovo/core';
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { bezier } from '../primitives/timing';
import { useBottomSheetRoute } from '../primitives/use-bottom-sheet-route';
import { useTapHold } from '../primitives/useTapHold';
import { Wedge } from '../primitives/Wedge';
import { OverScreen } from '../providers/OverScreenProvider';
import { useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { answerPanel, answerPanelFill, type Easing as Curve, motion } from '../tokens';
import { AnswerCard } from './AnswerCard';
import { useShortRound } from './round-short';

/**
 * The answer card's line: the sheet's explanation, such as a Correction's,
 * else the primary Definition of the Entry the Round asked about, if it has
 * one, or the meaning of the Own Word.
 */
export function cardLine(
  sheet: RoundSheet,
  entry: PlayedRound['entry'] | undefined,
): string | undefined {
  if (sheet.explanation !== undefined) return sheet.explanation;
  if (entry?.kind === 'ownWord') return entry.meaning;
  return entry !== undefined && 'primaryDefinition' in entry ? entry.primaryDefinition : undefined;
}

/** The card's line for this answer: a right answer never repeats what the Round shows already (board 03). */
export const unrepeated = (
  line: string | undefined,
  right: boolean,
  inSight: readonly (string | undefined)[],
): string | undefined => (right && inSight.includes(line) ? undefined : line);

const timed = ({ duration, easing }: { duration: number; easing: Curve }) => ({
  duration,
  easing: bezier(easing),
  reduceMotion: ReduceMotion.Never,
});
const RISE = timed(motion.answerPanel);
const SINK = timed(motion.sinkBanner);
const FADE = timed(motion.answerPanelFade);

/**
 * The low slanted panel after an answer (board 03): it rises from the
 * screen's foot, over the tab bar too, and fades in with Reduce Motion. It is
 * no modal, so the question and its options stay in sight, scroll and are
 * read by VoiceOver over it. «Далі →» closes it, and so does the system's back
 * gesture where the screen hands `onBack`. While another route is on
 * screen it is out of sight, and stands there again, with no rise and nothing
 * said anew, once the reader is back. It keeps what it showed while it leaves.
 */
export function AnswerSheet({
  answer,
  line,
  onNext,
  onBack,
  onHeight,
}: {
  answer: Pick<RoundAnswer, 'right' | 'sheet'> | undefined;
  /** The answer card's line for this answer. */
  line: string | undefined;
  onNext: () => void;
  /** What the system's back gesture does while the panel stands; without it the gesture does nothing. */
  onBack?: (() => void) | undefined;
  /** Hears how tall the panel is, so the Round can stay clear of it. */
  onHeight?: ((height: number) => void) | undefined;
}) {
  // The answer it shows, kept while the panel leaves after «Далі» took the Round's away, and how
  // many it has shown: each answer gets a panel of its own, which VoiceOver hears.
  const [shown, setShown] = useState(answer === undefined ? undefined : { answer, line, count: 0 });
  if (answer !== undefined && answer !== shown?.answer)
    setShown({ answer, line, count: (shown?.count ?? -1) + 1 });
  const visible = useBottomSheetRoute(answer !== undefined, undefined);
  const [gone, setGone] = useState(answer === undefined);
  if (answer !== undefined && gone) setGone(false);
  if (shown === undefined || gone) return null;
  return (
    <OverScreen covers={visible}>
      <Panel
        key={shown.count}
        visible={visible}
        away={answer !== undefined && !visible}
        onBack={onBack}
        onHeight={onHeight}
        onGone={() => {
          setGone(true);
        }}
      >
        {(press) => (
          <AnswerCard
            right={shown.answer.right}
            rightAnswer={shown.answer.sheet.answer.text}
            line={shown.line}
            onNext={() => {
              press(onNext);
            }}
          />
        )}
      </Panel>
    </OverScreen>
  );
}

/** The slab at the window's foot that rises, and sinks once not `visible`. */
function Panel({
  visible,
  away,
  onBack,
  onHeight,
  onGone,
  children,
}: {
  visible: boolean;
  /** Another route is on screen, so it waits out of sight. */
  away: boolean;
  onBack: (() => void) | undefined;
  onHeight: ((height: number) => void) | undefined;
  onGone: () => void;
  /** Its content, handed the guard its button presses through while the panel rises. */
  children: (press: (action: () => void) => void) => ReactNode;
}) {
  const { colors, colorScheme } = useTokens();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const layout = answerPanel[useShortRound() ? 'short' : 'regular'];
  const [size, setSize] = useState({ width: 0, height: 0 });
  // A fast second tap on an option never lands on «Далі →», which rises over it.
  const hold = useTapHold(motion.answerPanel.duration, true, true);
  /** 0 out of sight, 1 in its place. */
  const place = useSharedValue(0);
  const measured = size.height > 0;
  const back = useRef(false);
  useEffect(() => {
    if (!measured && visible) return;
    if (visible && back.current) {
      back.current = false;
      place.value = 1;
      return;
    }
    if (away) back.current = true;
    place.value = withTiming(visible ? 1 : 0, reduceMotion ? FADE : visible ? RISE : SINK);
  }, [visible, away, measured, reduceMotion, place]);
  const gone = useEffectEvent(onGone);
  useEffect(() => {
    if (visible || away) return;
    const left = setTimeout(
      () => {
        gone();
      },
      reduceMotion ? FADE.duration : SINK.duration,
    );
    return () => {
      clearTimeout(left);
    };
  }, [visible, away, reduceMotion]);
  const goBack = useEffectEvent(() => {
    onBack?.();
  });
  // The system's back gesture leaves the screen under it no more than under a sheet.
  useEffect(() => {
    if (!visible) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      goBack();
      return true;
    });
    return () => {
      back.remove();
    };
  }, [visible]);
  const { height } = size;
  // The panel's place takes every touch until it has gone, so a second tap on «Далі →» never lands
  // on the tab bar under it; only what the reader sees moves.
  const moved = useAnimatedStyle(() =>
    reduceMotion
      ? { opacity: place.value, transform: [{ translateY: 0 }] }
      : { opacity: height > 0 ? 1 : 0, transform: [{ translateY: (1 - place.value) * height }] },
  );
  return (
    <View
      testID="game-sheet"
      pointerEvents={away ? 'none' : 'auto'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      onLayout={({ nativeEvent }) => {
        setSize({ width: nativeEvent.layout.width, height: nativeEvent.layout.height });
        if (visible) onHeight?.(nativeEvent.layout.height);
      }}
      style={styles.panel}
    >
      <Animated.View
        testID="game-sheet-slab"
        style={[
          styles.content,
          {
            paddingHorizontal: layout.side,
            paddingBottom: Math.max(layout.foot, insets.bottom + layout.overIndicator),
          },
          moved,
        ]}
      >
        {measured && (
          <Wedge
            testID="game-sheet-fill"
            points={[
              [0, answerPanel.slant / height],
              [1, 0],
              [1, 1],
              [0, 1],
            ]}
            color={answerPanelFill(colors, colorScheme)}
            width={size.width}
            height={height}
            style={styles.slab}
          />
        )}
        {children((action) => {
          if (visible) hold(action);
        })}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  content: { paddingTop: answerPanel.top },
  slab: { position: 'absolute', top: 0, left: 0 },
});
