import type { ExpoConfig } from 'expo/config';
import {
  AndroidConfig,
  withAndroidColors,
  withAndroidColorsNight,
  withAndroidStyles,
} from 'expo/config-plugins';

const COLOR = 'clockDialogAccent';
const THEME = 'ClockDialogTheme';

/**
 * Draws Android's clock dialog, which sets a Notification time, in the
 * Theme's accent, `light` and `dark`, rather than the system's teal: its
 * header, its hand and its buttons take the accent of the dialog theme the
 * app theme names for every time picker dialog.
 */
export function withClockDialogAccent(
  config: ExpoConfig,
  accent: { readonly light: string; readonly dark: string },
): ExpoConfig {
  const { assignColorValue } = AndroidConfig.Colors;
  const { assignStylesValue, getAppThemeGroup } = AndroidConfig.Styles;
  const withLight = withAndroidColors(config, (mod) => {
    mod.modResults = assignColorValue(mod.modResults, { name: COLOR, value: accent.light });
    return mod;
  });
  const withDark = withAndroidColorsNight(withLight, (mod) => {
    mod.modResults = assignColorValue(mod.modResults, { name: COLOR, value: accent.dark });
    return mod;
  });
  return withAndroidStyles(withDark, (mod) => {
    const parent = { name: THEME, parent: 'Theme.AppCompat.DayNight.Dialog.Alert' };
    let styles = mod.modResults;
    for (const name of ['colorAccent', 'android:colorAccent']) {
      styles = assignStylesValue(styles, { add: true, parent, name, value: `@color/${COLOR}` });
    }
    mod.modResults = assignStylesValue(styles, {
      add: true,
      parent: getAppThemeGroup(),
      name: 'android:timePickerDialogTheme',
      value: `@style/${THEME}`,
    });
    return mod;
  });
}
