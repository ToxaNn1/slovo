import { EditionProvider, OwnWordPlacesSheet, type OwnWordPlaceRow } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { testStrings } from '../test-strings';

const metrics = {
  frame: { x: 0, y: 0, width: 375, height: 667 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const NOWHERE = 'Your words are shown nowhere yet.';

const row = (place: OwnWordPlaceRow['place'], shown: boolean): OwnWordPlaceRow => ({
  place,
  shown,
  label: `Name of ${place}`,
  line: `What ${place} does.`,
});

async function renderSheet(places: readonly OwnWordPlaceRow[]) {
  const onChange = jest.fn();
  const onClose = jest.fn();
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <GestureHandlerRootView>
        <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
          <OwnWordPlacesSheet
            visible
            places={places}
            word="teacup"
            clock="7:45"
            texts={{ title: 'Where to show', done: 'Done', noneShown: NOWHERE }}
            onChange={onChange}
            onClose={onClose}
          />
        </EditionProvider>
      </GestureHandlerRootView>
    </SafeAreaProvider>,
  );
  return { onChange, onClose };
}

/** The reader's word on the picture of a place, which VoiceOver skips. */
const wordOn = (place: string) =>
  within(
    screen.getByTestId(`own-words-place-${place}-picture`, { includeHiddenElements: true }),
  ).queryAllByText('Teacup', { includeHiddenElements: true });

describe('OwnWordPlacesSheet', () => {
  it('draws the word in the places that show it and leaves the others empty', async () => {
    await renderSheet([
      row('feed', true),
      row('games', true),
      row('widget', false),
      row('notifications', true),
    ]);

    expect(wordOn('feed')).not.toEqual([]);
    expect(wordOn('games')).not.toEqual([]);
    expect(wordOn('widget')).toEqual([]);
    expect(wordOn('notifications')).not.toEqual([]);
    expect(screen.getByText('7:45', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.queryByText(NOWHERE)).toBeNull();
  });

  it('says the words are shown nowhere only while every place is off', async () => {
    await renderSheet([row('feed', false), row('widget', false)]);
    expect(screen.getByText(NOWHERE)).toBeOnTheScreen();
  });

  it('turns a place over by a tap on its row, one switch to VoiceOver with its line as the hint', async () => {
    const { onChange } = await renderSheet([row('feed', true), row('widget', false)]);
    const feed = screen.getByRole('switch', { name: 'Name of feed' });
    expect(feed).toBeChecked();
    expect(feed).toHaveProp('accessibilityHint', 'What feed does.');

    await fireEvent.press(feed);
    await fireEvent.press(screen.getByRole('switch', { name: 'Name of widget' }));
    expect(onChange.mock.calls).toEqual([
      ['feed', false],
      ['widget', true],
    ]);
  });

  it('closes on its button', async () => {
    const { onClose } = await renderSheet([row('feed', true)]);
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
