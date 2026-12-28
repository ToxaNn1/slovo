import { EditionProvider, PronunciationButton, TokensProvider, coreTokens } from '@slovo/ui';
import { expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';

import { testStrings } from '../test-strings';
import { OnPanelProvider } from './on-panel';

const light = {
  ...coreTokens.colors.light,
  ink: '#140C0A',
  accent: '#FF3B2F',
  accentText: '#C4271D',
};
const tokens = { ...coreTokens, colors: { ...coreTokens.colors, light } };

it.each([
  ['the small-text accent on a card', false, light.accentText],
  ['the text colour of a panel, where the small-text accent reads too faint', true, light.onPanel],
])('fills in %s while it plays', async (_, onPanel, fill) => {
  await render(
    <TokensProvider tokens={tokens} colorScheme="light">
      <EditionProvider
        edition={{ locale: 'en' }}
        strings={testStrings({ wordCard: { pronunciation: { label: 'Listen', stop: 'Stop' } } })}
      >
        <OnPanelProvider value={onPanel}>
          <PronunciationButton state="playing" onPress={jest.fn()} onDismissMessage={jest.fn()} />
        </OnPanelProvider>
      </EditionProvider>
    </TokensProvider>,
  );

  expect(screen.getByTestId('word-pronunciation')).toHaveStyle({ backgroundColor: fill });
});
