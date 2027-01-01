import type { ExpoConfig } from 'expo/config';
import { withMainActivity } from 'expo/config-plugins';

const ON_CREATE = '    super.onCreate(null)\n  }\n';

/** Runs before `super.onCreate`, whose listeners read the intent. */
const FORGET_OPENED_LINK = `    // A screen the system brings back after it closed the app starts over at the first screen: its
    // intent is the link it was once opened by, which would open, and read aloud, again.
    if (savedInstanceState != null ||
        intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) {
      intent = Intent(Intent.ACTION_MAIN).setClass(this, MainActivity::class.java)
    }
`;

const TAKE_NEW_LINK = `
  /**
   * A link tapped after the system closed the app comes here before JavaScript runs, which then
   * reads the activity's intent: without this it read the link before.
   */
  override fun onNewIntent(intent: Intent) {
    setIntent(intent)
    super.onNewIntent(intent)
  }
`;

/**
 * Opens on Android the link the reader tapped, and only once. The system keeps
 * the link an activity was started with, and gives it back to the app when it
 * has closed the app to free memory: back from Recents the old link opened
 * again, and a tap on the widget opened the Entry tapped before it.
 */
export function withLaunchLink(config: ExpoConfig): ExpoConfig {
  return withMainActivity(config, (mod) => {
    const { contents } = mod.modResults;
    // A prebuild over the folder of the last one finds the change already made.
    if (contents.includes(TAKE_NEW_LINK)) return mod;
    if (!contents.includes(ON_CREATE)) {
      throw new Error('MainActivity.kt no longer ends onCreate with super.onCreate(null)');
    }
    mod.modResults.contents = contents
      .replace(
        'import android.os.Build\n',
        'import android.content.Intent\nimport android.os.Build\n',
      )
      .replace(ON_CREATE, `${FORGET_OPENED_LINK}${ON_CREATE}${TAKE_NEW_LINK}`);
    return mod;
  });
}
