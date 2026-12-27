'use no memo';
// Reanimated code: the React Compiler skips this module.

import { Pressable, StyleSheet, type ViewStyle } from 'react-native';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';

import { scrim } from '../tokens';

/**
 * The dim behind a sheet that can close, which a tap closes; a sheet without `onClose` dims
 * nothing. Until the sheet is `ready` to come in it takes no tap: a second tap on the button that
 * opened the sheet would close it unseen.
 */
export function BottomSheetScrim({
  onClose,
  ready,
  testID,
  scrimStyle,
}: {
  onClose: (() => void) | undefined;
  ready: boolean;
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
        disabled={!ready}
        onPress={onClose}
        style={StyleSheet.absoluteFill}
        testID={testID === undefined ? undefined : `${testID}-scrim`}
      />
    </Animated.View>
  );
}
