'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import { StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';

import { useOnFeedPhoto } from '../providers/FeedBackgroundProvider';
import { useTokens } from '../providers/TokensProvider';
import { swipeStampLayout, typeStyle, roleTextSize } from '../tokens';

/** A marked card's stamp on its bottom edge, raised where the card fills its page. */
export function SwipeMarksStamp({
  text,
  fill,
  concealed,
  motion,
  onHeight,
}: {
  text: string;
  fill: boolean;
  /** Self-check keeps the card closed: its reveal button stands under its tab bar. */
  concealed: boolean;
  /** The stamp's landing, from `useSwipeMarksStamp`. */
  motion: StyleProp<AnimatedStyle<StyleProp<ViewStyle>>>;
  /** The stamp's box height as laid out, which its tilt does not change. */
  onHeight: (height: number) => void;
}) {
  const tokens = useTokens();
  const { colors, radii } = tokens;
  const onPhoto = useOnFeedPhoto();
  return (
    <Animated.View
      pointerEvents="none"
      testID="swipe-stamp"
      onLayout={({ nativeEvent }) => {
        onHeight(nativeEvent.layout.height);
      }}
      style={[
        styles.stamp,
        fill && styles.stampRaised,
        fill && onPhoto && styles.stampOverPhoto,
        fill && concealed && styles.stampOverReveal,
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
  stampRaised: { bottom: swipeStampLayout.raised },
  stampOverPhoto: { bottom: swipeStampLayout.raisedOverPhoto },
  stampOverReveal: { bottom: swipeStampLayout.raisedOverReveal },
});
