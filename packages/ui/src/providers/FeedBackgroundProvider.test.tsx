import {
  EditionProvider,
  FeedGround,
  OverScreen,
  OverScreenProvider,
  Placeholder,
  TokensProvider,
  useTokens,
} from '@slovo/ui';
import { expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Text } from 'react-native';

import { useCardSurface, useStressColor } from '../entries/card-surface';
import { testStrings } from '../test-strings';
import { coreTokens, onPhotoStress, photoScrim, withAlpha } from '../tokens';

const hidden = { includeHiddenElements: true };
const { light, dark } = coreTokens.colors;

const ground = (brightest: number | undefined, children: React.ReactNode) => (
  <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
    <FeedGround
      photo={brightest === undefined ? undefined : { source: 7, brightest }}
      barUnder={70}
    >
      {children}
    </FeedGround>
  </EditionProvider>
);

it('puts the photo behind the screen, goes on under the tab bar, and never remounts the screen', async () => {
  const mounted = jest.fn();
  const Screen = () => {
    useEffect(() => {
      mounted();
    }, []);
    return <Text>{useTokens().colorScheme}</Text>;
  };
  const { rerender } = await render(ground(undefined, <Screen />));
  expect(screen.getByText('light')).toBeOnTheScreen();
  expect(screen.queryByTestId('feed-photo', hidden)).toBeNull();
  expect(screen.getByTestId('feed-ground')).not.toHaveStyle({ paddingBottom: 70 });

  await rerender(ground(0.85, <Screen />));
  expect(screen.getByText('dark')).toBeOnTheScreen();
  expect(screen.getByTestId('feed-ground')).toHaveStyle({
    paddingBottom: 70,
    backgroundColor: dark.background,
  });
  await fireEvent(screen.getByTestId('feed-ground'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 320, height: 568 } },
  });
  const image = screen.getByTestId('feed-photo-image', hidden);
  expect(image).toHaveStyle({ width: 320, height: 568 });
  expect(image).toHaveProp('fadeDuration', 0);
  expect(mounted).toHaveBeenCalledTimes(1);
});

it('leaves a card no fill, outline or shadow over a photo, nor room for one beside it', async () => {
  const Card = () => <Text>{JSON.stringify(useCardSurface().style)}</Text>;
  const { rerender } = await render(ground(undefined, <Card />));
  expect(screen.getByText(new RegExp(light.surface))).toBeOnTheScreen();

  await rerender(ground(0.85, <Card />));
  expect(
    screen.getByText('{"borderColor":"transparent","marginLeft":0,"marginRight":0}'),
  ).toBeOnTheScreen();
});

it('draws the Stress mark in the accent, and over a photo lifts it as that photo needs', async () => {
  const Mark = () => <Text>{useStressColor()}</Text>;
  const red = { ...dark, accent: '#FF3B2F' };
  const on = (brightest: number | undefined) => (
    <TokensProvider tokens={{ ...coreTokens, colors: { light, dark: red } }} colorScheme="light">
      <FeedGround photo={brightest === undefined ? undefined : { source: 7, brightest }}>
        <Mark />
      </FeedGround>
    </TokensProvider>
  );
  const { rerender } = await render(on(undefined));
  expect(screen.getByText(light.accent)).toBeOnTheScreen();

  await rerender(on(0.02));
  expect(screen.getByText('#FF3B2F')).toBeOnTheScreen();

  await rerender(on(0.85));
  expect(screen.queryByText('#FF3B2F')).toBeNull();
  expect(screen.getByText(onPhotoStress(red, 0.85))).toBeOnTheScreen();
});

it('gives a screen of one line the scrim of a text', async () => {
  await render(ground(0.85, <Placeholder testID="empty" message="Nothing" />));
  expect(screen.getByTestId('empty')).toHaveStyle({
    backgroundColor: withAlpha(dark.background, photoScrim(dark, 0.85).text),
  });
});

it('keeps the dark look of what the Feed draws over every screen', async () => {
  const Panel = () => <Text>{`Panel ${useTokens().colorScheme}`}</Text>;
  await render(
    <OverScreenProvider>
      {ground(
        0.85,
        <OverScreen>
          <Panel />
        </OverScreen>,
      )}
    </OverScreenProvider>,
  );
  expect(screen.getByText('Panel dark')).toBeOnTheScreen();
});
