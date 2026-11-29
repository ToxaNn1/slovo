import { EditionProvider, SearchSuggestions } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { testStrings } from '../test-strings';

describe('SearchSuggestions', () => {
  it('offers each query as a button and runs the one tapped', async () => {
    const onRun = jest.fn();
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <SearchSuggestions queries={['rain', 'fog']} onRun={onRun} />
      </EditionProvider>,
    );

    expect(screen.getByRole('button', { name: 'rain' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'fog' }));

    expect(onRun).toHaveBeenCalledWith('fog');
    expect(onRun).toHaveBeenCalledTimes(1);
  });
});
