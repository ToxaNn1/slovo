import { Stack } from 'expo-router';
import { useRoute } from 'expo-router/react-navigation';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { useStatusBarStyleInEffect } from '../settings/settings';
import { TabBarUnder, useTabBarRoom, useTabStackSettled } from '../shell/edition-tabs';
import { useOnboardingOpen } from '../use-onboarding-open';
import { screenSettled } from '../use-open-screen';

/**
 * The stack of a tab or a link: no header, and it tells the screen opener when
 * a screen has settled, so taps are held for exactly as long as it takes to open.
 * Its first screen is `initialRouteName` when given, `index` otherwise; under a
 * tab it keeps clear of the tab bar over it, and a screen pushed over it, which
 * the bar hides over, takes the whole height and covers a copy of the bar, so a
 * back swipe uncovers the first screen with its bar in place. It tells the tabs
 * which screen has settled in view, so their own bar comes back only once a
 * closing screen has cleared the first one. Its screens set the status bar for
 * the Theme in effect, unless a screen sets its own or the onboarding is open.
 */
export function ScreenStack({ initialRouteName }: { initialRouteName?: string }) {
  const room = useTabBarRoom();
  const first = initialRouteName ?? 'index';
  const tabKey = useRoute().key;
  const settled = useTabStackSettled();
  const themeStyle = useStatusBarStyleInEffect();
  // The onboarding covers the stack with a dark panel in both Themes: light text over it.
  const statusBarStyle = useOnboardingOpen() ? 'light' : themeStyle;
  // A stack gone with a screen over its first one leaves no tab bar hidden behind it.
  useEffect(
    () => () => {
      settled(tabKey, true);
    },
    [settled, tabKey],
  );
  return (
    <Stack
      {...(initialRouteName === undefined ? {} : { initialRouteName })}
      // Every screen names its status bar, on Android too: once any screen has named one
      // (the Entry's), react-native-screens gives light icons to each screen naming none.
      screenOptions={{ headerShown: false, statusBarStyle }}
      screenLayout={({ route, children }) => (
        // One shape for every screen, so a change of the room never remounts the first one.
        // The room is kept inside the screen, not around it: the copy of the bar lies in
        // the screen's whole height, where the tabs' own bar lies, not above the room.
        <>
          <View
            style={[styles.screen, { paddingBottom: route.name === first && room > 0 ? room : 0 }]}
          >
            {children}
          </View>
          {route.name === first && room > 0 && <TabBarUnder routeKey={route.key} tabKey={tabKey} />}
        </>
      )}
      screenListeners={({ route }) => ({
        transitionEnd: ({ data }) => {
          // A screen closing is not the push the opener waits on.
          if (data.closing) return;
          screenSettled();
          if (room > 0) settled(tabKey, route.name === first);
        },
      })}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
});
