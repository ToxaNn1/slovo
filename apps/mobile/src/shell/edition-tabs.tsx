import {
  fill,
  OverScreenProvider,
  photoScrim,
  PhotoTokens,
  ScreenEnter,
  TabBarButton,
  useSchemeColors,
  withAlpha,
  type IconName,
} from '@slovo/ui';
import { tabBar } from '@slovo/ui/tokens';
import { NavigationBar } from 'expo-navigation-bar';
import { router, Tabs, useIsFocused, usePathname, useRootNavigationState } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { BottomTabBar } from 'expo-router/js-tabs';
import { getFocusedRouteNameFromRoute, useNavigationState } from 'expo-router/react-navigation';
import {
  Activity,
  createContext,
  use,
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useComposition } from '@/composition';
import { deviceBack } from '@/device/device-back';
import { useSubscribed } from '@/opening';
import { editionStrings } from '@/edition/edition';
import { useGameOn } from '@/game/game';
import type { Tab } from '@/shown';
import { useShown } from '@/shown-in-effect';
import { useEditionInEffect } from '@/edition/remote-switches';
import { useFeedPhoto } from '@/settings/feed-background';
import { screenSettled } from '@/use-open-screen';

const { tabs } = editionStrings;

/** Each tab's icon of the design's set. */
const tabIcons = {
  home: 'feed',
  game: 'games',
  mix: 'mix',
  saved: 'saved',
  settings: 'profile',
} as const satisfies Record<Tab, IconName>;

type TabOptions = Exclude<
  ComponentProps<typeof Tabs>['screenOptions'],
  ((...args: never[]) => unknown) | undefined
>;
/**
 * A tab with no button: no tab leads to its screen, a link opens it. Expo
 * Router 58 turns `href: null` into a hidden tab that sends its own focus
 * back to the first tab, so no link could open it; a hidden button keeps the
 * screen reachable, as `href: null` did before.
 */
export const noTabButton = { tabBarItemStyle: { display: 'none' } } as const;

type TabButtonProps = Parameters<NonNullable<TabOptions['tabBarButton']>>[0];
type ScreenLayoutProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['screenLayout']>>[0];

/** A tab button's own props, as `TabBarButton` takes them. */
type ButtonProps = ComponentProps<typeof TabBarButton>;

/**
 * The «Стрічка» button, shown as selected over the Feed it opens alone: its
 * route is the Dashboard's, which no tab leads to, so none is selected over it (owner 28.12).
 */
function FeedTabButton(props: ButtonProps) {
  // Read here, not in the navigator, so a route change re-renders this button alone.
  const onFeed = usePathname() === '/feed';
  return <TabBarButton {...props} selected={onFeed} />;
}

/**
 * A tab's `name`, test id and button among the tabs shown in their order. Its
 * VoiceOver label counts the tabs shown only, not the hidden routes beside
 * them, in the Edition's language. A tab not shown has no button. A button
 * shows as selected while its tab is focused; `Button` draws it.
 */
function tabOptions(
  tab: Tab,
  tabOrder: readonly Tab[],
  name: string,
  Button: (props: ButtonProps) => ReactNode = TabBarButton,
) {
  if (!tabOrder.includes(tab)) return noTabButton;
  return {
    title: name,
    tabBarButtonTestID: `tab-${tab}`,
    tabBarAccessibilityLabel: fill(tabs.accessibilityLabel, {
      tab: name,
      position: String(tabOrder.indexOf(tab) + 1),
      count: String(tabOrder.length),
    }),
    tabBarButton: ({
      onPress,
      onLongPress,
      testID,
      style,
      'aria-label': ariaLabel,
      'aria-selected': ariaSelected,
    }: TabButtonProps) => (
      <Button
        icon={tabIcons[tab]}
        label={name}
        selected={ariaSelected === true}
        onPress={onPress}
        onLongPress={onLongPress}
        accessibilityLabel={ariaLabel}
        testID={testID}
        style={style}
      />
    ),
  };
}

/**
 * Each tab's options but the bar's, built once for the tabs shown and their
 * names, so their buttons keep their identity across the navigator's renders.
 */
function tabsOptions(tabOrder: readonly Tab[], settingsName: string, feedTab: boolean) {
  return {
    // With `feedTab` on, «Стрічка» shows as selected over the Feed it opens, not over the Dashboard.
    home: tabOptions('home', tabOrder, tabs.home, feedTab ? FeedTabButton : TabBarButton),
    game: tabOptions('game', tabOrder, tabs.game),
    // «Мікс» in the centre opens «Мій Мікс» as its root (CONTEXT.md, Mix).
    mix: tabOptions('mix', tabOrder, tabs.mix),
    saved: tabOptions('saved', tabOrder, tabs.saved),
    // The last tab is the Profile while it is shown, Settings otherwise.
    settings: tabOptions('settings', tabOrder, settingsName),
  } as const satisfies Record<Tab, unknown>;
}

type TabRoute = Parameters<typeof getFocusedRouteNameFromRoute>[0];

/** A tab's route as its screen options get it: without a key until it is in the navigation state. */
type DescribedRoute = Omit<TabRoute, 'key'> & { readonly key: string | undefined };

/** Whether the route is in the navigation state yet, so it has a key. */
function inState(route: DescribedRoute): route is DescribedRoute & { readonly key: string } {
  return route.key !== undefined;
}

/**
 * Whether a tab's stack is on its first screen, `first`, the one its tab button opens.
 * A route not yet in the navigation state has no stack of its own, so it is on its first screen.
 */
function atRoot(route: DescribedRoute, first = 'index'): boolean {
  return !inState(route) || (getFocusedRouteNameFromRoute(route) ?? first) === first;
}

/** The tab bar over the screens rather than under them: the screens keep their height when it hides. */
function overScreens(style: TabOptions['tabBarStyle'], barHeight: number) {
  return [
    style,
    { position: 'absolute' as const, left: 0, right: 0, bottom: 0, height: barHeight },
    { paddingBottom: barHeight - tabBar.height },
  ];
}

/** The tab bar as the screen options draw it, and hidden. */
function barStates(style: TabOptions['tabBarStyle']) {
  return {
    shown: { tabBarStyle: style },
    hidden: { tabBarStyle: [style, { display: 'none' as const }] },
  };
}

/** The tab bar's height: the tabs, and the room under them over the home indicator. */
export function useTabBarHeight(): number {
  const { bottom } = useSafeAreaInsets();
  return tabBar.height + Math.max(0, bottom - tabBar.homeIndicatorOverlap);
}

const TabBarRoom = createContext(0);

/**
 * The room the first screen of a tab's stack keeps for the tab bar over it, 0
 * where the bar never shows. The bar lies over the screens, so hiding it over
 * a pushed screen never resizes the stack in the middle of the push (owner, 16.11).
 */
export function useTabBarRoom(): number {
  return use(TabBarRoom);
}

type BarProps = Parameters<typeof BottomTabBar>[0];

/** The tab bar's latest props, published after each commit of the tabs. */
function publishedBar() {
  let latest: BarProps | undefined;
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    latest: () => latest,
    publish: (props: BarProps) => {
      latest = props;
      for (const listener of listeners) listener();
    },
  };
}

/**
 * The tabs, by route key, whose stack last settled on a pushed screen. The
 * navigation state drops a closing screen as its pop starts, while it still
 * slides away over the first screen; the first screen is uncovered only once it
 * has settled back in view, at the end of the pop.
 */
function coveredTabs() {
  let covered: ReadonlySet<string> = new Set();
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    covered: () => covered,
    settled: (tabKey: string, onFirst: boolean) => {
      if (covered.has(tabKey) !== onFirst) return;
      const next = new Set(covered);
      if (onFirst) next.delete(tabKey);
      else next.add(tabKey);
      covered = next;
      for (const listener of listeners) listener();
    },
  };
}

/** The tab bar's props and its style when shown, for the copy under a pushed screen. */
const BarUnder = createContext<{
  readonly bar: ReturnType<typeof publishedBar>;
  readonly style: TabOptions['tabBarStyle'];
  readonly covered: ReturnType<typeof coveredTabs>;
}>({ bar: publishedBar(), style: undefined, covered: coveredTabs() });

/**
 * Tells the tabs which screen of a tab's stack, `tabKey`, has settled in view:
 * its first screen, `onFirst`, or one pushed over it.
 */
export function useTabStackSettled(): (tabKey: string, onFirst: boolean) => void {
  return use(BarUnder).covered.settled;
}

/**
 * The bar's props with only the routes it draws a button for, plus the focused
 * one, which the bar reads its own options from. The bar builds a link for
 * every route it gets on every render, a route-to-path walk each (app pass
 * 06.12: 80–120 ms from the Dashboard to the Feed over 17 routes); the routes
 * with a hidden button draw nothing, so they need no link. Each tab's
 * accessibility label is its own, so the shorter list changes no label.
 */
function withButtonsOnly(props: BarProps): BarProps {
  const { state, descriptors } = props;
  const focusedKey = state.routes[state.index]?.key;
  const routes = state.routes.filter(
    (route) =>
      route.key === focusedKey ||
      descriptors[route.key]?.options.tabBarItemStyle !== noTabButton.tabBarItemStyle,
  );
  if (routes.length === state.routes.length) return props;
  const index = Math.max(
    0,
    routes.findIndex((route) => route.key === focusedKey),
  );
  return { ...props, state: { ...state, routes, index } };
}

/** The tabs' own tab bar, publishing its props for the copy under a pushed screen. */
function PublishingTabBar({ props }: { props: BarProps }) {
  const { bar } = use(BarUnder);
  const slim = withButtonsOnly(props);
  useLayoutEffect(() => {
    bar.publish(slim);
  });
  // Over a Feed Background the bar draws in the dark look too, while the Feed is on screen.
  const onFeed = props.state.routes[props.state.index]?.name === 'feed';
  const photo = useFeedPhoto();
  return (
    <PhotoTokens brightest={onFeed ? photo?.brightest : undefined}>
      <BottomTabBar {...slim} />
    </PhotoTokens>
  );
}

/** The routes that draw the reader's Feed Background, by their names in the tabs. */
const FEED_ROUTES: readonly string[] = [
  'feed',
  'category-feed/[categoryId]',
  'curated-collection-feed/[collectionId]',
];

/**
 * The status bar in light text while a Feed with a Feed Background is on
 * screen: on Android it sets it, and light navigation buttons over the dark
 * tab bar with it; on iOS it only asks the screens again (`LightStatusBar`)
 * as the Feed comes and goes.
 */
function PhotoStatusBar() {
  // Read here, not in the navigator, so a route change re-renders this alone.
  const [first = ''] = usePathname().slice(1).split('/');
  const onFeed = FEED_ROUTES.some((name) => name.split('/')[0] === first);
  if (useFeedPhoto() === undefined || !onFeed) return null;
  return (
    <>
      <StatusBar style="light" />
      <NavigationBar style="light" />
    </>
  );
}

/**
 * The tab bar drawn into the first screen of a tab's stack while a screen is
 * pushed over it (owner, 02.12). The tabs hide their own bar over a pushed
 * screen, and show it again only once the screen has closed and the first one
 * has settled back in view; this copy lies where that bar shows, under the
 * pushed screen, so a back swipe or the back button uncovers it in place and
 * the tabs' bar, which lies over every screen, takes over in the same render
 * that removes the copy, never over the screen still sliding away (03.12).
 */
export function TabBarUnder({ routeKey, tabKey }: { routeKey: string; tabKey: string }) {
  const pushed = useNavigationState((state) => state.routes[state.index]?.key !== routeKey);
  const { bar, style, covered } = use(BarUnder);
  const closing = useSyncExternalStore(covered.subscribe, covered.covered).has(tabKey);
  const props = useSyncExternalStore(bar.subscribe, bar.latest);
  if (!(pushed || closing) || props === undefined) return null;
  const focusedKey = props.state.routes[props.state.index]?.key;
  const focused = focusedKey === undefined ? undefined : props.descriptors[focusedKey];
  if (focusedKey === undefined || focused === undefined) return null;
  // The tabs' options hide the bar over the pushed screen; the copy draws it shown.
  const descriptors = {
    ...props.descriptors,
    [focusedKey]: { ...focused, options: { ...focused.options, tabBarStyle: style } },
  };
  return <BottomTabBar {...props} descriptors={descriptors} />;
}

/**
 * The entrances of the tabs' screens that came to rest, counted, so a screen
 * out of focus waits for the screen that took its place.
 */
function entrancesAtRest() {
  let count = 0;
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    count: () => count,
    rested: () => {
      // A screen the tabs hold, such as the Feed or a Correction Type opened from the
      // Dashboard, has no stack to report it settled: its entrance coming to rest does, or
      // the screen opener would hold the next tap for its whole timeout.
      screenSettled();
      count += 1;
      for (const listener of listeners) listener();
    },
  };
}

const EntrancesAtRest = createContext(entrancesAtRest());

/**
 * Whether a screen out of focus goes into hiding: once the screen that took its
 * place has entered (27.11 pass). Hiding drops the screen's native views, a
 * commit as large as the screen, so it never lands in the middle of an entrance;
 * the screen learns it is out of sight (and stops what runs only in sight)
 * first. It comes out in the same render that gives it focus back.
 */
function useHiddenOutOfFocus(focused: boolean): boolean {
  const entrances = use(EntrancesAtRest);
  const rested = useSyncExternalStore(entrances.subscribe, entrances.count);
  // How many entrances had rested when the screen lost focus.
  const [leftAt, setLeftAt] = useState<number | undefined>(undefined);
  if (focused && leftAt !== undefined) setLeftAt(undefined);
  if (!focused && leftAt === undefined) setLeftAt(rested);
  return !focused && leftAt !== undefined && rested > leftAt;
}

/**
 * A screen of the tabs, entering as the design has it each time it gains
 * focus. Its focus is read from the navigation state on each render, so no
 * focus is missed between the first render and a subscription. Out of focus it
 * waits in a hidden Activity (memory pass, 19.11): it keeps its state, but drops
 * its subscriptions, so a Seen in the Feed, which changes the History, XP and
 * Badges, no longer re-renders the Saved and the Profile behind it. Back in
 * focus it subscribes again and draws what changed once. A tab whose stack has
 * a screen pushed over its first one stays in sight: a hidden Activity would
 * bring its stack back on the first screen alone, so the way back from a Word
 * of a Category's Feed would skip the Category (owner 18.12).
 */
function FocusedEnter({ route, children }: Pick<ScreenLayoutProps, 'route' | 'children'>) {
  const focused = useIsFocused();
  const pushed = useNavigationState(
    (state) => (state.routes.find(({ key }) => key === route.key)?.state?.index ?? 0) > 0,
  );
  const hidden = useHiddenOutOfFocus(focused) && !pushed;
  const entrances = use(EntrancesAtRest);
  // A tab is entered from the tab bar, so the bar stands over the screen's foot.
  const barHeight = useTabBarHeight();
  const dark = useSchemeColors('dark').background;
  // The Theme's light wipe would flash over a photo.
  const overPhoto = useFeedPhoto() !== undefined && FEED_ROUTES.includes(route.name);
  return (
    <ScreenEnter
      cover={overPhoto ? dark : undefined}
      focused={focused}
      onEntered={entrances.rested}
      barUnder={barHeight}
      testID={`${route.name}-enter`}
    >
      <Activity mode={hidden ? 'hidden' : 'visible'}>{children}</Activity>
    </ScreenEnter>
  );
}

/** The tabs' first screens, and the Feed, where Android's Back follows the tabs' history. */
const tabRoots: ReadonlySet<string> = new Set([
  '(home)',
  'feed',
  'game',
  'mix',
  'saved',
  'settings',
]);

type NavigatorState = ReturnType<typeof useRootNavigationState>;
type RouteState = NonNullable<NavigatorState['routes'][number]['state']>;

/**
 * The tabs' own state in the app's navigation state: the router wraps them in
 * a root stack of its own, so it is the first focused state that names the
 * Dashboard. Its routes may not hold it: a state a link opens (slovo://feed)
 * holds only the routes opened since.
 */
function tabsState(root: NavigatorState | RouteState): NavigatorState | RouteState | undefined {
  let state: NavigatorState | RouteState | undefined = root;
  while (state !== undefined && !(state.routeNames ?? []).includes('(home)')) {
    state = focusedRoute(state)?.state;
  }
  return state;
}

/** The route a state focuses: a partial state, with no index, focuses its last, as React Navigation does. */
function focusedRoute<State extends NavigatorState | RouteState>(
  state: State,
): State['routes'][number] | undefined {
  return state.index === undefined ? state.routes.at(-1) : state.routes[state.index];
}

/** How many screens the tabs' history holds; one when the navigator keeps none. */
function historyLength(state: object): number {
  return 'history' in state && Array.isArray(state.history) ? state.history.length : 1;
}

/**
 * Android's Back on a tab's first screen goes to the tab opened before it, as
 * the tabs' history holds them, and leaves the app only from the first of
 * them (owner, 25.12); anywhere else the way back leads where it did. A Game
 * on keeps it for its Round, which asks first, and its result. The press is
 * taken anew after each navigation, so it comes before the navigation's own.
 */
function useBackFollowsTabHistory(gameOn: boolean): void {
  const root = useRootNavigationState();
  const { onboarding } = useComposition();
  // The onboarding over the tabs takes every press while it is open (review 26.12).
  const onboardingOpen = useSubscribed(onboarding, (module) => module.state.status !== 'finished');
  useEffect(
    () =>
      deviceBack.onPress(() => {
        if (onboardingOpen) return false;
        const tabs = tabsState(root);
        const focused = tabs === undefined ? undefined : focusedRoute(tabs);
        if (tabs === undefined || focused === undefined || !tabRoots.has(focused.name))
          return false;
        if ((focused.name === 'game' && gameOn) || (focused.state?.index ?? 0) > 0) return false;
        if (historyLength(tabs) > 1) router.back();
        else deviceBack.leave();
        return true;
      }),
    [root, gameOn, onboardingOpen],
  );
}

/**
 * The tabs the Edition shows in effect, in their final order: the Game's goes
 * and comes back with its Feature Switch, also one turned off remotely while
 * the app runs. As the boards, the tab bar shows only on a tab's
 * first screen and hides over everything a tab or a link pushes: an Entry,
 * Search, the Daily Crossword, a Game's Round and its result.
 */
function ShownTabs({ screenOptions }: { screenOptions: TabOptions }) {
  const shown = useShown();
  const inEffect = useEditionInEffect();
  const options = tabsOptions(
    shown.tabs,
    inEffect.isFeatureEnabled('profile') ? tabs.profile : tabs.settings,
    inEffect.isFeatureEnabled('feedTab'),
  );
  /** While a Game is on, its Round or its result fills the Game tab. */
  const gameOn = useGameOn();
  useBackFollowsTabHistory(gameOn);
  const barHeight = useTabBarHeight();
  const tabBarStyle = overScreens(screenOptions.tabBarStyle, barHeight);
  const bar = barStates(tabBarStyle);
  const [covered] = useState(coveredTabs);
  const coveredKeys = useSyncExternalStore(covered.subscribe, covered.covered);
  /** On the first screen of its stack, with no screen over it, not even one still closing. */
  const uncovered = (route: DescribedRoute, first?: string) =>
    atRoot(route, first) && !(inState(route) && coveredKeys.has(route.key));
  const barOn = (onRoot: boolean) => (onRoot ? bar.shown : bar.hidden);
  const offTabs = { ...noTabButton, ...bar.hidden };
  /** A screen of the tabs the bar always shows over keeps clear of it. */
  const underBar = { sceneStyle: { paddingBottom: barHeight } };
  const photo = useFeedPhoto();
  const dark = useSchemeColors('dark');
  /** Over a Feed Background: the photo's ground from the first frame, never the Theme's. */
  const photoScene = photo ? { sceneStyle: { backgroundColor: dark.background } } : {};
  /** The Feed's own bar over the photo, which goes on under it: see-through, dark enough for its texts. */
  const feedBar = photo
    ? {
        ...photoScene,
        tabBarStyle: overScreens(
          [
            screenOptions.tabBarStyle,
            {
              backgroundColor: withAlpha(dark.background, photoScrim(dark, photo.brightest).bar),
              borderTopColor: dark.line,
            },
          ],
          barHeight,
        ),
      }
    : { ...bar.shown, ...underBar };
  /** The tabs whose stack's first screen the bar shows over. */
  const roomOf = (name: string) =>
    name === '(home)' ||
    name === 'mix' ||
    name === 'saved' ||
    name === 'settings' ||
    (name === 'game' && !gameOn)
      ? barHeight
      : 0;
  const [entrances] = useState(entrancesAtRest);
  const [published] = useState(publishedBar);
  return (
    <EntrancesAtRest value={entrances}>
      <BarUnder value={{ bar: published, style: tabBarStyle, covered }}>
        <PhotoStatusBar />
        <Tabs
          screenOptions={{ ...screenOptions, tabBarStyle }}
          tabBar={(props) => <PublishingTabBar props={props} />}
          // The way back leads to the screen opened before, as a Word of a Category leads back to
          // its Category; by default the tabs lead every screen no tab leads to back to the Dashboard.
          backBehavior="history"
          screenLayout={({ route, children }) => (
            <FocusedEnter route={route}>
              <TabBarRoom value={roomOf(route.name)}>{children}</TabBarRoom>
            </FocusedEnter>
          )}
        >
          {/* The Dashboard's stack, with the screens it opens over itself. */}
          <Tabs.Screen
            name="(home)"
            options={({ route }) => ({ ...options.home, ...barOn(uncovered(route)) })}
            listeners={{
              tabPress: (event) => {
                // The Dashboard stays the home at launch; its tab opens the Feed.
                if (!inEffect.isFeatureEnabled('feedTab')) return;
                event.preventDefault();
                router.navigate('/feed');
              },
            }}
          />
          <Tabs.Screen
            name="game"
            options={({ route }) => ({ ...options.game, ...barOn(uncovered(route) && !gameOn) })}
          />
          <Tabs.Screen
            name="mix"
            options={({ route }) => ({ ...options.mix, ...barOn(uncovered(route)) })}
          />
          <Tabs.Screen
            name="saved"
            options={({ route }) => ({ ...options.saved, ...barOn(uncovered(route)) })}
          />
          <Tabs.Screen
            name="settings"
            options={({ route }) => ({
              ...options.settings,
              ...barOn(
                uncovered(route, inEffect.isFeatureEnabled('profile') ? 'profile' : 'index'),
              ),
            })}
            listeners={{
              tabPress: (event) => {
                // The stack is built on the Profile (`settings/_layout`'s anchor). While the Profile
                // is off the tab is Settings, which opens over it.
                if (inEffect.isFeatureEnabled('profile')) return;
                event.preventDefault();
                router.navigate('/settings');
              },
            }}
          />
          {/* An Entry opened from a link, such as a notification's; no tab leads to it. */}
          <Tabs.Screen name="entry" options={offTabs} />
          {/* An Own Word opened from the Feed, a notification or the widget; no tab leads to it. */}
          <Tabs.Screen name="own-word/[ownWordId]" options={offTabs} />
          {/* The recipient sheet of a Collection Link opened from outside; no tab leads to it. */}
          <Tabs.Screen name="c/[linkId]" options={offTabs} />
          {/* The Feed, from the Dashboard. */}
          <Tabs.Screen name="feed" options={{ ...noTabButton, ...feedBar }} />
          {/* A Correction Type's screen, from its tile on the Dashboard; no tab leads to it. */}
          <Tabs.Screen name="correction-type/[type]" options={offTabs} />
          {/* A Curated Collection's Feed, from a Word of its screen; no tab leads to it. */}
          <Tabs.Screen
            name="curated-collection-feed/[collectionId]"
            options={{ ...offTabs, ...photoScene }}
          />
          {/*
        The Categories of Corrections (k2) and a Category's screen, from the Dashboard; no tab
        leads to them. A route left out here would be a hidden tab that sends its focus
        back to the Dashboard (Expo Router 58), so its tile would open nothing.
      */}
          {/* A Category's Feed, from a Word of its screen; no tab leads to it. */}
          <Tabs.Screen name="category-feed/[categoryId]" options={{ ...offTabs, ...photoScene }} />
          {/* A Category's and a Subcategory's screen from a Card back; the way back is the card. */}
          <Tabs.Screen name="card/category/[categoryId]" options={offTabs} />
          <Tabs.Screen name="card/category/[categoryId]/[subcategoryId]" options={offTabs} />
          <Tabs.Screen name="correction-categories" options={offTabs} />
          <Tabs.Screen name="correction-category/[categoryId]" options={offTabs} />
          {/* Search, from the magnifier of the «Стрічка» header; no tab leads to it. */}
          <Tabs.Screen name="search" options={offTabs} />
        </Tabs>
      </BarUnder>
    </EntrancesAtRest>
  );
}

/**
 * The Edition's tabs under the layer a screen draws on over the tab bar, as
 * the answer panel does; the app's sounds, taps and decor are over both.
 */
export function EditionTabs(props: { screenOptions: TabOptions }) {
  return (
    <OverScreenProvider>
      <ShownTabs {...props} />
    </OverScreenProvider>
  );
}
