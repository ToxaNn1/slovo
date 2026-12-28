import { ColorSetPicker, EditionProvider, TokensProvider } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ComponentProps } from 'react';

import { testStrings } from '../test-strings';
import { coreTokens } from '../tokens';

const strings = testStrings({});

const palette = (accent: string, sunken: string) => ({
  light: { ...coreTokens.colors.light, accent },
  dark: { ...coreTokens.colors.dark, accent, surfaceSunken: sunken },
});

const sets = [
  { id: 'red', name: 'Red', ...palette('#FF3B2F', '#2A1A19') },
  { id: 'green', name: 'Green', ...palette('#22B573', '#17261F') },
  { id: 'blue', name: 'Blue', ...palette('#5B8DFF', '#181F2C') },
];

const fonts = [
  { id: 'poster', name: 'Poster' },
  { id: 'book', name: 'Book' },
];

function draw(props: Partial<ComponentProps<typeof ColorSetPicker>> = {}) {
  return render(
    <EditionProvider edition={{ locale: 'en' }} strings={strings}>
      <TokensProvider tokens={coreTokens} colorScheme="dark">
        <ColorSetPicker
          sample={{ headword: 'afterglow', definition: 'Light in the sky after sunset.' }}
          sets={sets}
          chosenSet="green"
          onChooseSet={() => undefined}
          fonts={fonts}
          chosenFont="poster"
          fontLabel="Word font"
          onChooseFont={() => undefined}
          testID="colors"
          {...props}
        />
      </TokensProvider>
    </EditionProvider>,
  );
}

describe('ColorSetPicker', () => {
  it('previews the sample Word and its Definition, read as one', async () => {
    await draw();

    expect(screen.getByLabelText('afterglow. Light in the sky after sunset.')).toBeOnTheScreen();
    expect(screen.getByText('afterglow')).toBeOnTheScreen();
  });

  it('names every set as a button and says which one is chosen', async () => {
    await draw();

    expect(screen.getByRole('button', { name: 'Green' })).toBeSelected();
    expect(screen.getByRole('button', { name: 'Red' })).not.toBeSelected();
    expect(screen.getByRole('button', { name: 'Blue' })).not.toBeSelected();
    expect(
      screen.getByTestId('colors-set-green-tick', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('colors-set-red-tick', { includeHiddenElements: true })).toBeNull();
  });

  it('draws each tile in its own set’s colours of the Theme in effect', async () => {
    await draw();

    expect(screen.getByTestId('colors-set-blue')).toHaveStyle({ backgroundColor: '#181F2C' });
  });

  it('asks for a set the reader taps, and nothing for the one in effect', async () => {
    const onChooseSet = jest.fn();
    await draw({ onChooseSet });

    await fireEvent.press(screen.getByRole('button', { name: 'Blue' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Green' }));

    expect(onChooseSet.mock.calls).toEqual([['blue']]);
  });

  it('asks for the Word Font the reader picks', async () => {
    const onChooseFont = jest.fn();
    await draw({ onChooseFont });

    expect(screen.getByText('Word font')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Poster' })).toBeSelected();
    expect(screen.getByRole('button', { name: 'Book' })).not.toBeSelected();
    await fireEvent.press(screen.getByRole('button', { name: 'Poster' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Book' }));

    expect(onChooseFont.mock.calls).toEqual([['book']]);
  });

  it('leaves out the font choice with one font, and the tiles without sets', async () => {
    await draw({ fonts: [{ id: 'poster', name: 'Poster' }], sets: [] });

    expect(screen.queryByText('Word font')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Green' })).toBeNull();
  });
});
