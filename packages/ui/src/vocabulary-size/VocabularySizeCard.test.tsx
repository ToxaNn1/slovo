import { EditionProvider, VocabularySizeCard } from '@slovo/ui';
import { coreTokens, vocabularySizeLayout } from '@slovo/ui/tokens';
import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { testStrings } from '../test-strings';

// Drawn as on Android, whose file Metro alone takes (`platform-os.ts`).
jest.mock('../tokens/platform-os', () => ({ drawnOn: 'android' }));

const { card } = vocabularySizeLayout;

/** A hard shadow as Android draws it: `boxShadow`, as it leaves `shadow*` styles out. */
const drop = (depth: number) => [
  { offsetX: 0, offsetY: depth, blurRadius: 0, color: coreTokens.colors.light.accentEdge },
];

describe('VocabularySizeCard on Android', () => {
  it.each([undefined, 'Last time: about 7,000 words'])(
    'casts the hard shadows of the card and of its button (last: %s)',
    async (last) => {
      await render(
        <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
          <VocabularySizeCard
            testID="card"
            title="How many words do you know?"
            line="Two minutes to find out."
            action="Check"
            last={last}
            onPress={() => undefined}
          />
        </EditionProvider>,
      );

      const drawn = screen.getByTestId('card');
      expect(StyleSheet.flatten(drawn.props['style'])).toMatchObject({
        boxShadow: drop(card.depth),
      });
      const button = within(drawn).getByTestId('card-button');
      expect(StyleSheet.flatten(button.props['style'])).toMatchObject({
        boxShadow: drop(card.button.depth),
      });
    },
  );
});
