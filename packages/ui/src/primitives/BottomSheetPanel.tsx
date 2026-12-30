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

import { sheetGrabber, sheetLayout, space, type Wedge as WedgePoints } from '../tokens';
import { InvertedTokens, SchemeTokens, useTokens } from '../providers/TokensProvider';
import type { SheetPlace } from './use-bottom-sheet-slide';
import { Wedge } from './Wedge';

/** The colour role a sheet is drawn on. */
export type SheetTone = 'surface' | 'surfaceSunken' | 'ink' | 'accent';

/**
 * The top of a sheet: the slant of most sheets, or the round top with a
 * grabber of the action menus (boards 03 and 04, «Меню «⋯»», «Меню «Не показувати»»).
 */
export type SheetTop = 'slant' | 'grabber';

/** The slant over the sheet's top: the left edge lower than the right. */
const SLANT: WedgePoints = [
  [0, 1],
  [1, 0],
  [1, 1],
];

/** The sheet itself, in the tokens in effect where it is drawn, with the strip that drags it away when it can be. */
export function BottomSheetPanel({
  onClose,
  onBack,
  testID,
  onPlace,
  sheetStyle,
  strip,
  tone,
  top,
  full,
  children,
}: {
  onClose: (() => void) | undefined;
  /** What VoiceOver's escape gesture asks. */
  onBack: (() => void) | undefined;
  testID: string | undefined;
  onPlace: (place: SheetPlace) => void;
  sheetStyle: AnimatedStyle<ViewStyle>;
  strip: ComposedGesture;
  tone: SheetTone;
  top: SheetTop;
  full: boolean;
  children: ReactNode;
}) {
  const { colors, colorScheme } = useTokens();
  const fill = colors[tone];
  const insets = useSafeAreaInsets();
  return (
    <Animated.View
      accessibilityViewIsModal
      onAccessibilityEscape={onBack}
      testID={testID === undefined ? undefined : `${testID}-panel`}
      onLayout={({ nativeEvent }) => {
        onPlace(nativeEvent.layout);
      }}
      style={[
        styles.sheet,
        top === 'grabber' && styles.roundSheet,
        full && styles.fullSheet,
        // The last control stays inside the safe area, clear of the home indicator: the inset
        // less its padding left a pinned button touching the edge (#2257).
        { paddingBottom: Math.max(insets.bottom, space[4]) },
        sheetStyle,
      ]}
    >
      {top === 'slant' ? (
        <View style={styles.slant}>
          <Wedge points={SLANT} color={fill} width="100%" height={sheetLayout.slant} />
        </View>
      ) : null}
      <View
        style={[styles.body, top === 'grabber' && styles.roundBody, { backgroundColor: fill }]}
        testID={testID === undefined ? undefined : `${testID}-fill`}
      />
      {top === 'grabber' ? (
        <View
          testID={testID === undefined ? undefined : `${testID}-grabber`}
          style={[
            styles.grabber,
            { backgroundColor: colorScheme === 'light' ? colors.tileEdge : colors.muted },
          ]}
        />
      ) : null}
      {tone === 'ink' ? (
        <InvertedTokens>{children}</InvertedTokens>
      ) : tone === 'accent' ? (
        <SchemeTokens colorScheme="light">{children}</SchemeTokens>
      ) : (
        children
      )}
      {onClose === undefined ? null : (
        // A Modal is its own native root, so the gestures need a root of their own; a local one keeps the rest of the sheet out of the gesture system.
        <GestureHandlerRootView
          style={[styles.dragStrip, top === 'grabber' && styles.roundDragStrip]}
        >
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
  // The round top of the action menus, from the design: 10 above the grabber, 28 round.
  roundSheet: { paddingTop: sheetGrabber.top },
  fullSheet: { height: '100%' },
  roundBody: {
    top: 0,
    borderTopLeftRadius: sheetGrabber.radius,
    borderTopRightRadius: sheetGrabber.radius,
  },
  grabber: {
    alignSelf: 'center',
    width: sheetGrabber.width,
    height: sheetGrabber.height,
    borderRadius: sheetGrabber.height / 2,
  },
  roundDragStrip: { height: sheetGrabber.top + sheetGrabber.height + sheetLayout.gap },
});
