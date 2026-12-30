import { expect, it } from '@jest/globals';
import { render, screen, within } from '@testing-library/react-native';
import { Text, View } from 'react-native';

import { OverScreen, OverScreenProvider, useUnderOverScreen } from './OverScreenProvider';

/** A screen that draws `text` over every screen, or nothing. */
function Screen({ text }: { text: string | undefined }) {
  return (
    <View testID="screen">
      {text !== undefined && (
        <OverScreen>
          <Text>{text}</Text>
        </OverScreen>
      )}
    </View>
  );
}

const app = (text: string | undefined) => (
  <OverScreenProvider>
    <Screen text={text} />
  </OverScreenProvider>
);

it('draws over the screen, not in it, what the screen says now, and nothing once it stops', async () => {
  const { rerender } = await render(app('first'));
  expect(screen.getAllByText('first')).toHaveLength(1);
  expect(within(screen.getByTestId('screen')).queryByText('first')).toBeNull();

  await rerender(app('second'));
  expect(screen.queryByText('first')).toBeNull();
  expect(screen.getAllByText('second')).toHaveLength(1);

  await rerender(app(undefined));
  expect(screen.queryByText('second')).toBeNull();
});

it('draws in its place with no provider around', async () => {
  await render(<Screen text="first" />);
  expect(within(screen.getByTestId('screen')).getByText('first')).toBeOnTheScreen();
});

it('tells what lies under it that it is covered, while it says it covers', async () => {
  const Bar = () => <Text>{useUnderOverScreen() ? 'covered' : 'free'}</Text>;
  const over = (covers: boolean | undefined) => (
    <OverScreenProvider>
      <Bar />
      {covers !== undefined && (
        <OverScreen covers={covers}>
          <Text>panel</Text>
        </OverScreen>
      )}
    </OverScreenProvider>
  );
  const { rerender } = await render(over(undefined));
  expect(screen.getByText('free')).toBeOnTheScreen();
  await rerender(over(true));
  expect(screen.getByText('covered')).toBeOnTheScreen();
  await rerender(over(false));
  expect(screen.getByText('free')).toBeOnTheScreen();
  await rerender(over(true));
  await rerender(over(undefined));
  expect(screen.getByText('free')).toBeOnTheScreen();
});

it('keeps what came last on top when one under it draws again', async () => {
  const over = (first: string) => (
    <OverScreenProvider>
      <Screen text={first} />
      <Screen text="last" />
    </OverScreenProvider>
  );
  const drawn = () =>
    screen.getAllByText(/first|last/).map((text) => String(text.props['children']));
  const { rerender } = await render(over('first'));
  expect(drawn()).toEqual(['first', 'last']);

  await rerender(over('first again'));
  expect(drawn()).toEqual(['first again', 'last']);
});
