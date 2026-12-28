import { EditionProvider, ListPlaySheet } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, type TextStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { testStrings } from '../test-strings';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const strings = testStrings({
  game: { listPlay: { title: 'Play from the list', cancel: 'Cancel' } },
});

async function renderSheet() {
  const onChoose = jest.fn();
  const onCancel = jest.fn();
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <ListPlaySheet
          visible
          choices={[
            {
              key: 'flashcards',
              title: 'Flashcards',
              line: 'Known or not',
              sign: { drawing: 'cards' },
            },
            { key: 'stress', title: 'Stress', line: 'Find the vowel', sign: { letters: 'A?' } },
          ]}
          onChoose={onChoose}
          onCancel={onCancel}
        />
      </EditionProvider>
    </SafeAreaProvider>,
  );
  return { onChoose, onCancel };
}

describe('ListPlaySheet', () => {
  it('lists its choices in their order under the title, each read with its line, and the cancel button last', async () => {
    await renderSheet();

    expect(screen.getByText('Play from the list')).toBeOnTheScreen();
    expect(
      screen
        .getAllByRole('button', { name: /^(Flashcards|Stress|Cancel)/ })
        .map((row) => String(row.props['accessibilityLabel'])),
    ).toEqual(['Flashcards. Known or not', 'Stress. Find the vowel', 'Cancel']);
  });

  it('marks a choice with its letters, which VoiceOver never reads apart from the row', async () => {
    await renderSheet();

    expect(screen.getByTestId('list-play-stress-sign')).toHaveTextContent('A?');
    expect(screen.getByTestId('list-play-stress').props['accessibilityLabel']).toBe(
      'Stress. Find the vowel',
    );
    expect(screen.getByTestId('list-play-flashcards-sign')).toBeOnTheScreen();
  });

  it('shrinks a sign too wide for its place just enough to stay whole', async () => {
    await renderSheet();
    const size = () =>
      Number(
        StyleSheet.flatten<TextStyle>(
          screen.getByTestId('list-play-stress-sign').props['style'] as TextStyle,
        )?.fontSize,
      );
    const full = size();

    await fireEvent(screen.getByTestId('list-play-stress-sign'), 'layout', {
      nativeEvent: { layout: { width: 59 } },
    });
    await fireEvent(
      screen.getByTestId('list-play-stress-sign-measure', { includeHiddenElements: true }),
      'textLayout',
      { nativeEvent: { lines: [{ width: 116 }] } },
    );
    expect(size()).toBeCloseTo(full / 2);
  });

  it('fades the foot of the list only while it is longer than its room', async () => {
    await renderSheet();
    const list = screen.getByTestId('list-play-content');

    await fireEvent(list, 'layout', { nativeEvent: { layout: { height: 460 } } });
    await fireEvent(list, 'contentSizeChange', 343, 460);
    expect(screen.queryByTestId('list-play-fade')).toBeNull();

    await fireEvent(list, 'contentSizeChange', 343, 522);
    expect(screen.getByTestId('list-play-fade')).toBeOnTheScreen();
  });

  it('asks for the choice tapped, and only cancels on the cancel button', async () => {
    const { onChoose, onCancel } = await renderSheet();

    await fireEvent.press(screen.getByTestId('list-play-stress'));
    expect(onChoose.mock.calls).toEqual([['stress']]);
    expect(onCancel).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
