import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * The room a scroll leaves at its end for Android's bar of three buttons, which stands over the
 * screen and hid part of the last row. 0 on iOS, whose thin home indicator hides no text.
 */
export function useSystemBarRoom(): number {
  const { bottom } = useSafeAreaInsets();
  return Platform.OS === 'android' ? bottom : 0;
}
