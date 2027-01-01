import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * The room an Android screen's scroll leaves under its content while the
 * keyboard is up. iOS makes it itself (`automaticallyAdjustKeyboardInsets`),
 * so there it is always 0. Android draws the window edge to edge and never
 * resizes it for the keyboard, so what stood under the keyboard could not be
 * scrolled out. The height is over the system bar, whose own room the screen
 * keeps already.
 */
export function useKeyboardRoom(): number {
  const [room, setRoom] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const listeners = [
      Keyboard.addListener('keyboardDidShow', ({ endCoordinates }) => {
        setRoom(endCoordinates.height);
      }),
      Keyboard.addListener('keyboardDidHide', () => {
        setRoom(0);
      }),
    ];
    return () => {
      for (const listener of listeners) listener.remove();
    };
  }, []);
  return room;
}
