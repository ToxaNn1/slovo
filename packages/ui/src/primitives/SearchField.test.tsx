import { EditionProvider, SearchField } from '@slovo/ui';
import { describe, expect, it } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import { testStrings } from '../test-strings';

function Search() {
  const [query, setQuery] = useState('');
  return (
    <EditionProvider
      edition={{ locale: 'en' }}
      strings={testStrings({ search: { clear: 'Clear' } })}
    >
      <SearchField
        testID="search"
        label="Search"
        placeholder="Search a word"
        value={query}
        onChangeText={setQuery}
      />
    </EditionProvider>
  );
}

describe('SearchField', () => {
  it('names the field by its label and offers no clear button while it is empty', async () => {
    await render(<Search />);

    expect(screen.getByLabelText('Search')).toHaveDisplayValue('');
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
  });

  it('shows its placeholder while empty, apart from the name VoiceOver reads', async () => {
    await render(<Search />);

    expect(screen.getByPlaceholderText('Search a word')).toHaveAccessibleName('Search');
  });

  it('pads its text alike above and below, so Android sets it in the middle of the box', async () => {
    await render(<Search />);
    const { paddingTop, marginTop, paddingVertical } =
      StyleSheet.flatten(
        screen.getByPlaceholderText('Search a word').props['style'] as StyleProp<TextStyle>,
      ) ?? {};
    expect({ paddingTop, marginTop, paddingVertical }).toEqual({ paddingVertical: 0 });
  });

  it('clears the query with its clear button', async () => {
    await render(<Search />);
    await fireEvent.changeText(screen.getByLabelText('Search'), 'gre');
    expect(screen.getByLabelText('Search')).toHaveDisplayValue('gre');

    await fireEvent.press(screen.getByRole('button', { name: 'Clear' }));

    expect(screen.getByLabelText('Search')).toHaveDisplayValue('');
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
  });
});
