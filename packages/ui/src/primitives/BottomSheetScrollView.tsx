'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.
/* eslint-disable react-hooks/immutability -- the compiler's rules do not apply to a 'use no memo' module, as on the opt-out list of eslint.config.js */

import { useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  type ViewStyle,
} from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  useNativeGesture,
  usePanGesture,
  type NativeGestureConfig,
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
 *
 * The scroll is React Native's own under a native gesture: under the gesture
 * handler's `ScrollView` nothing in the body reaches the iOS accessibility
 * tree, so VoiceOver and the Maestro flows find none of it (#2532).
 */
export function SheetScrollView({
  testID,
  style,
  contentContainerStyle,
  topKey,
  onLayout,
  onContentSizeChange,
  children,
}: {
  testID?: string | undefined;
  /** When it changes, the content is back at its top, as a quiz's next question. */
  topKey?: string | number | undefined;
  style?: ViewStyle | undefined;
  contentContainerStyle?: ViewStyle | undefined;
  /** Told the scroll's own size, as the share sheet's preview needs to fit it. */
  onLayout?: ((event: LayoutChangeEvent) => void) | undefined;
  /** Told the content's size whenever it changes. */
  onContentSizeChange?: ((width: number, height: number) => void) | undefined;
  children: ReactNode;
}) {
  const sheet = useContext(SheetPullContext);
  const offset = useSharedValue(0);
  const scrolled = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    scrolled.current?.scrollTo({ y: 0, animated: false });
  }, [topKey]);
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
  const scrollConfig = useMemo(
    (): NativeGestureConfig => ({
      simultaneousWith: pan,
      disallowInterruption: true,
      shouldCancelWhenOutside: false,
    }),
    [pan],
  );
  const scroll = useNativeGesture(scrollConfig);
  return (
    // A Modal is its own native root, so the pull needs a root of its own.
    <GestureHandlerRootView style={[styles.scrollRoot, style]}>
      <GestureDetector gesture={pan}>
        <GestureDetector gesture={scroll}>
          <ScrollView
            ref={scrolled}
            testID={testID}
            showsVerticalScrollIndicator={false}
            showsHorizontalScrollIndicator={false}
            bounces={false}
            // A tap on a button under the keyboard, as a sheet's «Зберегти», acts at once.
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={16}
            onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
              offset.value = event.nativeEvent.contentOffset.y;
            }}
            contentContainerStyle={contentContainerStyle}
            onLayout={onLayout}
            onContentSizeChange={onContentSizeChange}
          >
            {children}
          </ScrollView>
        </GestureDetector>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  // A scroll body takes the content's height, up to what the sheet leaves it.
  scrollRoot: { flexGrow: 0, flexShrink: 1 },
});
