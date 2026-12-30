import { useEffect, useRef } from 'react';
import { Keyboard, Platform, type LayoutChangeEvent } from 'react-native';

/**
 * Keeps the field typed in on screen in a sheet whose content scrolls: asks
 * `toField` to scroll to it once the keyboard is up or down again, while the
 * sheet is `visible`. On Android the sheet moves only after the keyboard has
 * (`useBottomSheetKeyboard`), so a scroll then ends short of the field; there
 * the scroll's `onLayout`, which this gives, asks again at each new height.
 */
export function useFieldOverKeyboard(
  visible: boolean,
  toField: () => void,
): (event: LayoutChangeEvent) => void {
  const latest = useRef(toField);
  useEffect(() => {
    latest.current = toField;
  }, [toField]);
  /** Whether the keyboard has moved over this opening of the sheet. */
  const moved = useRef(false);
  const height = useRef<number>(undefined);
  useEffect(() => {
    if (!visible) return undefined;
    const settle = () => {
      moved.current = true;
      latest.current();
    };
    const listeners = [
      Keyboard.addListener('keyboardDidShow', settle),
      Keyboard.addListener('keyboardDidHide', settle),
    ];
    return () => {
      moved.current = false;
      for (const listener of listeners) listener.remove();
    };
  }, [visible]);
  return ({ nativeEvent }) => {
    const before = height.current;
    height.current = nativeEvent.layout.height;
    if (Platform.OS === 'android' && moved.current && height.current !== before) latest.current();
  };
}
