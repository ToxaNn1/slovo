import { expect, it } from '@jest/globals';
import { render, screen, within } from '@testing-library/react-native';
import { Text, View } from 'react-native';

import { OverScreen, OverScreenProvider } from './OverScreenProvider';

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
