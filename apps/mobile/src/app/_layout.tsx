// First, before any screen or animated text is built: text grows with the OS text size at most
// up to `fontScaleCap.text`.
import '@/shell/text-scale-cap';
// Before anything that counts in the Edition's language.
import '@/shell/intl-polyfill';
import { MascotCelebrations } from '@/mascot/mascot';

import { NavigationBar } from 'expo-navigation-bar';
import { StyleSheet, View } from 'react-native';
import { phoneColumnWidth, useTokens } from '@slovo/ui';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { editionDecor } from '@/edition/edition';
import { ScreenViews } from '@/analytics/screen-views';
import { deviceClock } from '@/device/device-clock';
import { deviceFacts } from '@/device/device-facts';
import { ForceUpdateGate } from '@/force-update/force-update';
import { startCrashReports } from '@/diagnostics/crash-reports';
import { sentryRelease } from '@/diagnostics/sentry-release';
import { nativeBuild, updateChannel } from '@/settings/installed-build';
import { AppProviders, ScreenProviders } from '@/app-providers';
import { DecorInEffect } from '@/shell/decor-in-effect';
import { InterfaceSoundsInEffect, soundEngine } from '@/sounds/interface-sounds';
import { appShell } from '@/shell/app-shell';
import { LaunchSplash } from '@/shell/launch-splash';
import { DailyWallpaperWriter } from '../wallpaper/daily-wallpaper-writer';
import { Lifecycle } from '@/shell/lifecycle';
import { useShell } from '@/shell-value';
import { NotificationTaps } from '@/entries/notification-taps';
import { closePronunciationMessage } from '@/entries/pronunciation-button';
import { BehindOnboarding, Onboarding } from '@/onboarding/onboarding';
import { useColorSchemeInEffect } from '@/settings/settings';
import { EditionTabs } from '@/shell/edition-tabs';
import { deviceFullDisk } from '@/user-state/full-disk';
import { FullDiskToast } from '@/full-disk-toast';
import { useEditionFontsReady } from '@/shell/expo-go-fonts';
import { AppStatusBar } from '@/status-bar';

// Before the first screen, so a crash at launch is reported too.
const binary = nativeBuild();
const crashReports = startCrashReports(
  process.env.EXPO_PUBLIC_SENTRY_DSN,
  updateChannel(),
  deviceFacts.platform,
  binary === undefined ? undefined : sentryRelease(deviceFacts.platform, binary),
);

export default function RootLayout() {
  // In Expo Go only: nothing draws until the Edition's fonts have loaded.
  if (!useEditionFontsReady()) return null;

  return (
    // The one gesture root of the app: swipe rows, sheets and the pager rely on it. It also sees
    // every touch first, without taking it, to close the Pronunciation message.
    <GestureHandlerRootView
      style={{ flex: 1 }}
      onStartShouldSetResponderCapture={() => {
        closePronunciationMessage();
        return false;
      }}
    >
      {/* Every opening of the app run, for every screen. */}
      <AppProviders shell={appShell} decor={editionDecor}>
        <Tabs />
      </AppProviders>
    </GestureHandlerRootView>
  );
}

/** The tabs in their final order: Home, Game (when it is on in effect), Saved, Settings. */
function Tabs() {
  const { composition } = useShell();
  const colorScheme = useColorSchemeInEffect();
  // Under the app's tokens, so the tab bar follows the reader's Colour Set.
  const { colors } = useTokens();

  return (
    <>
      {/* On iOS each stack's screens set the status bar (`ScreenStack`) and this one asks again on a
          Theme change, for the tab screens and the sheets over them; on Android it sets it for them all. */}
      <AppStatusBar />
      {/* Android's navigation buttons follow the Theme too, light over the dark one; iOS has no such bar. */}
      <NavigationBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
      {/* Outside the gates: each of its listeners waits for its own opening. */}
      <Lifecycle />
      <ScreenViews />
      {/* Below the hard minimum no screen mounts: the force update waits for the remote switches alone (ADR 0089). */}
      {/* On a screen wider than the largest phone, the phone column in its middle. */}
      <View style={[styles.room, { backgroundColor: colors.background }]}>
        <View style={styles.column}>
          <ForceUpdateGate device={deviceFacts}>
            <ScreenProviders>
              <InterfaceSoundsInEffect engine={soundEngine}>
                <DecorInEffect clock={deviceClock}>
                  <NotificationTaps
                    onOpened={(kind) => {
                      // The event never fails; a composition that fails to open is reported where it opens.
                      composition.opened().then(
                        (open) => open.analytics.notificationOpened(kind),
                        () => undefined,
                      );
                    }}
                  />
                  <BehindOnboarding>
                    <EditionTabs
                      screenOptions={{
                        headerShown: false,
                        tabBarStyle: {
                          backgroundColor: colors.tabBar,
                          borderTopColor: colors.line,
                        },
                      }}
                    />
                  </BehindOnboarding>
                  {/* Over the tabs until the reader finishes or skips it. */}
                  <MascotCelebrations />
                  {/* Off screen: draws the daily wallpaper for the App Intent, one day at a time. */}
                  <DailyWallpaperWriter />
                  <Onboarding />
                </DecorInEffect>
              </InterfaceSoundsInEffect>
            </ScreenProviders>
          </ForceUpdateGate>
          {/* Over the gates and the onboarding: a full disk can keep either from ending. */}
          <FullDiskToast fullDisk={deviceFullDisk} />
        </View>
      </View>
      <LaunchSplash onShown={crashReports.appLoaded} />
    </>
  );
}

const styles = StyleSheet.create({
  room: { flex: 1, alignItems: 'center' },
  column: { flex: 1, width: '100%', maxWidth: phoneColumnWidth },
});
