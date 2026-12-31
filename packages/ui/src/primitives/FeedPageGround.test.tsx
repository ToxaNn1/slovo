import { CoveredScrollContext } from './VerticalPagerScrollView';
import { CardTabs } from '../entries/CardTabs';
import {
  EditionProvider,
  FeedGround,
  FeedPageGround,
  TokensProvider,
  type ColorScheme,
} from '@slovo/ui';
import { beforeEach, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Activity } from 'react';
import { Text, View } from 'react-native';

import { testStrings } from '../test-strings';
import { coreTokens } from '../tokens';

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
