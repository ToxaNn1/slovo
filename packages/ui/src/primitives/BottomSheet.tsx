'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useRef, type ReactNode } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { space } from '../tokens';
import { useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { BottomSheetPanel, type SheetTone, type SheetTop } from './BottomSheetPanel';
import { SheetPullContext } from './BottomSheetPull';
import { BottomSheetScrim } from './BottomSheetScrim';
import { ButtonsInSheet } from './Button';
import { useCountedOnScreen } from './sheets-on-screen';
import { useBottomSheetDrag } from './use-bottom-sheet-drag';
import { useBottomSheetRoute } from './use-bottom-sheet-route';
import { useBottomSheetSlide } from './use-bottom-sheet-slide';

export type { SheetTone, SheetTop } from './BottomSheetPanel';
export { SheetScrollView } from './BottomSheetScrollView';

/**
 * A bottom sheet of the design over a scrim: a top edge that slants up to the
 * right, and a slide up that rises a little past its place (with Reduce Motion
 * a fade). A tap on the scrim or its top strip, a downward drag or flick on that strip or
 * on a `SheetScrollView` body at its top, and VoiceOver's escape gesture ask `onClose`; the sheet leaves when `visible`
 * turns false. A content of several steps takes `onBack`: Android's back and the escape gesture
 * ask it in place of `onClose`, to go a step back. Without `onClose` only its content closes it: its top takes no
 * drag, and no scrim dims the screen, which takes no taps meanwhile. The sheet
 * is drawn in its `tone`: the Theme's `surface` or `surfaceSunken`, its `ink` with the content in
 * the other colour scheme, or its `accent` with the content in the light one,
 * as the design draws ink on red. It belongs to the route it opened on
 * (`RouteProvider`): when another route comes on screen it asks `onClose`, and
 * without `onClose` it leaves until its route is back. The
 * `onDismissed` runs once the sheet has slid away and its Modal is off the
 * screen (on iOS once the Modal says so), for what must wait until no modal is
 * on screen: another modal asked for earlier is not presented, or is dismissed
 * with it. A sheet whose content draws itself in steps comes in only once it is
 * `ready`, so the first frames of its slide show it whole and are not dropped. The
 * content is mounted only while the sheet is open, so its state starts fresh
 * each time. It rises above the keyboard and grows no taller than the screen
 * allows, so a long content should scroll; with `full` it always is that tall.
 */
export function BottomSheet({
  visible,
  ready = true,
  onClose,
  onBack = onClose,
  onDismissed,
  children,
  testID,
  tone = 'surface',
  top = 'slant',
  full = false,
}: {
  visible: boolean;
  ready?: boolean;
  onClose?: () => void;
  onBack?: (() => void) | undefined;
  onDismissed?: (() => void) | undefined;
  children: ReactNode;
  testID?: string | undefined;
  tone?: SheetTone;
  top?: SheetTop;
  full?: boolean;
}) {
  const shown = useBottomSheetRoute(visible, onClose);
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const { colors } = useTokens();
  const slide = useBottomSheetSlide({ shown, ready, reduceMotion, onDismissed });
  useCountedOnScreen({ shown, mounted: slide.mounted !== false, scrim: onClose !== undefined });
  /** The content the sheet showed while open, drawn as it is to the end of its slide away. */
  const lastShown = useRef(children);
  if (shown) lastShown.current = children;
  const { pull, strip } = useBottomSheetDrag({
    onClose,
    shown,
    reduceMotion,
    drag: slide.drag,
    flick: slide.flick,
    testID,
  });

  if (slide.mounted === false) return null;
  if (slide.mounted === 'leaving') {
    return (
      <Modal
        transparent
        visible={false}
        animationType="none"
        onDismiss={slide.onModalDismiss}
        supportedOrientations={['portrait']}
        statusBarTranslucent
        navigationBarTranslucent
      />
    );
  }
  return (
    <Modal
      transparent
      animationType="none"
      onRequestClose={(shown ? onBack : undefined) ?? (() => undefined)}
      supportedOrientations={['portrait']}
      // Android draws the sheet edge to edge, under the status and the navigation bars, as iOS does.
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View
        style={[styles.root, !shown && styles.leaving]}
        testID={testID}
        onLayout={({ nativeEvent }) => {
          slide.onWindowHeight(nativeEvent.layout.height);
        }}
      >
        <BottomSheetScrim
          onClose={onClose}
          ready={ready}
          testID={testID}
          scrimStyle={slide.scrimStyle}
        />
        <Animated.View
          testID={testID === undefined ? undefined : `${testID}-room`}
          style={[styles.avoiding, { paddingTop: insets.top + space[2] }, slide.roomStyle]}
        >
          <BottomSheetPanel
            onClose={onClose}
            onBack={onBack}
            testID={testID}
            onPlace={slide.onPlace}
            sheetStyle={slide.sheetStyle}
            strip={strip}
            tone={tone}
            top={top}
            full={full}
          >
            <SheetPullContext value={pull}>
              <ButtonsInSheet>{shown ? children : lastShown.current}</ButtonsInSheet>
            </SheetPullContext>
          </BottomSheetPanel>
        </Animated.View>
        <Animated.View
          testID={testID === undefined ? undefined : `${testID}-under`}
          style={[styles.under, { backgroundColor: colors[tone] }, slide.underStyle]}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  // A sheet sliding away takes no taps.
  leaving: { pointerEvents: 'none' },
  // Over the scrim, which takes the taps beside the sheet.
  avoiding: { flex: 1, justifyContent: 'flex-end', pointerEvents: 'box-none' },
  // From the sheet's bottom edge to the screen's, behind the keyboard.
  under: { position: 'absolute', left: 0, right: 0, bottom: 0, pointerEvents: 'none' },
});
