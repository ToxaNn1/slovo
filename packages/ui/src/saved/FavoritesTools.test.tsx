import { coreTokens, EditionProvider, SelectionBar, space, TokensProvider } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { testStrings } from '../test-strings';

const metrics = {
  frame: { x: 0, y: 0, width: 430, height: 932 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};

const bar = (overTabBar: boolean) => (
  <SafeAreaProvider initialMetrics={metrics}>
    <TokensProvider tokens={coreTokens} colorScheme="light">
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <SelectionBar
          count={1}
          overTabBar={overTabBar}
          toCollection={{ label: 'File', onPress: jest.fn(), testID: 'file' }}
          remove={{ label: 'Remove', onPress: jest.fn(), testID: 'remove' }}
        />
      </EditionProvider>
    </TokensProvider>
  </SafeAreaProvider>
);

describe('SelectionBar', () => {
  it('keeps its buttons over the home indicator, unless the tab bar is under it', async () => {
    await render(bar(false));
    expect(screen.getByTestId('favorites-selection')).toHaveStyle({ paddingBottom: space[3] + 34 });

    await screen.rerender(bar(true));
    expect(screen.getByTestId('favorites-selection')).not.toHaveStyle({
      paddingBottom: space[3] + 34,
    });
  });
});
