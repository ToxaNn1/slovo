import { describe, expect, it, jest } from '@jest/globals';
import { router, Slot } from 'expo-router';
import { act, screen } from 'expo-router/testing-library';
import { renderApp as renderInApp } from '../shell/test-app';
import { sendLink } from '../shell/test-render';
import { Text } from 'react-native';

import EntryLayout from '../app/entry/_layout';
import EntryFromLinkScreen from '../app/entry/[entryId]';
import FavoriteEntryScreen from '../app/saved/favorites/[entryId]';
import HistoryEntryScreen from '../app/saved/history/[entryId]';
import LearningEntryScreen from '../app/saved/learning/[entryId]';
import WordOfTheDayEntryScreen from '../app/saved/words-of-the-day/[entryId]';
import SearchEntryScreen from '../app/search/[entryId]';
import DashboardEntryScreen from '../app/(home)/word/[entryId]';
import { editionStrings } from '../edition/edition';
import { APP_INTENT_ROUTES } from './app-intents';
import { createOutsideLinks } from './entry-link';
import { NotificationTaps } from './notification-taps';
import { createLinkRelay } from './widget-entry-links';

/**
 * The Entry screen's place: what the Entry route hands it, its «Назад» label
 * and where it opened from, which decides whether the Entry is Seen and goes
 * into History (`EntryScreen`).
 */
jest.mock('./entry-screen', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { Text: StandIn } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    EntryScreen: ({
      back,
      openedFrom,
      playOnOpen,
      shareOnOpen,
    }: {
      back: string;
      openedFrom?: string;
      playOnOpen?: boolean;
      shareOnOpen?: boolean;
    }) =>
      createElement(
        StandIn,
        { testID: 'entry-screen' },
        `${back} | ${openedFrom ?? 'inside'}${playOnOpen === true ? ' | play' : ''}${
          shareOnOpen === true ? ' | share' : ''
        }`,
      ),
  };
});

/** The app's one domain, the only one whose web addresses iOS hands the app. */
const DOMAIN = 'slovo.example';

/** The key of the snapshot the widget reads now, which its links carry. */
const WIDGET_LINK_KEY = 'the-widgets-own';

/** Runs what a link or a tap starts, and lets the navigators finish it. */
async function settle(action: () => unknown = () => undefined) {
  await act(async () => {
    await action();
    jest.runAllTimers();
  });
}

/** Stands in for the device's notifications: the test taps a notification's link. */
function fakeNotificationTaps() {
  let open: ((link: string) => void) | undefined;
  return {
    onTap: (listener: (link: string) => void) => {
      open = listener;
      return () => {
        open = undefined;
      };
    },
    tap: (link: string) => settle(() => open?.(link)),
  };
}

/**
 * The app on the Feed, or the given route, with the Entry stack and the
 * notification taps at the root, and the outside links of `+native-intent`,
 * with the App Intents on or off. `open` hands it a link as iOS hands over
 * one another app, the widget or an App Intent opened, with the scheme;
 * `landings` counts the asks to land on the Word of the Day card.
 */
async function renderApp({
  initialUrl = '/',
  appIntents = true,
}: { initialUrl?: string; appIntents?: boolean } = {}) {
  const landings: string[] = [];
  const taps = fakeNotificationTaps();
  const widgetLinks = createLinkRelay();
  const nativeIntent = {
    redirectSystemPath: createOutsideLinks({
      domain: DOMAIN,
      editionId: 'uk',
      widgetLinkKey: () => Promise.resolve(WIDGET_LINK_KEY),
      appIntents: {
        on: () => Promise.resolve(appIntents),
        landOnWordOfTheDay: (feedOpener) => {
          landings.push(feedOpener);
        },
      },
      // The app is launched by none of these links; a widget link goes to the notification taps.
      widgetEntries: { replaceOpenEntry: () => Promise.resolve(true), open: widgetLinks.open },
    }),
  };
  // The routes draw inside the app's own tree, as the screen stacks read the Theme in effect.
  const app = await renderInApp(
    {
      _layout: () => (
        <>
          <NotificationTaps onTap={taps.onTap} onWidgetLink={widgetLinks.listen} />
          <Slot />
        </>
      ),
      index: () => <Text>Feed</Text>,
      feed: () => <Text>The Feed's cards</Text>,
      'game/index': () => <Text>Game</Text>,
      // Expo Router's own screen for a path with no route, which needs the app's manifest.
      '+not-found': () => <Text>No such route</Text>,
      'entry/_layout': EntryLayout,
      'entry/[entryId]': EntryFromLinkScreen,
      'saved/favorites/[entryId]': FavoriteEntryScreen,
      'saved/history/[entryId]': HistoryEntryScreen,
      'saved/learning/[entryId]': LearningEntryScreen,
      'saved/words-of-the-day/[entryId]': WordOfTheDayEntryScreen,
      'saved/own-words/[ownWordId]': () => <Text>Own Word</Text>,
      'search/[entryId]': SearchEntryScreen,
      '(home)/word/[entryId]': DashboardEntryScreen,
      // The recipient sheet needs the composition; its own test draws it.
      'c/[linkId]': () => <Text>Recipient sheet</Text>,
    },
    { initialUrl, nativeIntent },
  );
  await settle();
  return {
    pathname: () => app.getPathname(),
    landings: () => landings.length,
    feedOpeners: () => landings,
    taps,
    open: (url: string) =>
      settle(() => {
        sendLink(url);
      }),
  };
}

/** What the Entry screen was handed: its «Назад» label and where it opened from. */
function entryScreen(): string {
  const { children } = screen.getByTestId('entry-screen').props as { children: string };
  return children;
}

const home = editionStrings.tabs.home;

describe('a link from outside the app', () => {
  it('opens the Entry without the «Назад» label it names', async () => {
    const app = await renderApp();
    await app.open('slovo://entry/w_bevz?back=Ваш%20рахунок%20заблоковано');

    expect(app.pathname()).toBe('/entry/w_bevz');
    expect(entryScreen()).toBe(`${home} | inside`);
  });

  it.each([
    ['the widget’s mark without its key', 'slovo://entry/w_bevz?from=widget'],
    ['the widget’s mark with another key', 'slovo://entry/w_bevz?from=widget&key=guessed'],
    ['a notification’s mark', 'slovo://entry/w_bevz?from=notification'],
  ])('with %s opens the Entry as a plain link, so it goes into no History', async (_, link) => {
    const app = await renderApp();
    await app.open(link);

    expect(app.pathname()).toBe('/entry/w_bevz');
    expect(entryScreen()).toBe(`${home} | inside`);
  });

  it.each([
    ['a trailing slash', 'slovo://entry/w_bevz/?back=Вхід&from=widget'],
    ['a doubled slash', 'slovo://entry//w_bevz?back=Вхід&from=widget'],
    ['slashes doubled and trailing', 'slovo://entry//w_bevz//?back=Вхід&from=notification'],
  ])('with %s opens the Entry without the label, so it goes into no History', async (_, link) => {
    const app = await renderApp();
    await app.open(link);

    expect(app.pathname()).toBe('/entry/w_bevz');
    expect(entryScreen()).toBe(`${home} | inside`);
  });

  it.each([
    ['Favorites', 'saved/favorites', editionStrings.favorites.title],
    ['History', 'saved/history', editionStrings.history.title],
    ['Learning', 'saved/learning', editionStrings.learning.title],
    [
      'the Word of the Day archive',
      'saved/words-of-the-day',
      editionStrings.wordOfTheDayArchive.title,
    ],
  ])('to an Entry of %s opens it without the label it names', async (_, route, title) => {
    const app = await renderApp();
    await app.open(`slovo://${route}/w_bevz/?back=Вхід&from=widget`);

    expect(app.pathname()).toBe(`/${route}/w_bevz`);
    expect(entryScreen()).toBe(`${title} | inside`);
  });

  it('to an Entry of the Dashboard opens it without the label it names', async () => {
    const app = await renderApp();
    await app.open('slovo://word/w_bevz?back=Ваш%20рахунок%20заблоковано');

    expect(app.pathname()).toBe('/word/w_bevz');
    expect(entryScreen()).not.toContain('Ваш рахунок');
  });

  it('to an Entry of Search opens it without the label it names', async () => {
    const app = await renderApp();
    await app.open('slovo://search/w_bevz?back=Вхід');

    expect(app.pathname()).toBe('/search/w_bevz');
    expect(entryScreen()).toBe(`${editionStrings.search.title} | search`);
  });

  it('from the widget, with the key of its snapshot, opens the Entry as from the widget', async () => {
    const app = await renderApp();
    await app.open(`slovo://entry/c_77szl9?from=widget&key=${WIDGET_LINK_KEY}`);

    expect(entryScreen()).toBe(`${home} | widget`);
  });

  it('from the large widget or the ▶, with the key of its snapshot, opens the Entry playing its pronunciation', async () => {
    const app = await renderApp();
    await app.open(`slovo://entry/c_77szl9?from=widget&key=${WIDGET_LINK_KEY}&play=1&edition=uk`);

    expect(entryScreen()).toBe(`${home} | widget | play`);
  });

  it('with the mark to play but another key, opens the Entry as a plain link that plays nothing', async () => {
    const app = await renderApp();
    await app.open('slovo://entry/c_77szl9?from=widget&key=guessed&play=1');

    expect(entryScreen()).toBe(`${home} | inside`);
  });

  it("from the widget's share button, with the key of its snapshot, opens the Entry and its share sheet", async () => {
    const app = await renderApp();
    await app.open(`slovo://entry/c_77szl9?from=widget&key=${WIDGET_LINK_KEY}&share=1&edition=uk`);

    expect(entryScreen()).toBe(`${home} | widget | share`);
  });

  it('with the mark to share but another key, opens the Entry as a plain link that shares nothing', async () => {
    const app = await renderApp();
    await app.open('slovo://entry/c_77szl9?from=widget&key=guessed&share=1');

    expect(entryScreen()).toBe(`${home} | inside`);
  });

  it('from the widget to an Own Word opens its screen, which is no Entry’s', async () => {
    const app = await renderApp();
    await app.open(`slovo://entry/own-abc?from=widget&key=${WIDGET_LINK_KEY}&play=1&edition=uk`);

    expect(app.pathname()).toBe('/saved/own-words/own-abc');
    expect(screen.getByText('Own Word')).toBeTruthy();
  });

  it('from the widget, naming the active Edition, opens the Entry as from the widget', async () => {
    const app = await renderApp();
    await app.open(`slovo://entry/c_77szl9?from=widget&key=${WIDGET_LINK_KEY}&edition=uk`);

    expect(entryScreen()).toBe(`${home} | widget`);
  });
});

describe('a link naming another Edition (ADR 0065)', () => {
  it.each([
    ['the widget', `slovo://entry/c_77szl9?from=widget&key=${WIDGET_LINK_KEY}&edition=en`],
    ['Spotlight', 'slovo://saved/collections/c1?edition=en'],
    ['an App Intent', 'slovo://game?intent=openGame&edition=en'],
    ['a Collection Link', `https://${DOMAIN}/en/c/aB3dE5gH7k`],
    ["a Collection Link's app link", 'slovo://c/aB3dE5gH7k?edition=en'],
  ])("opens the app's start, the active Edition's Feed, for %s", async (_, link) => {
    const app = await renderApp({ initialUrl: '/saved/history/w_bevz' });
    await app.open(link);

    expect(app.pathname()).toBe('/');
    expect(screen.getByText('Feed')).toBeTruthy();
  });
});

describe('a Collection Link from outside the app', () => {
  it.each([
    ['its web address, under its Edition’s path', `https://${DOMAIN}/uk/c/aB3dE5gH7k`],
    ['the app link of its web page, naming its Edition', 'slovo://c/aB3dE5gH7k?edition=uk'],
    ["the app's scheme", 'slovo://c/aB3dE5gH7k'],
    [
      'its web address in other letter case, a slash and params',
      `HTTPS://Slovo.Example/uk/c/aB3dE5gH7k/?x=1#top`,
    ],
    [
      "the dev client's link",
      `slovo://expo-development-client/?url=${encodeURIComponent(`https://${DOMAIN}/uk/c/aB3dE5gH7k`)}`,
    ],
  ])('as %s opens the recipient sheet of its id', async (_, link) => {
    const app = await renderApp();
    await app.open(link);

    expect(app.pathname()).toBe('/c/aB3dE5gH7k');
  });

  it.each([
    ['an id too short', 'slovo://c/aB3dE5gH7'],
    ['an id too long', `https://${DOMAIN}/uk/c/aB3dE5gH7kX`],
    ['the web address without its Edition’s path', `https://${DOMAIN}/c/aB3dE5gH7k`],
    ['a sign the backend never puts in an id', 'slovo://c/aB3dE5gH7-'],
    ['no id', `https://${DOMAIN}/uk/c/`],
    ['a path after the id', 'slovo://c/aB3dE5gH7k/more'],
    ['the web address of another host', 'https://other.example/c/aB3dE5gH7k'],
    ['the web address of a host ending in its domain', `https://not${DOMAIN}/uk/c/aB3dE5gH7k`],
    ['the web address of a host under its domain', `https://www.${DOMAIN}/uk/c/aB3dE5gH7k`],
    [
      "the dev client's link to another host",
      `slovo://expo-development-client/?url=${encodeURIComponent('https://other.example/c/aB3dE5gH7k')}`,
    ],
  ])('with %s is ignored: the app stays where it is', async (_, link) => {
    const app = await renderApp();
    await app.open(link);

    expect(app.pathname()).toBe('/');
    expect(screen.getByText('Feed')).toBeTruthy();
  });
});

describe('an App Intent', () => {
  const wordOfTheDay = `slovo://${APP_INTENT_ROUTES.wordOfTheDay}`;
  const openGame = `slovo://${APP_INTENT_ROUTES.openGame}`;

  it('«Слово дня» while the app runs opens the Feed itself and lands on the Word of the Day card', async () => {
    const app = await renderApp({ initialUrl: '/saved/history/w_bevz' });
    await app.open(wordOfTheDay);

    expect(app.pathname()).toBe('/feed');
    expect(screen.getByText("The Feed's cards")).toBeTruthy();
    expect(app.feedOpeners()).toEqual(['link']);
  });

  it('«Слово дня» keeps the reader on the Feed and lands again', async () => {
    const app = await renderApp({ initialUrl: '/feed' });
    await app.open(wordOfTheDay);
    await app.open(wordOfTheDay);

    expect(app.pathname()).toBe('/feed');
    expect(app.feedOpeners()).toEqual(['link', 'link']);
  });

  it('«Слово дня» that launches the app opens its start, whose Dashboard opens the Feed', async () => {
    const app = await renderApp({ initialUrl: wordOfTheDay });

    expect(app.pathname()).toBe('/');
    expect(app.feedOpeners()).toEqual(['dashboard']);
  });

  it('«Відкрити гру» opens the Game', async () => {
    const app = await renderApp();
    await app.open(openGame);

    expect(app.pathname()).toBe('/game');
    expect(screen.getByText('Game')).toBeTruthy();
    expect(app.landings()).toBe(0);
  });

  it.each([
    ['«Слово дня»', wordOfTheDay],
    ['«Відкрити гру»', openGame],
  ])('%s with the App Intents off opens the app’s start and lands nowhere', async (_, link) => {
    const app = await renderApp({ initialUrl: '/saved/history/w_bevz', appIntents: false });
    await app.open(link);

    expect(app.pathname()).toBe('/');
    expect(screen.getByText('Feed')).toBeTruthy();
    expect(app.landings()).toBe(0);
  });

  it('a link to the Game without the intent’s mark opens it, the App Intents off or not', async () => {
    const app = await renderApp({ appIntents: false });
    await app.open('slovo://game');

    expect(app.pathname()).toBe('/game');
  });
});

describe('a link from outside the app to no Entry', () => {
  it("opens, as the dev client's link, the route of the link in it", async () => {
    const app = await renderApp();

    await app.open(
      `slovo://expo-development-client/?url=${encodeURIComponent('http://192.168.1.20:8082')}`,
    );

    expect(app.pathname()).toBe('/');
    expect(screen.getByText('Feed')).toBeTruthy();
  });

  it("opens, as the dev client's link to an Entry, the Entry without the label it names", async () => {
    const app = await renderApp();

    await app.open(
      `slovo://expo-development-client/?url=${encodeURIComponent('slovo://entry/w_bevz?back=Вхід&from=notification')}`,
    );

    expect(app.pathname()).toBe('/entry/w_bevz');
    expect(entryScreen()).toBe(`${home} | inside`);
  });

  it("opens, as Expo Go's link, the route after its `/--/`", async () => {
    const app = await renderApp();

    await app.open('exp://127.0.0.1:8082/--/game');

    expect(app.pathname()).toBe('/game');
    expect(screen.getByText('Game')).toBeTruthy();
  });

  it("opens, as Expo Go's link to an Entry, the Entry without the label it names", async () => {
    const app = await renderApp({ initialUrl: '/game' });

    await app.open('exps://u.expo.dev/--/entry/w_bevz?back=Вхід&from=notification');

    expect(app.pathname()).toBe('/entry/w_bevz');
    expect(entryScreen()).toBe(`${home} | inside`);
  });

  it("opens, as Expo Go's link with no `/--/`, the app's start", async () => {
    const app = await renderApp({ initialUrl: '/game' });

    await app.open('exp://127.0.0.1:8082');

    expect(app.pathname()).toBe('/');
    expect(screen.getByText('Feed')).toBeTruthy();
  });

  it('goes on to the router as it came, to a path the app has no route for', async () => {
    const app = await renderApp();

    await app.open('slovo://nowhere/at-all?from=widget');

    expect(app.pathname()).toBe('/nowhere/at-all');
    expect(screen.getByText('No such route')).toBeTruthy();
  });
});

describe('links inside the app', () => {
  it('open a tapped notification’s Word as from a notification', async () => {
    const app = await renderApp();

    await app.taps.tap('/entry/w_khalamydnyk?from=notification');

    expect(app.pathname()).toBe('/entry/w_khalamydnyk');
    expect(entryScreen()).toBe(`${home} | notification`);
  });

  it('keep the «Назад» label they name', async () => {
    await renderApp();

    await settle(() => {
      router.push('/entry/c_0a1b2c?back=веремія');
    });

    expect(entryScreen()).toBe('веремія | inside');
  });
});
