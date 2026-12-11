import { BadgeSheet, EditionProvider } from '@slovo/ui';
import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { testStrings } from '../test-strings';

describe('BadgeSheet', () => {
  it('holds a one-letter word of the name to the next word, so it never ends a line', async () => {
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <BadgeSheet
          visible
          badge={{
            id: 'first-fix',
            name: 'Won a hard round',
            family: 'games',
            symbol: '1',
            earned: false,
            progress: { current: 0, target: 1 },
            shape: 'circle',
            tone: 'red',
            condition: 'Condition',
            status: 'Not yet',
          }}
          kicker="Badge"
          doneLabel="Done"
          onClose={() => undefined}
        />
      </EditionProvider>,
    );
    // As drawn, not normalized: a normalizer reads the no-break space as a space.
    const asIs = { normalizer: (text: string) => text };
    expect(screen.getByText('Won a\u00a0hard round', asIs)).toBeOnTheScreen();
    expect(screen.queryByText('Won a hard round', asIs)).toBeNull();
  });
});
