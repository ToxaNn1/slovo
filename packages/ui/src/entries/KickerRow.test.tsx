import { describe, expect, it } from '@jest/globals';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { View } from 'react-native';

import { EditionProvider } from '@slovo/ui';
import { EntryKicker } from './EntryKicker';
import { KickerRow } from './KickerRow';
import { testStrings } from '../test-strings';

async function renderRow() {
  await render(
    <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
      <KickerRow testID="row" corner={<View testID="tiles" />}>
        <EntryKicker testID="kicker" label="Phraseological unit" />
      </KickerRow>
    </EditionProvider>,
  );
}

async function laidOutIn(lines: number) {
  await fireEvent(screen.getByText('Phraseological unit'), 'textLayout', {
    nativeEvent: { lines: Array.from({ length: lines }, () => ({})) },
  });
}

describe("a card's kind plate beside the corner tiles", () => {
  it('stays in the tiles row, never cut to one line, while its kind fits there on one line', async () => {
    await renderRow();
    await laidOutIn(1);

    expect(screen.queryByTestId('row-below')).toBeNull();
    expect(within(screen.getByTestId('row')).getByTestId('tiles')).toBeTruthy();
    expect(screen.getByText('Phraseological unit')).not.toHaveProp('numberOfLines', 1);
  });

  it('drops whole onto its own line under the tiles when its kind does not fit beside them', async () => {
    await renderRow();
    await laidOutIn(2);

    expect(within(screen.getByTestId('row-below')).getByTestId('kicker')).toHaveTextContent(
      'Phraseological unit',
    );
    expect(within(screen.getByTestId('row')).getByTestId('tiles')).toBeTruthy();
    expect(screen.getByText('Phraseological unit')).toHaveProp('numberOfLines', 1);
  });
});
