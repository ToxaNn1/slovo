import { coreTokens, EditionProvider, GameRulesSheet, TokensProvider } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { testStrings } from '../test-strings';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

async function renderRules(visible = true) {
  const onStart = jest.fn();
  const onClose = jest.fn();
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <TokensProvider tokens={coreTokens} colorScheme="light">
        <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
          <GameRulesSheet
            visible={visible}
            title="How to play"
            rules={['60 seconds.', 'Pick the word.']}
            start="Start"
            onStart={onStart}
            onClose={onClose}
            onDismissed={jest.fn()}
          />
        </EditionProvider>
      </TokensProvider>
    </SafeAreaProvider>,
  );
  return { onStart, onClose };
}

describe('GameRulesSheet', () => {
  it('shows the rules in order under their title, and its button starts the Game', async () => {
    const { onStart, onClose } = await renderRules();

    expect(screen.getByRole('header', { name: 'How to play' })).toBeOnTheScreen();
    expect(
      screen
        .getAllByText(/^(60 seconds|Pick the word)\.$/)
        .map((line) => String(line.props['children'])),
    ).toEqual(['60 seconds.', 'Pick the word.']);

    await fireEvent.press(screen.getByRole('button', { name: 'Start' }));
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on a tap outside without starting', async () => {
    const { onStart, onClose } = await renderRules();

    await fireEvent.press(screen.getByTestId('game-rules-scrim', { includeHiddenElements: true }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onStart).not.toHaveBeenCalled();
  });

  it('shows nothing until it opens', async () => {
    await renderRules(false);
    expect(screen.queryByText('How to play')).toBeNull();
  });
});
