'use no memo';
// Reanimated code: the React Compiler skips this module.

import { Pressable, StyleSheet, type ViewStyle } from 'react-native';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';

import { scrim } from '../tokens';

/** The dim behind a sheet that can close, which a tap closes; a sheet without `onClose` dims nothing. */
export function BottomSheetScrim({
  onClose,
  testID,
  scrimStyle,
}: {
  onClose: (() => void) | undefined;
  testID: string | undefined;
  scrimStyle: AnimatedStyle<ViewStyle>;
}) {
  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: onClose === undefined ? 'transparent' : scrim },
        scrimStyle,
      ]}
    >
      {/* The scrim is no control for VoiceOver: the sheet closes with «Готово». */}
      <Pressable
        accessible={false}
        onPress={onClose}
        style={StyleSheet.absoluteFill}
        testID={testID === undefined ? undefined : `${testID}-scrim`}
      />
    </Animated.View>
  );
}
