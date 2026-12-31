import { CoveredScrollContext } from './VerticalPagerScrollView';
import { CardTabs } from '../entries/CardTabs';
import {
  EditionProvider,
  FeedGround,
  FeedPageGround,
  OwnWordFeedCard,
  TokensProvider,
  type ColorScheme,
} from '@slovo/ui';
import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Activity } from 'react';
import { Dimensions, Text, View } from 'react-native';

import { testStrings } from '../test-strings';
import { coreTokens, entryCardFrame } from '../tokens';

const { light, dark } = coreTokens.colors;
const hidden = { includeHiddenElements: true };

interface Drawn {
  covered?: boolean;
  /** How bright the photo is; null for none. */
  brightest?: number | null;
  hidden?: boolean;
  colorScheme?: ColorScheme;
  background?: string;
}

/** The page of one card, in the Activity the tabs hide the Feed in. */
const page = ({
  covered = false,
  brightest = 0.85,
  hidden: away = false,
  colorScheme = 'light',
  background = dark.background,
}: Drawn = {}) => (
  <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
    <TokensProvider
      tokens={{ ...coreTokens, colors: { light, dark: { ...dark, background } } }}
      colorScheme={colorScheme}
    >
      <Activity mode={away ? 'hidden' : 'visible'}>
        <FeedGround photo={brightest === null ? undefined : { source: 7, brightest }}>
          <FeedPageGround testID="page" foot={34}>
            <CoveredScrollContext value={covered}>
              <CardTabs testID="word" tabs={[{ key: 'essence' }]} nameOf={({ key }) => key}>
                {() => <Text>What it means.</Text>}
              </CardTabs>
            </CoveredScrollContext>
          </FeedPageGround>
        </FeedGround>
      </Activity>
    </TokensProvider>
  </EditionProvider>
);

const layOut = (testID: string, height: number) =>
  fireEvent(screen.getByTestId(testID, hidden), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 300, height } },
  });

const bands = () => screen.getByTestId('page-scrim', hidden).children.length;

const window = Dimensions.get('window');

afterEach(async () => {
  await act(() => {
    Dimensions.set({ window });
  });
});

beforeEach(() => {
  // Jest measures no view: the tabs' room starts 200 points down the page.
  jest.spyOn(View.prototype, 'measureLayout').mockImplementation((_page, tell) => {
    (tell as (...box: number[]) => void)(0, 200, 300, 400);
  });
});

it("keeps the phone's strip clear under a page only over a photo", async () => {
  const { rerender } = await render(page());
  expect(screen.getByTestId('page')).toHaveStyle({ paddingBottom: 34 });

  await rerender(page({ brightest: null }));
  expect(screen.getByTestId('page')).toHaveStyle({ paddingBottom: 0 });
});

it("keeps the card's padding under a card with no tab bar only over a photo, and opens the scrim there too", async () => {
  const { padding } = entryCardFrame;
  const { rerender } = await render(page());
  expect(screen.getByTestId('word-tabs')).toHaveStyle({ paddingBottom: padding.bottom });
  await layOut('word-tab-panel', 400);
  await layOut('word-tab-content', 100);
  // From the panel's top, 200 down the page: the opening fades out as it reaches the page's foot.
  const lower = screen.getByTestId('page-scrim', hidden).children[3];
  expect(lower).toHaveStyle({ top: 200 + 400 + padding.bottom });

  await rerender(page({ brightest: null }));
  expect(screen.getByTestId('word-tabs')).toHaveStyle({ paddingBottom: 0 });
});

it('keeps the smaller padding of a card there on an iPhone SE', async () => {
  Dimensions.set({ window: { ...window, width: 375, height: 667 } });
  await render(page());
  expect(screen.getByTestId('word-tabs')).toHaveStyle({
    paddingBottom: entryCardFrame.padding.bottom * 0.75,
  });
});

it('opens the scrim under the meaning of an Own Word', async () => {
  await render(
    <EditionProvider
      edition={{ locale: 'en' }}
      strings={testStrings({ ownWords: { one: 'My word', partsOfSpeech: { noun: 'Noun' } } })}
    >
      <FeedGround photo={{ source: 7, brightest: 0.85 }}>
        <FeedPageGround testID="page">
          <OwnWordFeedCard
            word={{
              kind: 'ownWord',
              ownWordId: 'own-1',
              text: 'bustle',
              partOfSpeech: 'noun',
              meaning: 'A fuss.',
              addedAt: new Date(0),
              editedAt: new Date(0),
              daysUntilReview: 1,
              shown: 'unknown',
            }}
            onOpen={jest.fn()}
          />
        </FeedPageGround>
      </FeedGround>
    </EditionProvider>,
  );
  expect(screen.queryByTestId('feed-own-word-rule', hidden)).toBeNull();
  await layOut('feed-own-word', 500);
  expect(bands()).toBe(0);
  await layOut('feed-own-word-meaning', 150);
  expect(bands()).toBe(4);
  const [upper, , , lower] = screen.getByTestId('page-scrim', hidden).children;
  expect(upper).toHaveStyle({ height: 350 });
  // Down to the page's foot, past the 32 points it leaves under the card.
  expect(lower).toHaveStyle({ top: 200 + 500 + 32 });
});

it('opens the scrim over the empty room of a card, whole under a turned or a full one', async () => {
  const { rerender } = await render(page());
  expect(bands()).toBe(0);

  await layOut('word-tab-panel', 400);
  await layOut('word-tab-content', 100);
  expect(bands()).toBe(4);
  expect(screen.getByTestId('page-scrim', hidden).children[0]).toHaveStyle({ height: 300 });

  await rerender(page({ covered: true }));
  expect(bands()).toBe(0);
  await rerender(page());
  expect(bands()).toBe(4);

  await layOut('word-tab-content', 350);
  expect(bands()).toBe(0);
});

// The Feed waits in a hidden Activity while the reader is in Settings, and no
// view reports its layout again as it comes back.
it.each<[string, Drawn, Drawn]>([
  ['the same photo', {}, {}],
  ['another photo', {}, { brightest: 0.3 }],
  ['a photo after none', { brightest: null }, {}],
  ['another Colour Set', {}, { background: '#07130D' }],
  ['the other Theme', {}, { colorScheme: 'dark' }],
])('opens the scrim again as the Feed comes back with %s', async (_, before, after) => {
  const { rerender } = await render(page(before));
  await layOut('word-tab-panel', 400);
  await layOut('word-tab-content', 100);

  await rerender(page({ ...before, hidden: true }));
  await rerender(page({ ...after, hidden: true }));
  await rerender(page(after));
  expect(bands()).toBe(4);
  expect(screen.getByTestId('page-scrim', hidden).children[0]).toHaveStyle({ height: 300 });
});

it.each<[string, Drawn, Drawn]>([
  ['the photo', {}, { brightest: 0.3 }],
  ['no photo', { brightest: null }, {}],
  ['the Colour Set', {}, { background: '#07130D' }],
  ['the Theme', {}, { colorScheme: 'dark' }],
])('keeps the scrim open as %s changes in sight', async (_, before, after) => {
  const { rerender } = await render(page(before));
  await layOut('word-tab-panel', 400);
  await layOut('word-tab-content', 100);

  await rerender(page(after));
  expect(bands()).toBe(4);
});
