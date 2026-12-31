import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Edition, UserSettings } from '@slovo/core';
import { renderApp } from './test-app';
import { act, fireEvent, screen } from 'expo-router/testing-library';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import { OverScreen, photoScrim, withAlpha } from '@slovo/ui';
import { motion } from '@slovo/ui/tokens';

import { useTopOnReturn } from '../dashboard/top-on-return';
import { NotificationTaps } from '../entries/notification-taps';
import { ScreenStack } from '../entries/screen-stack';
import { createLinkRelay } from '../entries/widget-entry-links';
import { screenSettled } from '../use-open-screen';
import { editionStrings, editionTokenFile, editionTokens } from '../edition/edition';
import { editionAtLaunch as edition } from '../edition/edition-at-launch';
import * as homeLayout from '../app/(home)/_layout';
import * as mixLayout from '../app/mix/_layout';
import * as settingsLayout from '../app/settings/_layout';
import { EditionTabs } from './edition-tabs';
import { Onboarding } from '../onboarding/onboarding';
import { StatsPillAndSheet } from '../progress/progress';
import { layOutSheets } from './test-render';
import { opened, settingsAt, switchedTo, testShell } from './test-support';
import { createFakeDeviceBack } from '../device/fake-device-back';

let mockBack = createFakeDeviceBack();
jest.mock('../device/device-back', () => ({
  get deviceBack() {
    return mockBack;
  },
}));

/** The home indicator of an iPhone with Face ID. */
const insets = { top: 0, left: 0, right: 0, bottom: 34 };

/** The app's tabs over `editionInEffect` (the shipped Edition by default), opened on `url`. */
async function renderTabs(
  url: string,
  editionInEffect: Edition = edition,
  screens: Record<string, () => ReactNode> = {},
  { over = null, settings = {} }: { over?: ReactNode; settings?: Partial<UserSettings> } = {},
) {
  const composition = await testShell().composition.opened();
  // A reader past the onboarding, unless the test draws it over the tabs.
  if (over === null) await composition.onboarding.finish();
  const shell = testShell({
    composition: opened(composition),
    settings: await settingsAt(settings),
    remoteSwitches: switchedTo(editionInEffect),
  });
  return renderApp(
    {
      _layout: () => (
        <>
          <EditionTabs screenOptions={{ headerShown: false }} />
          {over}
        </>
      ),
      '(home)/_layout': homeLayout,
      '(home)/index': () => <Text>Feed</Text>,
      '(home)/curated-collection/[collectionId]': () => <Text>Curated Collection</Text>,
      '(home)/curated-collections': () => <Text>Curated Collections</Text>,
      '(home)/categories': () => <Text>Categories</Text>,
      '(home)/category/[categoryId]': () => <Text>Category</Text>,
      '(home)/word/[entryId]': () => <Text>Previous Word</Text>,
      feed: () => <Text>Feed opened</Text>,
      'game/_layout': () => <ScreenStack />,
      'game/index': () => <Text>Games</Text>,
      'game/crossword': () => <Text>Crossword</Text>,
      'mix/_layout': mixLayout,
      'mix/index': () => <Text>My Mix</Text>,
      'mix/category/[categoryId]': () => <Text>Category in Mix</Text>,
      'saved/_layout': () => <ScreenStack />,
      'saved/index': () => <Text>Saved</Text>,
      'settings/_layout': settingsLayout,
      'settings/profile': () => <Text>Profile</Text>,
      'settings/index': () => <Text>Settings</Text>,
      'entry/_layout': () => <ScreenStack />,
      'entry/[entryId]': () => <Text>Entry</Text>,
      'search/_layout': () => <ScreenStack />,
      'search/index': () => <Text>Search</Text>,
      'search/[entryId]': () => <Text>Entry from Search</Text>,
      'own-word/[ownWordId]': () => <Text>Own Word</Text>,
      'correction-type/[type]': () => <Text>Correction Type</Text>,
      'curated-collection-feed/[collectionId]': () => <Text>Curated Collection Feed</Text>,
      'category-feed/[categoryId]': () => <Text>Category Feed</Text>,
      'correction-categories': () => <Text>Correction Categories</Text>,
      'correction-category/[categoryId]': () => <Text>Correction Category</Text>,
      ...screens,
    },
    { shell, initialUrl: url, insets },
  );
}

const tabs = editionStrings.tabs;

beforeEach(() => {
  jest.useFakeTimers();
  mockBack = createFakeDeviceBack();
});

afterEach(() => {
  jest.useRealTimers();
  screenSettled();
});

/** The test ids of the tab buttons on screen, in their order. */
function tabButtons() {
  return screen.getAllByTestId(/^tab-[a-z]+$/).map((button) => String(button.props['testID']));
}

/** Whether a view around `node` has the style. */
function barAround(
  node: ReturnType<typeof screen.getByTestId>,
  style: { backgroundColor: string },
) {
  for (let at = node.parent; at !== null; at = at.parent) {
    const drawn = StyleSheet.flatten(at.props['style'] as object) as {
      backgroundColor?: string;
    } | null;
    if (drawn?.backgroundColor === style.backgroundColor) return true;
  }
  return false;
}

/** Runs an action, and lets the navigators finish it. */
async function settle(action: () => unknown) {
  await act(async () => {
    await action();
    await jest.runAllTimersAsync();
  });
}

describe('the tab bar', () => {
  it('names the tabs as the board: «Стрічка · Ігри · Мікс · Збережене · Профіль»', async () => {
    await renderTabs('/');

    expect(screen.getByText('Feed')).toBeOnTheScreen();
    for (const name of [tabs.home, tabs.game, tabs.mix, tabs.saved, tabs.profile]) {
      expect(screen.getByText(name)).toBeVisible();
    }
  });

  it('lies under what a screen draws over every screen, as the answer panel, which keeps the app around the tabs', async () => {
    const App = createContext('no app');
    const Panel = () => <Text>{`Panel in ${useContext(App)}`}</Text>;
    await renderTabs('/', edition, {
      _layout: () => (
        <App value="the app">
          <EditionTabs screenOptions={{ headerShown: false }} />
        </App>
      ),
      '(home)/index': () => (
        <OverScreen covers>
          <Panel />
        </OverScreen>
      ),
    });

    expect(screen.getByTestId('tab-home', { includeHiddenElements: true })).toBeTruthy();
    const drawn = JSON.stringify(screen.toJSON());
    expect(drawn.indexOf('tab-home')).toBeGreaterThan(-1);
    expect(drawn.indexOf('Panel in the app')).toBeGreaterThan(drawn.lastIndexOf('tab-settings'));
    // VoiceOver skips the tabs it covers.
    expect(screen.queryByTestId('tab-home')).toBeNull();
  });

  it('shows five tabs in order, «Мікс» in the centre, while the Game is on (CONTEXT.md, Mix)', async () => {
    await renderTabs('/');

    expect(tabButtons()).toEqual(['tab-home', 'tab-game', 'tab-mix', 'tab-saved', 'tab-settings']);
  });

  it('shows four tabs, without «Ігри», while the Game is off', async () => {
    await renderTabs('/', {
      ...edition,
      isFeatureEnabled: (feature) => feature !== 'game' && edition.isFeatureEnabled(feature),
    });

    expect(tabButtons()).toEqual(['tab-home', 'tab-mix', 'tab-saved', 'tab-settings']);
    expect(screen.queryByText(tabs.game)).toBeNull();
  });

  it('shows the four tabs of before, without «Мікс», while the mixTab switch is off', async () => {
    await renderTabs('/', {
      ...edition,
      isFeatureEnabled: (feature) => feature !== 'mixTab' && edition.isFeatureEnabled(feature),
    });

    expect(tabButtons()).toEqual(['tab-home', 'tab-game', 'tab-saved', 'tab-settings']);
    expect(screen.queryByText(tabs.mix)).toBeNull();
  });

  it('opens «Мій Мікс» on the centre tab, with the tab bar over it', async () => {
    await renderTabs('/');
    await settle(() => fireEvent.press(screen.getByText(tabs.mix)));

    expect(await screen.findByText('My Mix')).toBeOnTheScreen();
    expect(screen.getByText(tabs.mix)).toBeVisible();
  });

  it('reads the centre tab to VoiceOver as the third of five', async () => {
    await renderTabs('/');

    expect(screen.getByTestId('tab-mix').props['accessibilityLabel']).toBe(
      `${tabs.mix}, вкладка 3 з 5`,
    );
  });

  it('opens the Profile on the fourth tab', async () => {
    await renderTabs('/');
    await settle(() => fireEvent.press(screen.getByText(tabs.profile)));

    expect(await screen.findByText('Profile')).toBeOnTheScreen();
    expect(screen.getByText(tabs.profile)).toBeVisible();
  });

  it('opens the Profile after a Settings screen was opened from the Feed', async () => {
    await renderTabs('/feed', edition, { 'settings/mix': () => <Text>Mix settings</Text> });
    await settle(() => {
      router.push('/settings/mix');
    });
    expect(await screen.findByText('Mix settings')).toBeOnTheScreen();
    await settle(() => {
      router.back();
    });
    await settle(() => fireEvent.press(screen.getByText(tabs.profile)));

    expect(await screen.findByText('Profile')).toBeOnTheScreen();
  });

  it('opens Settings on the fourth tab while the Profile is off', async () => {
    await renderTabs('/', {
      ...edition,
      isFeatureEnabled: (feature) => feature !== 'profile' && edition.isFeatureEnabled(feature),
    });
    await settle(() => fireEvent.press(screen.getByText(editionStrings.settings.title)));

    expect(await screen.findByText('Settings')).toBeOnTheScreen();
  });

  it('lays out an item for each tab shown and the screen in focus only, not for the hidden routes (app pass 06.12)', async () => {
    await renderTabs('/feed');

    // The bar builds a link per item on every render; the 12 routes without a button need none.
    const items = screen.getByTestId('tab-home').parent?.parent?.children ?? [];
    expect(items).toHaveLength(6);
  });

  it('focuses the Feed, with no button of its own, and leaves it from a tab', async () => {
    await renderTabs('/feed');
    await settle(() => fireEvent.press(screen.getByText(tabs.saved)));

    expect(await screen.findByText('Saved')).toBeVisible();
    expect(tabButtons()).toEqual(['tab-home', 'tab-game', 'tab-mix', 'tab-saved', 'tab-settings']);
  });

  it('shows on the first screen of a tab', async () => {
    await renderTabs('/');
    await settle(() => fireEvent.press(screen.getByText(tabs.saved)));

    expect(await screen.findByText('Saved')).toBeOnTheScreen();
    expect(screen.getByText(tabs.saved)).toBeVisible();
  });

  it.each([
    ['/entry/w_one', 'Entry'],
    ['/search', 'Search'],
    ['/correction-type/surzhyk', 'Correction Type'],
    ['/own-word/own-abc', 'Own Word'],
    ['/curated-collection/cc_one', 'Curated Collection'],
    ['/curated-collections', 'Curated Collections'],
    ['/curated-collection-feed/cc_one', 'Curated Collection Feed'],
    ['/categories', 'Categories'],
    ['/category/emotions-character', 'Category'],
    ['/category-feed/emotions-character', 'Category Feed'],
    ['/correction-categories', 'Correction Categories'],
    ['/correction-category/everyday', 'Correction Category'],
    ['/game/crossword', 'Crossword'],
    ['/settings', 'Settings'],
  ])('hides over a screen pushed off the tabs: %s', async (url, shown) => {
    await renderTabs(url);

    expect(await screen.findByText(shown)).toBeOnTheScreen();
    expect(screen.queryByText(tabs.home)).toBeNull();
  });

  it.each([
    ['/correction-type/surzhyk', 'Correction Type'],
    ['/own-word/own-abc', 'Own Word'],
    ['/curated-collection/cc_one', 'Curated Collection'],
    ['/curated-collections', 'Curated Collections'],
    ['/curated-collection-feed/cc_one', 'Curated Collection Feed'],
    ['/categories', 'Categories'],
    ['/category/emotions-character', 'Category'],
    ['/category-feed/emotions-character', 'Category Feed'],
    ['/correction-categories', 'Correction Categories'],
    ['/correction-category/everyday', 'Correction Category'],
  ])('opens a screen off the tabs from the Dashboard: %s', async (url, shown) => {
    await renderTabs('/');
    await settle(() => {
      router.push(url);
    });

    expect(await screen.findByText(shown)).toBeOnTheScreen();
  });
});

type Node = ReturnType<typeof screen.getByText>;

/** The styles of `node` and the views that hold it, from the node outwards. */
function stylesAround(node: Node) {
  const styles = [];
  for (let at: Node | null = node; at !== null; at = at.parent)
    styles.push(StyleSheet.flatten(at.props['style'] as Parameters<typeof StyleSheet.flatten>[0]));
  return styles;
}

/** The room the views around `node` keep under it. */
function roomUnder(node: Node): number {
  return stylesAround(node).reduce(
    (room, style) => room + (typeof style?.paddingBottom === 'number' ? style.paddingBottom : 0),
    0,
  );
}

describe('the room of the tab bar (owner, 16.11)', () => {
  // The tabs, 56 points, sit 12 points lower than the navigator's bar of 49 over the home indicator put them.
  const bar = 49 + 34 - 12;

  it('sits 12 points lower, over the screens, which keep their height when a push hides it', async () => {
    await renderTabs('/');

    expect(stylesAround(screen.getByTestId('tab-home'))).toContainEqual(
      expect.objectContaining({ position: 'absolute', height: bar }),
    );
  });

  it.each([
    ['/', 'Feed'],
    ['/feed', 'Feed opened'],
    ['/saved', 'Saved'],
    ['/game', 'Games'],
    ['/settings/profile', 'Profile'],
  ])('keeps the first screen of a tab clear of it: %s', async (url, shown) => {
    await renderTabs(url);

    expect(roomUnder(await screen.findByText(shown))).toBe(bar);
  });

  it.each([
    ['/game/crossword', 'Crossword'],
    ['/settings', 'Settings'],
    ['/entry/w_one', 'Entry'],
    ['/categories', 'Categories'],
  ])('gives a screen it hides over the whole height: %s', async (url, shown) => {
    await renderTabs(url);

    expect(roomUnder(await screen.findByText(shown))).toBe(0);
  });
});

/** The «Ігри» buttons drawn, hidden ones too, and how many of them a hidden bar holds. */
function gameButtons() {
  const buttons = screen.getAllByTestId('tab-game', { includeHiddenElements: true });
  const shown = buttons.filter((button) =>
    stylesAround(button).every((style) => style?.display !== 'none'),
  );
  return { all: buttons.length, shown };
}

describe('the tab bar under a pushed screen (owner, 02.12)', () => {
  const bar = 49 + 34 - 12;

  it('lies in place under a screen pushed over the first screen, so the way back uncovers it', async () => {
    await renderTabs('/game');
    await settle(() => {
      router.push('/game/crossword');
    });

    expect(await screen.findByText('Crossword')).toBeOnTheScreen();
    const { shown } = gameButtons();
    expect(shown.map((button) => stylesAround(button))).toEqual([
      expect.arrayContaining([
        expect.objectContaining({ position: 'absolute', bottom: 0, height: bar }),
      ]),
    ]);
  });

  it("sits exactly where the tabs' own bar sits, outside the room the first screen keeps for it", async () => {
    await renderTabs('/game');
    const own = roomUnder(gameButtons().shown[0] ?? screen.getByTestId('tab-game'));
    await settle(() => {
      router.push('/game/crossword');
    });

    await screen.findByText('Crossword');
    expect(gameButtons().shown.map((button) => roomUnder(button))).toEqual([own]);
  });

  it("gives its place back to the tabs' own bar once the screen has closed", async () => {
    await renderTabs('/game');
    await settle(() => {
      router.push('/game/crossword');
    });
    await settle(() => {
      router.back();
    });

    expect(await screen.findByText('Games')).toBeOnTheScreen();
    expect(gameButtons()).toEqual({ all: 1, shown: [expect.anything()] });
  });
});

/** The native screen showing `text` settles in view, as at the end of its transition. */
function appeared(text: string) {
  return transitioned(text, 'appear');
}

/** The native screen showing `text` comes into view, or goes out of it, as at the end of its transition. */
async function transitioned(text: string, to: 'appear' | 'disappear') {
  let node = screen.getByText(text, { includeHiddenElements: true }).parent;
  while (node !== null && node.type !== 'RNSScreen') node = node.parent;
  if (node === null) throw new Error(`No native screen around «${text}»`);
  const native = node;
  await settle(() => fireEvent(native, to, { nativeEvent: {} }));
}

describe('the tab bar under a closing screen (owner, 03.12)', () => {
  async function pushedAndBack() {
    await renderTabs('/game');
    await settle(() => {
      router.push('/game/crossword');
    });
    await appeared('Crossword');
    await settle(() => {
      router.back();
    });
  }

  it("stays under the screen closing over the first screen, the tabs' own bar hidden", async () => {
    await pushedAndBack();

    expect(gameButtons()).toEqual({ all: 2, shown: [expect.anything()] });
  });

  it("comes back as the tabs' own bar once the first screen has settled in view", async () => {
    await pushedAndBack();
    await appeared('Games');

    expect(gameButtons()).toEqual({ all: 1, shown: [expect.anything()] });
  });
});

/** The shipped Edition with the «Стрічка» tab leading to the Dashboard, as it used to. */
const feedTabOff: Edition = {
  ...edition,
  isFeatureEnabled: (feature) => feature !== 'feedTab' && edition.isFeatureEnabled(feature),
};

describe('the «Стрічка» tab', () => {
  it('opens the Feed from the Dashboard', async () => {
    await renderTabs('/');
    await settle(() => fireEvent.press(screen.getByText(tabs.home)));

    expect(await screen.findByText('Feed opened')).toBeVisible();
    expect(screen.queryByText('Feed')).toBeNull();
  });

  it('opens the Feed from another tab', async () => {
    await renderTabs('/saved');
    await settle(() => fireEvent.press(screen.getByText(tabs.home)));

    expect(await screen.findByText('Feed opened')).toBeVisible();
    expect(screen.queryByText('Feed')).toBeNull();
  });

  it('keeps the Feed on a tap on the Feed', async () => {
    await renderTabs('/feed');
    await settle(() => fireEvent.press(screen.getByText(tabs.home)));

    expect(screen.getByText('Feed opened')).toBeVisible();
    expect(screen.queryByText('Feed')).toBeNull();
  });

  it('draws its bar see-through in the dark look over a Feed Background, and as the Theme elsewhere', async () => {
    const { light, dark } = editionTokens.colors;
    await renderTabs(
      '/feed',
      edition,
      {},
      {
        settings: { theme: 'light', feedBackground: 'osin' },
      },
    );
    expect(screen.getByText(tabs.home)).toHaveStyle({ color: dark.ink });
    const { brightest = 0 } =
      editionTokenFile.feedBackgrounds?.find(({ id }) => id === 'osin') ?? {};
    const bar = { backgroundColor: withAlpha(dark.background, photoScrim(dark, brightest).bar) };
    expect(barAround(screen.getByTestId('tab-home'), bar)).toBe(true);

    await settle(() => fireEvent.press(screen.getByText(tabs.saved)));
    expect(screen.getByText(tabs.saved)).toHaveStyle({ color: light.ink });
    expect(barAround(screen.getByTestId('tab-home'), bar)).toBe(false);
  });

  it('brings the reader back to the Feed they left, not a new one', async () => {
    function FeedAt() {
      const [card, setCard] = useState(0);
      return (
        <Text
          onPress={() => {
            setCard((at) => at + 1);
          }}
        >{`Card ${String(card)}`}</Text>
      );
    }
    await renderTabs('/feed', edition, { feed: FeedAt });
    await settle(() => fireEvent.press(screen.getByText('Card 0')));
    await settle(() => fireEvent.press(screen.getByText('Card 1')));
    await settle(() => fireEvent.press(screen.getByText(tabs.game)));
    await settle(() => undefined);

    await settle(() => fireEvent.press(screen.getByText(tabs.home)));

    expect(screen.getByText('Card 2')).toBeVisible();
  });

  it.each([
    ['/', 'Feed'],
    ['/category/arts', 'Category'],
    ['/correction-type/surzhyk', 'Correction Type'],
  ])('leaves every tab unselected over the Dashboard and its screens: %s', async (url, shown) => {
    await renderTabs('/');
    if (url !== '/') await openInTurn(url);

    expect(screen.getByText(shown)).toBeVisible();
    const buttons = screen.getAllByTestId(/^tab-[a-z]+$/, { includeHiddenElements: true });
    expect(buttons.length).toBeGreaterThanOrEqual(5);
    for (const button of buttons) expect(button).not.toBeSelected();
  });

  it('is unselected again once the reader is back on the Dashboard', async () => {
    await renderTabs('/');
    await openInTurn('/feed', '/');

    expect(screen.getByText('Feed')).toBeVisible();
    expect(screen.getByTestId('tab-home')).not.toBeSelected();
  });

  it('shows as selected while the Feed is on screen', async () => {
    await renderTabs('/');
    await settle(() => fireEvent.press(screen.getByText(tabs.home)));

    expect(await screen.findByText('Feed opened')).toBeVisible();
    expect(screen.getByTestId('tab-home')).toBeSelected();
  });

  it('shows as selected when the app opens on the Feed', async () => {
    await renderTabs('/feed');

    expect(await screen.findByText('Feed opened')).toBeVisible();
    expect(screen.getByTestId('tab-home')).toBeSelected();
    expect(screen.getByTestId('tab-saved')).not.toBeSelected();
  });

  it('shows as not selected once another tab is opened from the Feed', async () => {
    await renderTabs('/feed');
    await settle(() => fireEvent.press(screen.getByText(tabs.saved)));

    expect(await screen.findByText('Saved')).toBeVisible();
    expect(screen.getByTestId('tab-home')).not.toBeSelected();
    expect(screen.getByTestId('tab-saved')).toBeSelected();
  });

  it('shows as not selected over the Feed with the Feed tab off', async () => {
    await renderTabs('/feed', feedTabOff);

    expect(await screen.findByText('Feed opened')).toBeVisible();
    expect(screen.getByTestId('tab-home')).not.toBeSelected();
  });

  it('opens the Dashboard with the Feed tab off', async () => {
    await renderTabs('/feed', feedTabOff);
    await settle(() => fireEvent.press(screen.getByText(tabs.home)));

    expect(await screen.findByText('Feed')).toBeVisible();
  });
});

/** How far a tab's screen still stands off its place as it enters. */
/** Opens each of `hrefs` in turn, as a tap on a tile or a card pushes it. */
async function openInTurn(...hrefs: string[]) {
  for (const href of hrefs) {
    await settle(() => {
      router.push(href);
    });
  }
}

describe('the Dashboard on a return to it (owner 28.12)', () => {
  /** The Dashboard over a list that notes where it is told to scroll. */
  async function renderDashboard() {
    const scrollTo = jest.fn();
    function Dashboard() {
      useTopOnReturn({ current: { scrollTo } });
      return <Text>Feed</Text>;
    }
    await renderTabs('/', edition, { '(home)/index': Dashboard });
    scrollTo.mockClear();
    return scrollTo;
  }
  const top = { y: 0, animated: false };

  it.each([
    [
      'Back from a screen pushed over it',
      '/category/arts',
      () => {
        router.back();
      },
    ],
    [
      'Back from the Feed',
      '/feed',
      () => {
        router.back();
      },
    ],
    [
      'the logo of the Feed',
      '/feed',
      () => {
        router.push('/');
      },
    ],
    [
      'Back from another tab',
      '/saved',
      () => {
        router.back();
      },
    ],
    [
      'a link home from another tab',
      '/game',
      () => {
        router.navigate('/');
      },
    ],
  ])('stands at its top: %s', async (_way, href, goHome) => {
    const scrollTo = await renderDashboard();
    await openInTurn(href);
    scrollTo.mockClear();
    await settle(goHome);

    expect(screen.getByText('Feed')).toBeVisible();
    expect(scrollTo).toHaveBeenCalledWith(top);
  });

  it('is at its top already while the screen over it covers it, so a back swipe shows no jump', async () => {
    const scrollTo = await renderDashboard();
    await openInTurn('/category/arts');
    expect(scrollTo).not.toHaveBeenCalled();
    await transitioned('Feed', 'disappear');

    expect(scrollTo).toHaveBeenCalledWith(top);
  });

  it('keeps its place under a system screen the reader never left it for', async () => {
    const scrollTo = await renderDashboard();
    await transitioned('Feed', 'disappear');
    await transitioned('Feed', 'appear');

    expect(scrollTo).not.toHaveBeenCalled();
  });
});

describe('the way back from a screen no tab leads to (owner 15.11)', () => {
  it('leads from a Word of a Category back to the Category, not to the Dashboard', async () => {
    await renderTabs('/');
    await openInTurn('/category/arts', '/category-feed/arts?from=w_1');
    await settle(() => {
      router.back();
    });

    expect(screen.getByText('Category')).toBeVisible();
  });

  it('leads from a Correction of a Category back to the Category', async () => {
    await renderTabs('/');
    await openInTurn('/correction-category/grammar', '/search/c_1?back=Grammar');
    await settle(() => {
      router.back();
    });

    expect(screen.getByText('Correction Category')).toBeVisible();
  });

  it('leads from a Category back to the Categories it was opened from', async () => {
    await renderTabs('/');
    await openInTurn('/categories', '/category/arts');
    await settle(() => {
      router.back();
    });

    expect(screen.getByText('Categories')).toBeVisible();
  });

  it('leads from Search back to the Feed it was opened from', async () => {
    await renderTabs('/');
    await openInTurn('/feed', '/search');
    await settle(() => {
      router.back();
    });

    expect(screen.getByText('Feed opened')).toBeVisible();
  });

  it('leads back from a screen of another tab to the Dashboard last', async () => {
    await renderTabs('/');
    await openInTurn('/category/arts', '/category-feed/arts?from=w_1');
    await settle(() => {
      router.back();
    });
    await settle(() => {
      router.back();
    });

    expect(screen.getByText('Feed')).toBeVisible();
  });
});

type App = Awaited<ReturnType<typeof renderTabs>>;

/** The screens on a tab's own stack, bottom first: the ones a back swipe or «Назад» pops in turn. */
function stackOf(app: App, tab: string): string[] {
  const tabs = app.getRouterState()?.routes[0]?.state;
  const route = tabs?.routes.find(({ name }) => name === tab);
  return (route?.state?.routes ?? []).map(({ name }) => name);
}

describe('the edge back swipe from a screen the Dashboard opens (owner 18.12)', () => {
  it.each([
    ['/categories', 'categories', 'Categories'],
    ['/category/arts', 'category/[categoryId]', 'Category'],
    ['/curated-collection/cc_one', 'curated-collection/[collectionId]', 'Curated Collection'],
    ['/curated-collections', 'curated-collections', 'Curated Collections'],
    ['/word/w_1?back=Previous', 'word/[entryId]', 'Previous Word'],
  ])('pushes %s on the stack of «Стрічка», over the Dashboard', async (url, name, shown) => {
    const app = await renderTabs('/');
    await openInTurn(url);

    expect(screen.getByText(shown)).toBeVisible();
    expect(stackOf(app, '(home)')).toEqual(['index', name]);
    expect(screen.queryByTestId('tab-home')).toBeNull();
  });

  it.each([
    ['/categories', 'categories'],
    ['/category/arts', 'category/[categoryId]'],
    ['/curated-collection/cc_one', 'curated-collection/[collectionId]'],
    ['/word/w_1', 'word/[entryId]'],
  ])('opens a link to %s over the Dashboard, so it has a way back', async (url, name) => {
    const app = await renderTabs(url);

    expect(stackOf(app, '(home)')).toEqual(['index', name]);
  });

  it('pops back to the Dashboard with its tab bar', async () => {
    const app = await renderTabs('/');
    await openInTurn('/category/arts');
    await settle(() => {
      router.back();
    });
    await appeared('Feed');

    expect(stackOf(app, '(home)')).toEqual(['index']);
    expect(screen.getByText('Feed')).toBeVisible();
    expect(screen.getByTestId('tab-home')).toBeVisible();
  });

  it('pops a Category back to the Categories, and a Curated Collection back to their grid', async () => {
    const app = await renderTabs('/');
    await openInTurn('/categories', '/category/arts');
    expect(stackOf(app, '(home)')).toEqual(['index', 'categories', 'category/[categoryId]']);
    await settle(() => {
      router.back();
    });
    expect(screen.getByText('Categories')).toBeVisible();

    await openInTurn('/', '/curated-collections', '/curated-collection/cc_one');
    await settle(() => {
      router.back();
    });
    expect(screen.getByText('Curated Collections')).toBeVisible();
  });

  it('pushes a Category «Мікс» opens on the stack of «Мікс», so the way back leads to it', async () => {
    const app = await renderTabs('/mix');
    await openInTurn('/mix/category/arts');

    expect(stackOf(app, 'mix')).toEqual(['index', 'category/[categoryId]']);
    await settle(() => {
      router.back();
    });
    expect(screen.getByText('My Mix')).toBeVisible();
  });
});

function shiftOf(tab: string) {
  return (
    getAnimatedStyle(screen.getByTestId(`${tab}-enter-content`)) as {
      transform?: { translateX?: number }[];
    }
  ).transform?.find((step) => step.translateX !== undefined)?.translateX;
}

describe('the entrance of a tab', () => {
  it('brings the Feed to rest on the first open', async () => {
    await renderTabs('/');
    await settle(() => undefined);

    expect(shiftOf('(home)')).toBe(0);
  });

  it('brings a tab to rest each time it is opened again', async () => {
    await renderTabs('/', feedTabOff);
    await settle(() => fireEvent.press(screen.getByText(tabs.saved)));
    await settle(() => fireEvent.press(screen.getByText(tabs.home)));
    // The tab comes back on screen a step after the press; its entrance runs from there.
    await settle(() => undefined);

    expect(shiftOf('(home)')).toBe(0);
  });
});

/** A value the Saved screen of the test reads, as a screen reads a source of the Core. */
function counterSource() {
  let value = 0;
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read: () => value,
    bump() {
      value += 1;
      for (const listener of listeners) listener();
    },
  };
}

describe('a tab out of sight (memory pass, 19.11)', () => {
  it('keeps a screen pushed on its stack while another tab is in sight (owner 18.12)', async () => {
    const app = await renderTabs('/game');
    await openInTurn('/game/crossword', '/correction-type/surzhyk');
    await settle(() => {
      router.back();
    });

    expect(stackOf(app, 'game')).toEqual(['index', 'crossword']);
    expect(screen.getByText('Crossword')).toBeVisible();
  });

  it('stays still while what it shows changes, and catches up when it comes back', async () => {
    const source = counterSource();
    let renders = 0;
    function SavedReading() {
      renders += 1;
      const value = useSyncExternalStore(source.subscribe, source.read);
      return <Text>{`Saved ${String(value)}`}</Text>;
    }
    await renderTabs('/saved', edition, { 'saved/index': SavedReading });
    await settle(() => fireEvent.press(screen.getByText(tabs.profile)));
    // The Saved goes into hiding once the Profile has entered.
    await settle(() => undefined);

    const before = renders;
    await settle(() => {
      source.bump();
      source.bump();
    });
    expect(renders).toBe(before);

    await settle(() => fireEvent.press(screen.getByText(tabs.saved)));
    expect(screen.getByText('Saved 2')).toBeVisible();
  });

  it('stays in sight until the screen that took its place has entered (27.11 pass)', async () => {
    const source = counterSource();
    let renders = 0;
    function SavedReading() {
      renders += 1;
      const value = useSyncExternalStore(source.subscribe, source.read);
      return <Text>{`Saved ${String(value)}`}</Text>;
    }
    await renderTabs('/saved', edition, { 'saved/index': SavedReading });
    await act(async () => {
      await fireEvent.press(screen.getByText(tabs.profile));
      await jest.advanceTimersByTimeAsync(motion.screen.duration / 2);
    });

    const midway = renders;
    await act(async () => {
      source.bump();
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(renders).toBeGreaterThan(midway);

    await settle(() => undefined);
    const atRest = renders;
    await settle(() => {
      source.bump();
    });
    expect(renders).toBe(atRest);
  });

  it('learns it is out of sight before it stays still', async () => {
    const seen: boolean[] = [];
    function SavedFocus() {
      const focused = useIsFocused();
      seen.push(focused);
      return <Text>Saved</Text>;
    }
    await renderTabs('/saved', edition, { 'saved/index': SavedFocus });
    await settle(() => fireEvent.press(screen.getByText(tabs.profile)));

    expect(seen.at(-1)).toBe(false);
  });
});

describe("Android's Back on a tab's first screen (owner, 25.12)", () => {
  /** Presses Back, and lets the navigators finish what it does. */
  async function pressBack() {
    await settle(() => {
      mockBack.press();
    });
  }

  it('goes to the tab opened before, and leaves the app from the first tab of the history', async () => {
    await renderTabs('/');
    await settle(() => fireEvent.press(screen.getByText(tabs.game)));
    await settle(() => fireEvent.press(screen.getByText(tabs.saved)));
    expect(await screen.findByText('Saved')).toBeVisible();

    await pressBack();
    expect(screen.getByText('Games')).toBeVisible();
    expect(mockBack.left).toBe(0);

    await pressBack();
    expect(screen.getByText('Feed')).toBeVisible();
    expect(mockBack.left).toBe(0);

    await pressBack();
    expect(mockBack.left).toBe(1);
  });

  it.each(['/feed', '/settings'])(
    'goes back from the Game to the Feed opened by its link over %s',
    async (start) => {
      await renderTabs(start);
      await settle(() => {
        router.navigate('/feed');
      });
      await settle(() => fireEvent.press(screen.getByText(tabs.game)));
      await settle(() => fireEvent.press(screen.getByText(tabs.saved)));

      await pressBack();
      expect(screen.getByText('Games')).toBeVisible();
      await pressBack();

      expect(screen.getByText('Feed opened')).toBeVisible();
      expect(mockBack.left).toBe(0);
    },
  );

  it('leaves the app from a tab with no tab opened before it', async () => {
    await renderTabs('/saved');

    await pressBack();

    expect(mockBack.left).toBe(1);
    expect(screen.getByText('Saved')).toBeOnTheScreen();
  });
});

describe("Android's Back over the onboarding (review 26.12)", () => {
  /** Presses Back, and lets the navigators finish what it does. */
  async function pressBack() {
    await settle(() => {
      mockBack.press();
    });
  }
  const step = (number: number) => screen.queryByLabelText(new RegExp(`^Крок ${String(number)} з`));

  it('goes one step back after the navigation changed under the onboarding, and never leaves the app', async () => {
    await renderTabs('/', edition, {}, { over: <Onboarding /> });
    await settle(() => fireEvent.press(screen.getByTestId('onboarding-start')));
    expect(step(2)).toBeTruthy();

    // A link or a late Feature Switch changes the navigation under the onboarding.
    await settle(() => {
      router.navigate('/saved');
    });
    await pressBack();

    expect(step(1)).toBeTruthy();
    expect(mockBack.left).toBe(0);
  });

  it('leaves the app from the first step, whatever the tabs hold', async () => {
    await renderTabs('/', edition, {}, { over: <Onboarding /> });
    await settle(() => {
      router.navigate('/saved');
    });

    await pressBack();

    expect(step(1)).toBeTruthy();
    expect(mockBack.left).toBe(1);
  });
});

describe('«Грати зараз» on the stats sheet', () => {
  const statsOnFeed = { '(home)/index': () => <StatsPillAndSheet /> };
  const stats = editionStrings.stats;

  async function openStats() {
    await settle(() => fireEvent.press(screen.getByTestId('stats-pill')));
    await layOutSheets();
    await settle(() => undefined);
  }

  it('closes the sheet and opens the Game tab, with no Game started', async () => {
    await renderTabs('/', edition, statsOnFeed);
    await openStats();

    await settle(() => fireEvent.press(screen.getByRole('button', { name: stats.playNow })));

    expect(await screen.findByText('Games')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: stats.playNow })).not.toBeOnTheScreen();
  });

  it('is left out while the Game is off', async () => {
    await renderTabs(
      '/',
      {
        ...edition,
        isFeatureEnabled: (feature) => feature !== 'game' && edition.isFeatureEnabled(feature),
      },
      statsOnFeed,
    );
    await openStats();

    expect(screen.getByTestId('stats-sheet-close')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: stats.playNow })).not.toBeOnTheScreen();
  });
});

describe('a link to an Entry after «Назад» from the Entry before it', () => {
  /** The Entry route's place, which draws the id it opened with. */
  function EntryById() {
    const { entryId } = useLocalSearchParams<{ entryId?: string }>();
    return <Text>{`Entry ${String(entryId)}`}</Text>;
  }

  it.each([
    ['another Entry', 'w_2'],
    ['the same Entry', 'w_1'],
  ])('opens %s, and «Назад» leads to the Dashboard again', async (_, entryId) => {
    const links = createLinkRelay();
    await renderTabs('/', edition, {
      _layout: () => (
        <>
          <NotificationTaps onTap={() => () => undefined} onWidgetLink={links.listen} />
          <EditionTabs screenOptions={{ headerShown: false }} />
        </>
      ),
      'entry/[entryId]': EntryById,
    });
    await settle(() => {
      links.open('/entry/w_1?from=widget');
    });
    // The Entry goes into hiding once the Dashboard has entered.
    await settle(() => {
      router.back();
    });
    await settle(() => {
      links.open(`/entry/${entryId}?from=widget`);
    });

    expect(screen.getByText(`Entry ${entryId}`)).toBeVisible();
    await settle(() => {
      router.back();
    });
    expect(screen.getByText('Feed')).toBeVisible();
  });
});
