import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { ExpoConfig } from 'expo/config';
import { compileModsAsync } from 'expo/config-plugins';
import { describe, expect, it } from 'vitest';

import { withLaunchLink } from './launch-link';

/** The activity `expo prebuild` writes, down to what the plugin reads. */
const ACTIVITY = `package app.slovo.uk

import android.os.Build
import android.os.Bundle

import com.facebook.react.ReactActivity

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
  }
}
`;

/** Runs the plugin's prebuild change on an Android project, and returns the activity it leaves. */
async function prebuild(activity: string): Promise<string> {
  const projectRoot = mkdtempSync(join(tmpdir(), 'launch-link-'));
  const dir = join(projectRoot, 'android/app/src/main/java/app/slovo/uk');
  mkdirSync(dir, { recursive: true });
  const path = join(dir, 'MainActivity.kt');
  writeFileSync(path, activity);
  const config: ExpoConfig = { name: 'SLOVO', slug: 'slovo', android: { package: 'app.slovo.uk' } };
  await compileModsAsync(withLaunchLink(config), {
    projectRoot,
    platforms: ['android'],
    assertMissingModProviders: false,
  });
  return readFileSync(path, 'utf8');
}

describe('the link an Android launch opens', () => {
  it('is forgotten before the start of a screen the system brings back', async () => {
    const activity = await prebuild(ACTIVITY);

    expect(activity).toContain('import android.content.Intent\n');
    expect(activity).toMatch(
      /savedInstanceState != null \|\|\s+intent\.flags and Intent\.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0\) \{\s+intent = Intent\([^\n]+\n\s+\}\n\s+super\.onCreate\(null\)/,
    );
  });

  it('is the one tapped last', async () => {
    expect(await prebuild(ACTIVITY)).toMatch(
      /override fun onNewIntent\(intent: Intent\) \{\s+setIntent\(intent\)\s+super\.onNewIntent\(intent\)/,
    );
  });

  it('is left as it was by a second prebuild over the same folder', async () => {
    const once = await prebuild(ACTIVITY);

    expect(await prebuild(once)).toBe(once);
  });

  it('fails the prebuild rather than leave an activity it does not know as it was', async () => {
    await expect(prebuild(ACTIVITY.replace('onCreate(null)', 'onCreate(state)'))).rejects.toThrow(
      'MainActivity.kt',
    );
  });
});
