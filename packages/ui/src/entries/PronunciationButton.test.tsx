import {
  EditionProvider,
  FeedGround,
  PronunciationButton,
  TokensProvider,
  coreTokens,
} from '@slovo/ui';
import { expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';

import { testStrings } from '../test-strings';
import { minTouchTarget } from '../tokens';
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

it.each(['idle', 'playing'] as const)(
  'has no ring and no fill over a Feed Background while %s, and keeps its touch target',
  async (state) => {
    await render(
      <EditionProvider
        edition={{ locale: 'en' }}
        strings={testStrings({ wordCard: { pronunciation: { label: 'Listen', stop: 'Stop' } } })}
      >
        <FeedGround photo={{ source: 7, brightest: 0.85 }}>
          <PronunciationButton state={state} onPress={jest.fn()} onDismissMessage={jest.fn()} />
        </FeedGround>
      </EditionProvider>,
    );

    expect(screen.getByRole('button', { name: state === 'idle' ? 'Listen' : 'Stop' })).toHaveStyle({
      borderColor: 'transparent',
      backgroundColor: 'transparent',
      width: minTouchTarget,
      height: minTouchTarget,
    });
  },
);
