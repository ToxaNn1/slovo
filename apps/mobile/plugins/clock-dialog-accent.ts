import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

import type { ExpoConfig } from 'expo/config';
import {
  AndroidConfig,
  withAndroidColors,
  withAndroidColorsNight,
  withAndroidStyles,
  withDangerousMod,
  XML,
} from 'expo/config-plugins';

const COLOR = 'clockDialogAccent';
const THEME = 'ClockDialogTheme';
const CLOCK = 'ClockDialogTimePicker';

/**
 * Draws Android's clock dialog, which sets a Notification time, in the
 * Theme's accent, `light` and `dark`, rather than the system's teal: its
 * header, its hand and its buttons take the accent of the dialog theme the
 * app theme names for every time picker dialog. The dialog is the platform's
 * own, not AppCompat's, so its theme is the platform's overlay over the app
 * theme: AppCompat's dialog background is a white shape only an AppCompat
 * dialog tints, white under the dark Theme's clock. The dark platform clock
 * draws its header grey, whatever the accent, so the dialog theme names a
 * clock style of its own whose header is the accent: over the platform's
 * light clock in `values`, over its dark one in `values-night`, so the
 * dialog's ground stays the platform's in each Theme.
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
  const withNightClock = withDangerousMod(withDark, [
    'android',
    async (mod) => {
      const dir = join(mod.modRequest.platformProjectRoot, 'app/src/main/res/values-night');
      const path = join(dir, 'styles.xml');
      mkdirSync(dir, { recursive: true });
      const styles: AndroidConfig.Resources.ResourceXML = existsSync(path)
        ? await AndroidConfig.Resources.readResourcesXMLAsync({ path })
        : { resources: {} };
      await XML.writeXMLAsync({
        path,
        xml: withAccentHeader(styles, 'android:Widget.Material.TimePicker'),
      });
      return mod;
    },
  ]);
  return withAndroidStyles(withNightClock, (mod) => {
    const parent = { name: THEME, parent: 'android:ThemeOverlay.Material.Dialog.Alert' };
    // The accent draws the header and the buttons; the hand takes the activated control colour.
    let styles = mod.modResults;
    for (const name of ['android:colorAccent', 'android:colorControlActivated']) {
      styles = assignStylesValue(styles, { add: true, parent, name, value: `@color/${COLOR}` });
    }
    styles = withAccentHeader(styles, 'android:Widget.Material.Light.TimePicker');
    styles = assignStylesValue(styles, {
      add: true,
      parent,
      name: 'android:timePickerStyle',
      value: `@style/${CLOCK}`,
    });
    mod.modResults = assignStylesValue(styles, {
      add: true,
      parent: getAppThemeGroup(),
      name: 'android:timePickerDialogTheme',
      value: `@style/${THEME}`,
    });
    return mod;
  });
}

/** The clock style of the dialog: the platform's clock of a Theme, its header the accent. */
function withAccentHeader(
  styles: AndroidConfig.Resources.ResourceXML,
  platformClock: string,
): AndroidConfig.Resources.ResourceXML {
  return AndroidConfig.Styles.assignStylesValue(styles, {
    add: true,
    parent: { name: CLOCK, parent: platformClock },
    name: 'android:headerBackground',
    value: `@color/${COLOR}`,
  });
}
