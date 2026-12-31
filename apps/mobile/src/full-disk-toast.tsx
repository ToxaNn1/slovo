import { ReduceMotionProvider, UndoToastProvider, useSheetOnScreen, useUndoToast } from '@slovo/ui';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { editionStrings } from './edition/edition';
import { editionAtLaunch } from './edition/edition-at-launch';
import { CLEAR_SCREEN_MS } from './mascot/mascot';
import { useSubscribed } from './opening';
import { useSettings } from './settings/settings';
import { useTabBarHeight } from './shell/edition-tabs';
import { useSplashOver } from './shell/splash-over';
import type { FullDisk } from './user-state/full-disk';

/**
 * Tells the reader once per app run that the phone has no room left, so
 * nothing they do is kept: the app's toast over whatever is on screen, clear
 * of the tab bar, once the launch splash is gone and no sheet has been open for
 * a moment, as a sheet would cover its one showing. It takes no touch. Outside
 * the screens' gates, as a full disk can keep the composition from opening.
 */
export function FullDiskToast({ fullDisk }: { fullDisk: FullDisk }) {
  const bottom = useTabBarHeight();
  const { reduceMotion } = useSettings().current;
  return (
    <View style={[StyleSheet.absoluteFill, { bottom }]} pointerEvents="none">
      {/* Above the gate of the remote switches, the switch as shipped holds. */}
      <ReduceMotionProvider
        reduceMotion={editionAtLaunch.isFeatureEnabled('reduceMotion') && reduceMotion}
      >
        <UndoToastProvider>
          <TellOnce fullDisk={fullDisk} />
        </UndoToastProvider>
      </ReduceMotionProvider>
    </View>
  );
}

function TellOnce({ fullDisk }: { fullDisk: FullDisk }) {
  const toTell = useSubscribed(fullDisk, ({ state }) => state === 'to-tell');
  const splashOver = useSplashOver();
  const sheet = useSheetOnScreen();
  const showToast = useUndoToast();
  useEffect(() => {
    if (!toTell || !splashOver || sheet) return;
    const timer = setTimeout(() => {
      showToast({ message: editionStrings.diskFull });
      fullDisk.told();
    }, CLEAR_SCREEN_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [toTell, splashOver, sheet, showToast, fullDisk]);
  return null;
}
