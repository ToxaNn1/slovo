'use no memo';

import type { ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useEdition } from '../providers/EditionProvider';
import { useTapped } from '../providers/TapsProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import {
  actionTile,
  disabledOpacity,
  motion,
  offsetShadow,
  pressedFade,
  withAlpha,
} from '../tokens';

/**
 * A press's timings, built once rather than on every press (27.11 pass):
 * the sink, and the fade under Reduce Motion.
 */
const SINK = {
  duration: motion.press.duration,
  easing: Easing.bezier(...motion.press.easing),
  reduceMotion: ReduceMotion.Never,
};
const FADE = {
  duration: motion.reduceMotion.duration,
  easing: Easing.bezier(...motion.reduceMotion.easing),
  reduceMotion: ReduceMotion.Never,
};

/**
 * What a tile's face is: the cream `tile` with its `tileEdge`, the red
 * `accent` with its `accentEdge`, the ink of both Themes for a tile on red,
 * the Theme's own `inverse` ink on a dark edge, as a filed tile of the
 * action row, or `none`, a face with no fill and no edge.
 */
export type TileTone = 'tile' | 'accent' | 'ink' | 'cream' | 'inverse' | 'none';

/**
 * The pressed tile, the design's base of every button and letter tile: a
 * face over a hard offset edge (`offsetShadow`). A press moves the face
 * down and leaves a thin edge, on the UI thread; under Reduce Motion the
 * face stays and fades instead, as does a face with no edge. Disabled, it
 * is dimmed and takes no press; inert, as an answered tile, it takes no
 * press but keeps its look, and VoiceOver does not read it as dimmed. A
 * `key` stands on a shallower edge, as a key of an on-screen keyboard, an
 * `action` tile of the action row on one between the two, and a `card` on a deeper one. Its face carries the test ID
 * `${testID}-face`. An `onLongPress` stays on a disabled tile, which still
 * takes no tap.
 */
export function PressedTile({
  tone = 'tile',
  depth = 'tile',
  radius,
  onPress,
  onLongPress,
  disabled = false,
  inert = false,
  accessibilityLabel,
  accessibilityLanguage,
  accessibilityHint,
  accessibilityState,
  faceStyle,
  hitSlop,
  testID,
  children,
}: {
  tone?: TileTone;
  /** How deep its edge is: a tile's, an action row tile's, a keyboard key's shallowest one or a big card's deeper one. */
  depth?: 'tile' | 'action' | 'key' | 'card';
  /** The face's corner radius; `radii.tile` when left out. */
  radius?: number;
  onPress: (event: GestureResponderEvent) => void;
  /** What a long press does, a disabled tile's too. */
  onLongPress?: (() => void) | undefined;
  disabled?: boolean;
  /** Whether it takes no press while it keeps its look, as an answered tile. */
  inert?: boolean;
  accessibilityLabel?: string;
  /** The language VoiceOver reads the label in; the Edition's when left out. */
  accessibilityLanguage?: string;
  accessibilityHint?: string | undefined;
  accessibilityState?: { busy?: boolean; selected?: boolean | undefined; disabled?: boolean };
  /** The face's own layout: its height, padding and content alignment. */
  faceStyle?: StyleProp<ViewStyle>;
  /** How far past its edges a tap still counts, for a tile narrower than the touch target. */
  hitSlop?: { left?: number; right?: number; top?: number; bottom?: number };
  testID?: string | undefined;
  children: ReactNode;
}) {
  const { colors, radii } = useTokens();
  const { voice } = useEdition();
  const { ink: keyInk, background: cream } = useSchemeColors('light');
  const reduceMotion = useReduceMotion();
  const tap = useTapped(testID, onPress);
  const pressed = useSharedValue(0);
  const sinks = tone !== 'none' && !reduceMotion;
  const look = {
    tile: { face: colors.tile, edge: colors.tileEdge },
    accent: { face: colors.accent, edge: colors.accentEdge },
    ink: { face: keyInk, edge: withAlpha(keyInk, 0.45) },
    cream: { face: cream, edge: withAlpha(keyInk, 0.45) },
    inverse: { face: colors.ink, edge: actionTile.inverseEdge },
    none: { face: 'transparent', edge: 'transparent' },
  }[tone];
  const edge = {
    tile: { depth: offsetShadow.rest.depth, translateY: offsetShadow.pressed.translateY },
    action: actionTile.edge,
    key: offsetShadow.key,
    card: offsetShadow.card,
  }[depth];
  const press = (to: number) => {
    pressed.value = withTiming(to, sinks ? SINK : FADE);
  };
  const faceMotion = useAnimatedStyle(() =>
    sinks
      ? { opacity: 1, transform: [{ translateY: pressed.value * edge.translateY }] }
      : { opacity: 1 - pressed.value * (1 - pressedFade), transform: [{ translateY: 0 }] },
  );
  const shape = { borderRadius: radius ?? radii.tile };
  // Pressable writes its own `disabled` over the state VoiceOver reads, so
  // it gets the one VoiceOver should hear; an inert tile only stops touches.
  const unavailable = disabled || (accessibilityState?.disabled ?? false);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityLanguage={accessibilityLanguage ?? voice.accessibilityLanguage}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ ...accessibilityState, disabled: unavailable }}
      // A tile that takes a long press leaves its touches on and VoiceOver its disabled state.
      disabled={onLongPress === undefined ? unavailable : undefined}
      hitSlop={hitSlop}
      pointerEvents={inert ? 'none' : 'auto'}
      onPress={unavailable ? undefined : tap}
      onLongPress={onLongPress}
      onPressIn={() => {
        press(1);
      }}
      onPressOut={() => {
        press(0);
      }}
      style={[{ paddingBottom: edge.depth }, disabled && styles.disabled]}
    >
      {/* Kept as a view of its own: Android drops a clear one and, once the tone gives it
          a colour, brings it back without its corners. */}
      <View
        collapsable={false}
        style={[styles.edge, shape, { top: edge.depth, backgroundColor: look.edge }]}
      />
      <Animated.View
        testID={testID === undefined ? undefined : `${testID}-face`}
        style={[shape, { backgroundColor: look.face }, faceStyle, faceMotion]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  edge: { position: 'absolute', right: 0, bottom: 0, left: 0 },
  disabled: { opacity: disabledOpacity },
});
