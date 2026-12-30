'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useEffect, type ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '../primitives/Button';
import { useCelebrationOnScreen } from '../primitives/sheets-on-screen';
import { useEdition } from '../providers/EditionProvider';
import { useMascotShown } from '../decor/MascotShown';
import { useTokens, type Tokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import {
  capitalMarkRoom,
  newLevelStamp,
  trackingScale,
  typeRoles,
  typeStyle,
  roleTextSize,
} from '../tokens';
import { StampHalftone } from './StampHalftone';
import { bezierFn, REDUCED_FADE } from '../primitives/timing';

/**
 * The number lands with the design's `slStamp`: the clock runs evenly and each
 * of its two steps, to the press and to rest, takes the curve on its own, as a
 * CSS keyframe's timing function does.
 */
const { land } = newLevelStamp;
const landEase = bezierFn(land.easing);
const LAND = { duration: land.duration, easing: Easing.linear, reduceMotion: ReduceMotion.Never };
/**
 * A new Level on red, over the whole screen (board 10, p6): the small cream
 * `kicker` turned in the top corner, the giant `level` stamped under it,
 * `title` and `line` under the number, the `mascot` drawn at the width it is
 * given and a button labelled `doneLabel` that closes it. Under Reduce Motion the number fades in at rest.
 * On a phone shorter than the board its gaps, number and Mascot are drawn
 * smaller; the button stays pinned above the home indicator and anything still
 * taller (large text) scrolls above it.
 */
export function NewLevelScreen({
  level,
  kicker,
  title,
  line,
  doneLabel,
  mascot,
  onClose,
  testID = 'new-level',
}: {
  level: number;
  kicker: string;
  title: string;
  line: string;
  doneLabel: string;
  mascot?: (width: number) => ReactNode;
  onClose: () => void;
  testID?: string;
}) {
  const tokens = useTokens();
  const { voice } = useEdition();
  const mascotShown = useMascotShown();
  const reduceMotion = useReduceMotion();
  const { height } = useSafeAreaFrame();
  const insets = useSafeAreaInsets();
  const fit = Math.min(1, height / newLevelStamp.boardHeight);
  const gap = (board: number) => Math.round(board * fit);
  const landed = useSharedValue(0);
  useEffect(() => {
    landed.value = reduceMotion
      ? withTiming(1, REDUCED_FADE)
      : withDelay(land.delay, withTiming(1, LAND));
  }, [landed, reduceMotion]);
  useCelebrationOnScreen();
  const numberStyle = useAnimatedStyle(() => {
    const t = landed.value;
    if (reduceMotion)
      return { opacity: t, transform: [{ rotate: `${String(newLevelStamp.turn)}deg` }] };
    const { from, press } = land;
    const rest = newLevelStamp.turn;
    if (t < press.at) {
      const u = landEase(t / press.at);
      return {
        opacity: Math.min(Math.max(u, 0), 1),
        transform: [
          { scale: from.scale + (press.scale - from.scale) * u },
          { rotate: `${String(from.turn + (rest - from.turn) * u)}deg` },
        ],
      };
    }
    const u = landEase((t - press.at) / (1 - press.at));
    return {
      opacity: 1,
      transform: [{ scale: press.scale + (1 - press.scale) * u }, { rotate: `${String(rest)}deg` }],
    };
  });

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View
        testID={testID}
        style={[
          styles.ground,
          {
            backgroundColor: tokens.colors.accent,
            paddingTop: Math.max(insets.top, gap(newLevelStamp.padding.top)),
            paddingBottom: Math.max(insets.bottom, gap(newLevelStamp.padding.bottom)),
          },
        ]}
      >
        <StampHalftone id={`${testID}-halftone`} />
        <Text
          {...roleTextSize('newLevelKicker')}
          {...voice}
          numberOfLines={1}
          style={[
            typeStyle('newLevelKicker', tokens),
            styles.kicker,
            { top: gap(newLevelStamp.kicker.top), color: tokens.colors.onAccent },
          ]}
        >
          {kicker}
        </Text>
        <ScrollView
          showsHorizontalScrollIndicator={false}
          testID={`${testID}-content`}
          style={styles.content}
          contentContainerStyle={styles.contentInner}
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          <Animated.View
            testID={`${testID}-number`}
            style={[{ marginTop: gap(newLevelStamp.numberTop) }, numberStyle]}
          >
            <Text
              {...roleTextSize('newLevelNumber')}
              style={[
                typeStyle('newLevelNumber', tokens),
                numberSize(fit, tokens),
                { color: tokens.colors.onAccent },
              ]}
            >
              {String(level)}
            </Text>
          </Animated.View>
          <Text
            {...roleTextSize('newLevelTitle')}
            {...voice}
            accessibilityRole="header"
            style={[
              typeStyle('newLevelTitle', tokens),
              styles.title,
              {
                marginTop: gap(newLevelStamp.titleTop) - capitalMarkRoom('newLevelTitle', tokens),
                color: tokens.colors.onAccent,
              },
            ]}
          >
            {title}
          </Text>
          <Text
            {...roleTextSize('newLevelLine')}
            {...voice}
            testID={`${testID}-line`}
            style={[
              typeStyle('newLevelLine', tokens),
              styles.line,
              { marginTop: gap(newLevelStamp.lineTop), color: tokens.colors.onAccent },
            ]}
          >
            {line}
          </Text>
          <View style={styles.spring} />
          {mascotShown && mascot !== undefined && (
            <View style={[styles.mascot, { marginBottom: gap(newLevelStamp.mascotBottom) }]}>
              {mascot(gap(newLevelStamp.mascotWidth))}
            </View>
          )}
        </ScrollView>
        <View style={styles.done}>
          <Button
            variant="onAccent"
            testID={`${testID}-done`}
            label={doneLabel}
            onPress={onClose}
          />
        </View>
      </View>
    </Modal>
  );
}

/** The number's type role drawn `fit` of its size, its capital mark kept in room. */
function numberSize(fit: number, tokens: Tokens) {
  const { size, lineHeight, letterSpacing } = typeRoles.newLevelNumber;
  const drawn = { fontSize: Math.round(size * fit), lineHeight: Math.round(lineHeight * fit) };
  const room = capitalMarkRoom('newLevelNumber', tokens, drawn);
  return {
    ...drawn,
    letterSpacing: letterSpacing * trackingScale('newLevelNumber', tokens) * fit,
    paddingTop: room,
    marginTop: -room,
  };
}

const styles = StyleSheet.create({
  ground: {
    flex: 1,
    paddingHorizontal: newLevelStamp.padding.horizontal,
    overflow: 'hidden',
  },
  kicker: {
    position: 'absolute',
    left: newLevelStamp.kicker.left,
    transformOrigin: 'left center',
    transform: [{ rotate: `${String(newLevelStamp.turn)}deg` }],
  },
  content: { flex: 1, overflow: 'visible' },
  contentInner: { flexGrow: 1, alignItems: 'center' },
  title: { textAlign: 'center' },
  line: { textAlign: 'center' },
  spring: { flex: 1 },
  mascot: { alignSelf: 'flex-start' },
  done: { alignSelf: 'stretch' },
});
