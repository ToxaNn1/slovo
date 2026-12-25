import {
  coreTokens,
  disabledOpacity,
  EditionProvider,
  GameHubMode,
  TokensProvider,
  type ColorScheme,
  type GameHubMark,
} from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { testStrings } from '../test-strings';

async function renderMode(
  mark: GameHubMark,
  colorScheme: ColorScheme,
  note?: string,
  rules?: { label: string; onOpen: () => void },
) {
  await render(
    <TokensProvider tokens={coreTokens} colorScheme={colorScheme}>
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <GameHubMode
          testID="mode"
          glyph="AZ"
          title="Alphabet"
          line="A word for each letter"
          note={note}
          mark={mark}
          play="Play"
          onChoose={jest.fn()}
          onPlay={jest.fn()}
          rules={rules}
        />
      </EditionProvider>
    </TokensProvider>,
  );
  return screen.getByTestId('mode-node');
}

/** The light tile of every mode not chosen, as the Theme draws it. */
const lightTile = (scheme: ColorScheme) => {
  const colors = coreTokens.colors[scheme];
  return { backgroundColor: colors.surface, shadowColor: colors.tileEdge };
};

describe('GameHubMode', () => {
  it.each<ColorScheme>(['light', 'dark'])(
    'draws a played, a fresh and a locked mode on the same light, solid tile (%s)',
    async (scheme) => {
      for (const [mark, note] of [
        ['fresh', undefined],
        ['played', 'Best: 12 of 15'],
        ['locked', 'Still warming up'],
      ] as const) {
        const node = await renderMode(mark, scheme, note);
        expect(node).toHaveStyle(lightTile(scheme));
        expect(node).not.toHaveStyle({ borderStyle: 'dashed' });
      }
    },
  );

  it('fades a locked mode’s tile and keeps its note', async () => {
    expect(await renderMode('fresh', 'light')).toHaveStyle({ opacity: 1 });
    expect(await renderMode('locked', 'light', 'Still warming up')).toHaveStyle({
      opacity: disabledOpacity,
    });
    expect(screen.getByText('Still warming up')).toBeTruthy();
  });

  it('turns the chosen mode’s tile red and opens its «Play» card', async () => {
    expect(await renderMode('chosen', 'light')).toHaveStyle({
      backgroundColor: coreTokens.colors.light.accent,
    });
    expect(screen.getByTestId('mode-play')).toBeTruthy();
  });

  it('opens the rules from the «i» of the chosen card, named with the mode', async () => {
    const onOpen = jest.fn();
    await renderMode('chosen', 'light', undefined, { label: 'Rules', onOpen });

    await fireEvent.press(screen.getByRole('button', { name: 'Rules. Alphabet' }));

    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('shows no «i» on a chosen mode without rules, nor on a mode not chosen', async () => {
    await renderMode('chosen', 'light');
    expect(screen.queryByTestId('mode-rules')).toBeNull();

    await renderMode('fresh', 'light', undefined, { label: 'Rules', onOpen: jest.fn() });
    expect(screen.queryByTestId('mode-rules')).toBeNull();
  });
});
