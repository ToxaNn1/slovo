import { EditionProvider, PronunciationButton, TokensProvider, coreTokens } from '@slovo/ui';
import { expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';

import { testStrings } from '../test-strings';
import { OnAccentProvider } from './on-accent';

const light = {
  ...coreTokens.colors.light,
  ink: '#140C0A',
  accent: '#FF3B2F',
  accentText: '#C4271D',
};
const tokens = { ...coreTokens, colors: { ...coreTokens.colors, light } };

it.each([
  ['the small-text accent on a card', false, light.accentText],
  [
    'the text colour of the red on the red ground, where an accent would vanish',
    true,
    light.onAccent,
  ],
])('fills in %s while it plays', async (_, onAccent, fill) => {
  await render(
    <TokensProvider tokens={tokens} colorScheme="light">
      <EditionProvider
        edition={{ locale: 'en' }}
        strings={testStrings({ wordCard: { pronunciation: { label: 'Listen', stop: 'Stop' } } })}
      >
        <OnAccentProvider value={onAccent}>
          <PronunciationButton state="playing" onPress={jest.fn()} onDismissMessage={jest.fn()} />
        </OnAccentProvider>
      </EditionProvider>
    </TokensProvider>,
  );

  expect(screen.getByTestId('word-pronunciation')).toHaveStyle({ backgroundColor: fill });
});
