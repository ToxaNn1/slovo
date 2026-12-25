import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { ExpoConfig } from 'expo/config';
import { compileModsAsync } from 'expo/config-plugins';
import { describe, expect, it } from 'vitest';

import { withMeasuredTextView } from './app.config';

/** The app theme `expo prebuild` writes, before the plugin runs. */
const STYLES = `<resources xmlns:tools="http://schemas.android.com/tools">
  <style name="AppTheme" parent="Theme.AppCompat.DayNight.NoActionBar">
    <item name="android:windowOptOutEdgeToEdgeEnforcement" tools:targetApi="35">true</item>
  </style>
</resources>
`;

/** Runs the plugin's prebuild change on an Android project, and returns the styles it leaves. */
async function prebuild() {
  const projectRoot = mkdtempSync(join(tmpdir(), 'text-view-measure-'));
  const res = join(projectRoot, 'android/app/src/main/res');
  mkdirSync(join(res, 'values'), { recursive: true });
  writeFileSync(join(res, 'values/styles.xml'), STYLES);
  const config: ExpoConfig = { name: 'SLOVO', slug: 'slovo' };
  await compileModsAsync(withMeasuredTextView(config), {
    projectRoot,
    platforms: ['android'],
    assertMissingModProviders: false,
  });
  return readFileSync(join(res, 'values/styles.xml'), 'utf8').replace(/\s+/g, ' ');
}

describe("Android's text views", () => {
  it('take a style of their own from the app theme', async () => {
    const styles = await prebuild();

    expect(styles).toMatch(
      /<style name="AppTheme"[^>]*>.*<item name="android:textViewStyle">@style\/MeasuredTextView<\/item>.*<\/style>/,
    );
    expect(styles).toContain(
      '<style name="MeasuredTextView" parent="android:Widget.Material.TextView">',
    );
  });

  it('break and set their lines by the advances React Native measured them by', async () => {
    const styles = await prebuild();
    const style = /<style name="MeasuredTextView".*?<\/style>/.exec(styles)?.[0];

    expect(style).toContain('<item name="android:useBoundsForWidth">false</item>');
    expect(style).toContain('<item name="android:elegantTextHeight">false</item>');
  });

  it('keep what the app theme already sets', async () => {
    const styles = await prebuild();

    expect(styles).toContain(
      '<item name="android:windowOptOutEdgeToEdgeEnforcement" tools:targetApi="35">true</item>',
    );
  });
});
