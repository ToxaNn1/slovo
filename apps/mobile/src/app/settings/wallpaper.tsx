import { UndoToastProvider, useUndoToast, WallpaperGuide } from '@slovo/ui';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { deviceClock } from '@/device/device-clock';
import { editionStrings } from '@/edition/edition';
import { lockScreenClock, useGuideWallpaper } from '@/settings/wallpaper-guide';

/** Opens the Shortcuts app, where the reader adds the morning automation. */
const SHORTCUTS_LINK = 'shortcuts://';

/**
 * Settings › «Шпалери» (board 16 Б): the guide to the Shortcuts automation that changes the
 * lock-screen wallpaper each morning. The automation runs the daily wallpaper intent, which
 * hands over today's picture from the App Group. When Shortcuts does not open, a toast says so.
 */
export default function WallpaperScreen() {
  // Shortcuts is iOS's alone: on Android a link here lands on Settings.
  if (Platform.OS !== 'ios') return <Redirect href="/settings" />;
  return (
    <UndoToastProvider>
      <Guide />
    </UndoToastProvider>
  );
}

function Guide() {
  const router = useRouter();
  const wallpaper = useGuideWallpaper();
  const showToast = useUndoToast();
  // The time the guide was opened at: a picture of a lock screen, not a clock that runs.
  const [clock] = useState(() => lockScreenClock(deviceClock));
  return (
    <View testID="wallpaper-screen" style={styles.screen}>
      <WallpaperGuide
        testID="wallpaper-guide"
        wallpaper={wallpaper}
        clock={clock}
        onOpenShortcuts={() => {
          // Expected where the reader deleted Shortcuts, so it is no error to log.
          Linking.openURL(SHORTCUTS_LINK).catch(() => {
            showToast({ message: editionStrings.settings.wallpaper.openShortcutsFailed });
          });
        }}
        onClose={() => {
          router.back();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 } });
