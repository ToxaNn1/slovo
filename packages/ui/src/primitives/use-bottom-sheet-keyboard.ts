'use no memo';
// Reanimated code: the React Compiler skips this module.
/* eslint-disable react-hooks/immutability, react-hooks/refs -- the compiler's rules do not apply to a 'use no memo' module, as on the opt-out list of eslint.config.js */

import { useEffect, useRef } from 'react';
import { Keyboard, Platform, useWindowDimensions, type KeyboardEvent } from 'react-native';
import { useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { KEYBOARD } from './BottomSheetMotion';

/**
 * The room the keyboard takes at the bottom of an open sheet, moving with it.
 * React Native's `KeyboardAvoidingView` gives that room back in one frame as
 * the keyboard hides, which dropped a sheet closed while typing (27.12); here
 * every frame is laid out on the UI thread, so nothing is a frame behind.
 * Android does not resize the sheet's window, which is drawn edge to edge, so
 * the room is made there too; its keyboard says it has moved only once it has,
 * and the window's own height counts, as the app's may leave out the system bars.
 * A sheet that fades away under
 * Reduce Motion keeps the room, so it fades where it is, and gives it back if
 * it is opened again before it is gone.
 */
export function useBottomSheetKeyboard({
  mounted,
  shown,
  reduceMotion,
}: {
  mounted: boolean;
  shown: boolean;
  reduceMotion: boolean;
}): {
  readonly room: SharedValue<number>;
  readonly onWindowHeight: (height: number) => void;
} {
  const { height: windowHeight } = useWindowDimensions();
  const room = useSharedValue(0);
  const now = useRef({ shown, reduceMotion, windowHeight });
  now.current = { shown, reduceMotion, windowHeight };
  /** Whether the keyboard has left a room the fading sheet still keeps. */
  const kept = useRef(false);
  /** How tall the sheet's own window was laid out on Android, once it was. */
  const sheetWindow = useRef<number>(undefined);

  useEffect(() => {
    if (!mounted) return;
    room.value = 0;
    kept.current = false;
    const move = (to: number, { duration }: KeyboardEvent) => {
      kept.current = false;
      room.value = withTiming(to, { ...KEYBOARD, duration: duration || KEYBOARD.duration });
    };
    const [showing, hiding] =
      Platform.OS === 'android'
        ? (['keyboardDidShow', 'keyboardDidHide'] as const)
        : (['keyboardWillShow', 'keyboardWillHide'] as const);
    const shows = Keyboard.addListener(showing, (event) => {
      // iOS says 0 for a keyboard that cross-fades in (its setting beside Reduce Motion).
      const top = event.endCoordinates.screenY;
      const height = sheetWindow.current ?? now.current.windowHeight;
      move(top === 0 ? 0 : Math.max(height - top, 0), event);
    });
    const hides = Keyboard.addListener(hiding, (event) => {
      if (now.current.shown || !now.current.reduceMotion) move(0, event);
      else kept.current = true;
    });
    return () => {
      shows.remove();
      hides.remove();
    };
  }, [mounted, room]);

  useEffect(() => {
    if (!shown || !kept.current) return;
    kept.current = false;
    room.value = 0;
  }, [shown, room]);

  const onWindowHeight = (height: number) => {
    if (Platform.OS === 'android') sheetWindow.current = height;
  };
  return { room, onWindowHeight };
}
