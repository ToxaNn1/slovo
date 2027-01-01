import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { ExpoConfig } from 'expo/config';
import { compileModsAsync } from 'expo/config-plugins';
import { describe, expect, it } from 'vitest';

import { withClockDialogAccent } from './clock-dialog-accent';

/** The app theme `expo prebuild` writes, before the plugin runs. */
const STYLES = `<resources xmlns:tools="http://schemas.android.com/tools">
  <style name="AppTheme" parent="Theme.AppCompat.DayNight.NoActionBar">
    <item name="android:windowOptOutEdgeToEdgeEnforcement" tools:targetApi="35">true</item>
  </style>
</resources>
`;

/** Runs the plugin's prebuild change on an Android project, and returns the resources it leaves. */
async function prebuild(accent: { light: string; dark: string }) {
  const projectRoot = mkdtempSync(join(tmpdir(), 'clock-dialog-accent-'));
  const res = join(projectRoot, 'android/app/src/main/res');
  mkdirSync(join(res, 'values'), { recursive: true });
  mkdirSync(join(res, 'values-night'), { recursive: true });
  writeFileSync(join(res, 'values/styles.xml'), STYLES);
  const config: ExpoConfig = { name: 'SLOVO', slug: 'slovo' };
  await compileModsAsync(withClockDialogAccent(config, accent), {
    projectRoot,
    platforms: ['android'],
    assertMissingModProviders: false,
  });
  const read = (file: string) => readFileSync(join(res, file), 'utf8').replace(/\s+/g, ' ');
  return {
    styles: read('values/styles.xml'),
    colors: read('values/colors.xml'),
    nightColors: read('values-night/colors.xml'),
    nightStyles: read('values-night/styles.xml'),
  };
}

describe("Android's clock dialog", () => {
  it("opens in a dialog theme of its own, the platform's overlay over the app theme", async () => {
    const { styles } = await prebuild({ light: '#FF3B2F', dark: '#FF5247' });

    expect(styles).toMatch(
      /<style name="AppTheme"[^>]*>.*<item name="android:timePickerDialogTheme">@style\/ClockDialogTheme<\/item>.*<\/style>/,
    );
    expect(styles).toContain(
      '<style name="ClockDialogTheme" parent="android:ThemeOverlay.Material.Dialog.Alert">',
    );
  });

  it("draws its accent, the header, the hand and the buttons, in the Theme's accent", async () => {
    const { styles } = await prebuild({ light: '#FF3B2F', dark: '#FF5247' });
    const theme = /<style name="ClockDialogTheme".*?<\/style>/.exec(styles)?.[0];

    expect(theme).toContain('<item name="android:colorAccent">@color/clockDialogAccent</item>');
    expect(theme).toContain(
      '<item name="android:colorControlActivated">@color/clockDialogAccent</item>',
    );
  });

  it('draws the header in the accent in both Themes, on the light clock in the light Theme and the dark one in the dark', async () => {
    const { styles, nightStyles } = await prebuild({ light: '#FF3B2F', dark: '#FF5247' });
    const theme = /<style name="ClockDialogTheme".*?<\/style>/.exec(styles)?.[0];
    const clock = (xml: string) => /<style name="ClockDialogTimePicker".*?<\/style>/.exec(xml)?.[0];
    const header = '<item name="android:headerBackground">@color/clockDialogAccent</item>';

    expect(theme).toContain(
      '<item name="android:timePickerStyle">@style/ClockDialogTimePicker</item>',
    );
    expect(clock(styles)).toContain('parent="android:Widget.Material.Light.TimePicker"');
    expect(clock(styles)).toContain(header);
    expect(clock(nightStyles)).toContain('parent="android:Widget.Material.TimePicker"');
    expect(clock(nightStyles)).toContain(header);
  });

  it('takes the light accent in the light Theme and the dark one in the dark Theme', async () => {
    const { colors, nightColors } = await prebuild({ light: '#FF3B2F', dark: '#FF5247' });

    expect(colors).toContain('<color name="clockDialogAccent">#FF3B2F</color>');
    expect(nightColors).toContain('<color name="clockDialogAccent">#FF5247</color>');
  });

  it('keeps what the app theme already sets', async () => {
    const { styles } = await prebuild({ light: '#FF3B2F', dark: '#FF3B2F' });

    expect(styles).toContain(
      '<item name="android:windowOptOutEdgeToEdgeEnforcement" tools:targetApi="35">true</item>',
    );
  });
});
