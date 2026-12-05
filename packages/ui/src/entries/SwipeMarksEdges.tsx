'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path, Polygon } from 'react-native-svg';

import { Wedge } from '../primitives/Wedge';
import { useTokens } from '../providers/TokensProvider';
import { swipeEdgeLayout, typeStyle, wedges, roleTextSize } from '../tokens';
import { demoEdge, type SwipeDemo } from './swipe-demo';

/** The check mark's points on its 26 × 22 box. */
const checkPoints = wedges.check.map(([x, y]) => `${String(x * 26)},${String(y * 22)}`).join(' ');

/**
 * The mark's wedges at the card's edges, the card's own, so they move and tilt
 * with it, cut at its edges. Each slides in from its edge as the drag nears the
 * threshold, fully in at it; under Reduce Motion it only fades.
 */
export function SwipeMarksEdges({
  drag,
  markDistance,
  demo,
  reduceMotion,
  labels,
}: {
  drag: SharedValue<number>;
  markDistance: SharedValue<number>;
  demo: SwipeDemo | undefined;
  reduceMotion: boolean;
  labels: { known: string; unknown: string };
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  /** The wedges' widths, which they slide by to come in from beyond the card's edges. */
  const knownWidth = useSharedValue(0);
  const unknownWidth = useSharedValue(0);

  const knownEdgeStyle = useAnimatedStyle(() => {
    if (demo !== undefined) {
      const { opacity, shift } = demoEdge(demo.value, 'known');
      return { opacity, transform: [{ translateX: shift * knownWidth.value }] };
    }
    const progress = Math.min(1, Math.max(0, drag.value) / markDistance.value);
    return {
      opacity: progress,
      transform: [{ translateX: reduceMotion ? 0 : (progress - 1) * knownWidth.value }],
    };
  });
  const unknownEdgeStyle = useAnimatedStyle(() => {
    if (demo !== undefined) {
      const { opacity, shift } = demoEdge(demo.value, 'unknown');
      return { opacity, transform: [{ translateX: shift * unknownWidth.value }] };
    }
    const progress = Math.min(1, Math.max(0, -drag.value) / markDistance.value);
    return {
      opacity: progress,
      transform: [{ translateX: reduceMotion ? 0 : (1 - progress) * unknownWidth.value }],
    };
  });

  const edgeText = typeStyle('swipeEdge', tokens);

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={styles.edges}
    >
      <Animated.View
        testID="swipe-edge-known"
        onLayout={({ nativeEvent }) => {
          knownWidth.value = nativeEvent.layout.width;
        }}
        style={[styles.edge, styles.edgeKnown, knownEdgeStyle]}
      >
        {/* The wedge fills a view laid out over the label's box: an Svg sized in % by itself draws short on iOS. */}
        <View style={StyleSheet.absoluteFill}>
          <Wedge points={wedges.swipeKnown} color={colors.ink} width="100%" height="100%" />
        </View>
        <Svg
          width={swipeEdgeLayout.check.width}
          height={swipeEdgeLayout.check.height}
          viewBox="0 0 26 22"
        >
          <Polygon points={checkPoints} fill={colors.accent} />
        </Svg>
        <Text {...roleTextSize('swipeEdge')} style={[edgeText, { color: colors.background }]}>
          {labels.known}
        </Text>
      </Animated.View>
      <Animated.View
        testID="swipe-edge-unknown"
        onLayout={({ nativeEvent }) => {
          unknownWidth.value = nativeEvent.layout.width;
        }}
        style={[styles.edge, styles.edgeUnknown, unknownEdgeStyle]}
      >
        {/* The board's 4-point ink inset: an ink wedge under a light one cut 4 points smaller. */}
        <View style={StyleSheet.absoluteFill}>
          <Wedge points={wedges.swipeUnknown} color={colors.ink} width="100%" height="100%" />
        </View>
        <View style={styles.inset}>
          <Wedge
            points={wedges.swipeUnknown}
            color={colors.background}
            width="100%"
            height="100%"
          />
        </View>
        <Text {...roleTextSize('swipeEdge')} style={[edgeText, { color: colors.ink }]}>
          {labels.unknown}
        </Text>
        <Svg
          width={swipeEdgeLayout.bookmark.width}
          height={swipeEdgeLayout.bookmark.height}
          viewBox="0 0 24 24"
        >
          <Path d="M6 3h12v18l-6-4.5L6 21z" fill={colors.ink} />
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  edges: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  edge: {
    position: 'absolute',
    top: swipeEdgeLayout.top,
    flexDirection: 'row',
    alignItems: 'center',
    gap: swipeEdgeLayout.gap,
    paddingVertical: swipeEdgeLayout.paddingVertical,
  },
  // The ink wedge at the left edge, which a swipe right uncovers.
  edgeKnown: {
    left: 0,
    paddingLeft: swipeEdgeLayout.paddingEdge,
    paddingRight: swipeEdgeLayout.paddingInner,
  },
  // The light inset wedge at the right edge, which a swipe left uncovers.
  edgeUnknown: {
    right: 0,
    paddingLeft: swipeEdgeLayout.paddingInner,
    paddingRight: swipeEdgeLayout.paddingEdge,
  },
  inset: { position: 'absolute', inset: swipeEdgeLayout.inset },
});
