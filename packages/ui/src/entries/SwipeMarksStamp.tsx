'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import { StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';

import { useTokens } from '../providers/TokensProvider';
import { swipeStampLayout, typeStyle, roleTextSize } from '../tokens';
import { useStampRoom } from './stamp-cover';

/** A marked card's stamp on its bottom edge, raised where the card fills its page. */
export function SwipeMarksStamp({
  text,
  fill,
  motion,
  onHeight,
}: {
  text: string;
  fill: boolean;
  /** The stamp's landing, from `useSwipeMarksStamp`. */
  motion: StyleProp<AnimatedStyle<StyleProp<ViewStyle>>>;
  /** The stamp's box height as laid out, which its tilt does not change. */
  onHeight: (height: number) => void;
}) {
  const tokens = useTokens();
  const { colors, radii } = tokens;
  // `raised` counts the room under the card in.
  const raised = swipeStampLayout.raised - swipeStampLayout.room + useStampRoom();
  return (
    <Animated.View
      pointerEvents="none"
      testID="swipe-stamp"
      onLayout={({ nativeEvent }) => {
        onHeight(nativeEvent.layout.height);
      }}
      style={[
        styles.stamp,
        fill && { bottom: raised },
        {
          borderColor: colors.ink,
          backgroundColor: colors.surface,
          borderRadius: radii.chip,
        },
        motion,
      ]}
    >
      <Text
        {...roleTextSize('swipeStamp')}
        style={[typeStyle('swipeStamp', tokens), { color: colors.ink }]}
      >
        {text}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  stamp: {
    position: 'absolute',
    right: swipeStampLayout.right,
    bottom: swipeStampLayout.bottom,
    borderWidth: swipeStampLayout.border,
    paddingVertical: swipeStampLayout.paddingVertical,
    paddingHorizontal: swipeStampLayout.paddingHorizontal,
  },
});
