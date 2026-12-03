import { Stack } from 'expo-router';
import { useRoute } from 'expo-router/react-navigation';
import { useEffect } from 'react';

import { TabBarUnder, useTabBarRoom, useTabStackSettled } from '../shell/edition-tabs';
import { screenSettled } from '../use-open-screen';

/**
 * The stack of a tab or a link: no header, and it tells the screen opener when
 * a screen has settled, so taps are held for exactly as long as it takes to open.
 * Its first screen is `initialRouteName` when given, `index` otherwise; under a
 * tab it keeps clear of the tab bar over it, and a screen pushed over it, which
 * the bar hides over, takes the whole height and covers a copy of the bar, so a
 * back swipe uncovers the first screen with its bar in place. It tells the tabs
 * which screen has settled in view, so their own bar comes back only once a
 * closing screen has cleared the first one.
 */
export function ScreenStack({ initialRouteName }: { initialRouteName?: string }) {
  const room = useTabBarRoom();
  const first = initialRouteName ?? 'index';
  const tabKey = useRoute().key;
  const settled = useTabStackSettled();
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
      screenOptions={({ route }) => ({
        headerShown: false,
        ...(route.name === first && room > 0 ? { contentStyle: { paddingBottom: room } } : {}),
      })}
      screenLayout={({ route, children }) => (
        // One shape for every screen, so a change of the room never remounts the first one.
        <>
          {children}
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
