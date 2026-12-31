import { CoveredScrollContext } from './VerticalPagerScrollView';
import { CardTabs } from '../entries/CardTabs';
import { EditionProvider, FeedGround, FeedPageGround } from '@slovo/ui';
import { expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text, View } from 'react-native';

import { testStrings } from '../test-strings';

const hidden = { includeHiddenElements: true };

const page = (covered: boolean) => (
  <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
    <FeedGround photo={{ source: 7, brightest: 0.85 }}>
      <FeedPageGround testID="page">
        <CoveredScrollContext value={covered}>
          <CardTabs testID="word" tabs={[{ key: 'essence' }]} nameOf={({ key }) => key}>
            {() => <Text>What it means.</Text>}
          </CardTabs>
        </CoveredScrollContext>
      </FeedPageGround>
    </FeedGround>
  </EditionProvider>
);

const layOut = (testID: string, height: number) =>
  fireEvent(screen.getByTestId(testID, hidden), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 300, height } },
  });

it('opens the scrim over the empty room of a card, whole under a turned or a full one', async () => {
  // Jest measures no view: the tabs' room starts 200 points down the page.
  jest.spyOn(View.prototype, 'measureLayout').mockImplementation((_page, tell) => {
    (tell as (...box: number[]) => void)(0, 200, 300, 400);
  });
  const bands = () => screen.getByTestId('page-scrim', hidden).children.length;
  const { rerender } = await render(page(false));
  expect(bands()).toBe(0);

  await layOut('word-tab-panel', 400);
  await layOut('word-tab-content', 100);
  expect(bands()).toBe(4);
  expect(screen.getByTestId('page-scrim', hidden).children[0]).toHaveStyle({ height: 300 });

  await rerender(page(true));
  expect(bands()).toBe(0);
  await rerender(page(false));
  expect(bands()).toBe(4);

  await layOut('word-tab-content', 350);
  expect(bands()).toBe(0);
});
