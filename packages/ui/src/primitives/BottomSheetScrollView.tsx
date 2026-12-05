'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.
/* eslint-disable react-hooks/immutability -- the compiler's rules do not apply to a 'use no memo' module, as on the opt-out list of eslint.config.js */

import { useContext, useMemo, type ReactNode } from 'react';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  StyleSheet,
  type ViewStyle,
} from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  ScrollView,
  usePanGesture,
  type PanGestureConfig,
} from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';

import { SheetPullContext } from './BottomSheetPull';

/** How far a finger moves down before a pull on the body takes the sheet, or sideways before it gives up. */
const PULL_START = 10;
const PULL_SIDEWAYS = 20;

/**
 * The scrolling body of a `BottomSheet`. A pull down that starts while its
 * content is at the top drags the sheet as its top strip does, and closes it
 * past the same distance or flick (owner checks 30.11); a pull that starts
 * lower scrolls the content alone. The content never bounces past its ends.
 * A sideways drag, as on a range picker in it, stays its own.
 */
export function SheetScrollView({
  testID,
  style,
  contentContainerStyle,
  children,
}: {
  testID?: string | undefined;
  style?: ViewStyle | undefined;
  contentContainerStyle?: ViewStyle | undefined;
  children: ReactNode;
}) {
  const sheet = useContext(SheetPullContext);
  const offset = useSharedValue(0);
  /** Whether the pull under way started with the content at its top, and so moves the sheet. */
  const pulling = useSharedValue(false);
  const config = useMemo(
    (): PanGestureConfig => ({
      enabled: sheet !== undefined,
      activeOffsetY: PULL_START,
      failOffsetX: [-PULL_SIDEWAYS, PULL_SIDEWAYS],
      onActivate: () => {
        'worklet';
        pulling.value = offset.value <= 0;
      },
      onUpdate: ({ translationY }) => {
        'worklet';
        if (pulling.value) sheet?.follow(translationY);
      },
      onDeactivate: ({ translationY, velocityY }) => {
        'worklet';
        if (pulling.value) sheet?.release(translationY, velocityY);
        pulling.value = false;
      },
      testID: testID === undefined ? undefined : `${testID}-pull`,
    }),
    [sheet, offset, pulling, testID],
  );
  const pan = usePanGesture(config);
  return (
    // A Modal is its own native root, so the pull needs a root of its own.
    <GestureHandlerRootView style={[styles.scrollRoot, style]}>
      <GestureDetector gesture={pan}>
        <ScrollView
          testID={testID}
          simultaneousWith={pan}
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          bounces={false}
          scrollEventThrottle={16}
          onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
            offset.value = event.nativeEvent.contentOffset.y;
          }}
          contentContainerStyle={contentContainerStyle}
        >
          {children}
        </ScrollView>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  // A scroll body takes the content's height, up to what the sheet leaves it.
  scrollRoot: { flexGrow: 0, flexShrink: 1 },
});
