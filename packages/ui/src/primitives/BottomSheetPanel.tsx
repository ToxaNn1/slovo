'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import { type ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  type ComposedGesture,
} from 'react-native-gesture-handler';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { sheetLayout, space, type Wedge as WedgePoints } from '../tokens';
import { InvertedTokens, SchemeTokens, useTokens } from '../providers/TokensProvider';
import { Wedge } from './Wedge';

/** The colour role a sheet is drawn on. */
export type SheetTone = 'surface' | 'ink' | 'accent';

/** The slant over the sheet's top: the left edge lower than the right. */
const SLANT: WedgePoints = [
  [0, 1],
  [1, 0],
  [1, 1],
];

/** The sheet itself, in the tokens in effect where it is drawn, with the strip that drags it away when it can be. */
export function BottomSheetPanel({
  onClose,
  testID,
  onHeight,
  sheetStyle,
  strip,
  tone,
  children,
}: {
  onClose: (() => void) | undefined;
  testID: string | undefined;
  onHeight: (height: number) => void;
  sheetStyle: AnimatedStyle<ViewStyle>;
  strip: ComposedGesture;
  tone: SheetTone;
  children: ReactNode;
}) {
  const { colors } = useTokens();
  const fill = colors[tone];
  const insets = useSafeAreaInsets();
  return (
    <Animated.View
      accessibilityViewIsModal
      onAccessibilityEscape={onClose}
      testID={testID === undefined ? undefined : `${testID}-panel`}
      onLayout={({ nativeEvent }) => {
        onHeight(nativeEvent.layout.height);
      }}
      style={[
        styles.sheet,
        // The last control stays inside the safe area, clear of the home indicator: the inset
        // less its padding left a pinned button touching the edge (#2257).
        { paddingBottom: Math.max(insets.bottom, space[4]) },
        sheetStyle,
      ]}
    >
      <View style={styles.slant}>
        <Wedge points={SLANT} color={fill} width="100%" height={sheetLayout.slant} />
      </View>
      <View
        style={[styles.body, { backgroundColor: fill }]}
        testID={testID === undefined ? undefined : `${testID}-fill`}
      />
      {tone === 'ink' ? (
        <InvertedTokens>{children}</InvertedTokens>
      ) : tone === 'accent' ? (
        <SchemeTokens colorScheme="light">{children}</SchemeTokens>
      ) : (
        children
      )}
      {onClose === undefined ? null : (
        // A Modal is its own native root, so the gestures need a root of their own; a local one keeps the rest of the sheet out of the gesture system.
        <GestureHandlerRootView style={styles.dragStrip}>
          <GestureDetector gesture={strip}>
            <View
              style={styles.fill}
              testID={testID === undefined ? undefined : `${testID}-drag-strip`}
            />
          </GestureDetector>
        </GestureHandlerRootView>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    maxHeight: '100%',
    // A little air between the slanted top and the title (owner 16.11).
    paddingTop: sheetLayout.slant + space[2],
    paddingHorizontal: space[5],
    gap: sheetLayout.gap,
  },
  // Edge to edge: an absolute child's percentage width counts without the sheet's side padding.
  slant: { position: 'absolute', top: 0, left: 0, right: 0, height: sheetLayout.slant },
  body: { position: 'absolute', top: sheetLayout.slant, left: 0, right: 0, bottom: 0 },
  // The slanted top, above the content, takes the drag and the tap.
  dragStrip: { position: 'absolute', top: 0, left: 0, right: 0, height: sheetLayout.slant },
  fill: { flex: 1 },
});
