import type { EntryRowModel, Haptics } from '@slovo/core';
import { CommunityWordCard, EditionProvider, FeedPage, HapticsProvider } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { testStrings } from '../test-strings';

const strings = testStrings({
  feedNotices: {
    communityWord: {
      title: 'Community word of the week',
      added: { one: '{count} reader saved it', other: '{count} readers saved it' },
      chosen: 'Readers’ choice',
      openWord: 'Open the word',
      openEntry: 'Open the card',
    },
  },
  correctionCard: { insteadOf: 'instead of “{form}”' },
});

/** A Word whose Lemma carries its Stress mark. */
const word: EntryRowModel = {
  kind: 'word',
  entryId: 'w1',
  title: 'me\u0301ek',
  secondLine: 'Quiet and gentle.',
  labelKey: 'word',
  spoken: 'meek, Quiet and gentle.',
  partOfSpeech: 'adjective',
  gender: undefined,
  registers: [],
  rarity: 3,
};

const correction: EntryRowModel = {
  kind: 'correction',
  entryId: 'c1',
  title: 'take into account',
  secondLine: 'take into consideration',
  labelKey: 'correction',
  spoken: 'take into account, take into consideration',
  correctionType: 'calque',
  standardForms: ['take into account'],
};

const haptics: Haptics = {
  selection: jest.fn(),
  impactLight: jest.fn(),
  impactMedium: jest.fn(),
  success: jest.fn(),
  warning: jest.fn(),
};

async function renderFeed(row: EntryRowModel, adds: number) {
  const onOpen = jest.fn();
  await render(
    <GestureHandlerRootView>
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <HapticsProvider haptics={haptics}>
          <FeedPage page={{ phase: 'current', inPager: true, turnToNext: jest.fn() }}>
            <CommunityWordCard
              row={row}
              adds={adds}
              mascot={(width) => <Text>{`mascot ${String(Math.round(width))}`}</Text>}
              onOpen={onOpen}
            />
          </FeedPage>
        </HapticsProvider>
      </EditionProvider>
    </GestureHandlerRootView>,
  );
  return { onOpen };
}

/** Lays the card out: the room of its scroll view, its name and its plate. */
async function layOut({ room, plate }: { room: number; plate: number }) {
  const heights = {
    'feed-notice-communityWord-scroll': room,
    'community-word-title': 68,
    'community-word-plate': plate,
  };
  for (const [testID, height] of Object.entries(heights))
    await fireEvent(screen.getByTestId(testID), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 369, height } },
    });
}

describe('the Community Word card', () => {
  it('shows its name, the Entry and how many readers saved it', async () => {
    await renderFeed(word, 412);

    expect(screen.getByText('Community word of the week')).toBeTruthy();
    expect(screen.getByLabelText('Community word of the week. 412 readers saved it')).toBeTruthy();
    expect(screen.getByText('me\u0301ek')).toBeTruthy();
    expect(screen.getByText('Quiet and gentle.')).toBeTruthy();
  });

  it.each([
    [1, 'Readers’ choice'],
    [9, 'Readers’ choice'],
    [10, '10 readers saved it'],
  ])('tells the number of readers from 10 up: %i', async (adds, text) => {
    await renderFeed(word, adds);

    expect(screen.getByText(text, { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByLabelText(`Community word of the week. ${text}`)).toBeTruthy();
  });

  it('opens the Entry from its plate, read without the Stress mark, and from the button', async () => {
    const { onOpen } = await renderFeed(word, 12);

    await fireEvent.press(screen.getByRole('button', { name: 'meek, Quiet and gentle.' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Open the word' }));

    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('strikes out the form a Correction replaces', async () => {
    await renderFeed(correction, 2);

    expect(screen.getByText('take into account')).toBeTruthy();
    expect(screen.getByText('instead of “take into consideration”')).toBeTruthy();
    expect(screen.getByText('take into consideration')).toHaveStyle({
      textDecorationLine: 'line-through',
    });
    expect(screen.getByRole('button', { name: 'Open the card' })).toBeTruthy();
  });

  it.each([
    [500, 200, 'mascot 190'],
    [430, 200, 'mascot 137'],
  ])('draws the Mascot in the room left: %i tall', async (room, plate, mascot) => {
    await renderFeed(word, 12);
    await layOut({ room, plate });

    expect(screen.getByText(mascot)).toBeTruthy();
  });

  it('draws its rays and plates in layers over the padding, where 100% is the whole box', async () => {
    await renderFeed(correction, 412);
    const layers = screen.getAllByTestId('community-word-layer', { includeHiddenElements: true });
    // The rays, the name, the Entry and the note.
    expect(layers).toHaveLength(4);
    for (const layer of layers) {
      expect(layer).toHaveStyle({ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 });
      const [drawing] = layer.children;
      expect(drawing).toHaveProp('width', '100%');
      expect(drawing).not.toHaveStyle({ position: 'absolute' });
    }
  });

  it('leaves the Mascot out where a long text takes its room', async () => {
    await renderFeed(word, 12);
    await layOut({ room: 430, plate: 320 });

    expect(screen.queryByText(/mascot/)).toBeNull();
  });
});
