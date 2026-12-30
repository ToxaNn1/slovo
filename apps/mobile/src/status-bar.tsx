import { useScrimOnScreen } from '@slovo/ui';
import { useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Platform } from 'react-native';

import { useStatusBarStyleInEffect } from './settings/settings';

type TextStyle = 'light' | 'dark';

/**
 * The status bar's text as a stack's screen option, on iOS, which asks the
 * screen in view. On Android no screen names one: once any has,
 * react-native-screens gives light text to every screen that names none, as a
 * tab's own screen, the Feed, cannot, and it was unreadable on the light Theme.
 * There `AppStatusBar` and the `StatusBarOver` of a screen set it instead.
 */
export function stackStatusBar(style: TextStyle): { readonly statusBarStyle?: TextStyle } {
  return Platform.OS === 'android' ? {} : { statusBarStyle: style };
}

/** The status bar of the whole app: the text of the Theme in effect, on Android light over a sheet's scrim. */
export function AppStatusBar() {
  const theme = useStatusBarStyleInEffect();
  const scrim = useScrimOnScreen();
  return <StatusBar style={Platform.OS === 'android' && scrim ? 'light' : theme} />;
}

/**
 * On Android, the status bar over a ground of its own rather than the Theme's:
 * `style` for as long as this is drawn. iOS takes it from the stack.
 */
export function StatusBarOver({ style }: { style: TextStyle }) {
  const scrim = useScrimOnScreen();
  if (Platform.OS !== 'android') return null;
  return <StatusBar style={scrim ? 'light' : style} />;
}

/** `StatusBarOver` of a screen, while that screen is the one in view. */
export function ScreenStatusBarOver({ style }: { style: TextStyle }) {
  return useIsFocused() ? <StatusBarOver style={style} /> : null;
}
