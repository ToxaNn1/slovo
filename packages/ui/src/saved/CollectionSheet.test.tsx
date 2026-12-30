import type { Collection } from '@slovo/core';
import {
  CollectionSheet,
  coreTokens,
  EditionProvider,
  TapsProvider,
  TokensProvider,
} from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { testStrings } from '../test-strings';
import { typeRoles } from '../tokens';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const strings = testStrings({
  back: 'Back',
  collections: {
    count: { one: '{count} word', other: '{count} words' },
    sheet: {
      title: 'To a collection',
      rowLabel: '{name}, {count}',
      empty: 'No collections yet',
      newCollection: 'New collection',
      namePlaceholder: 'Collection name',
      create: 'Create',
      done: 'Done',
      nameFailed: 'Could not keep it.',
    },
  },
});

function collection(id: string, name: string, count: number): Collection {
  return {
    id,
    name,
    count,
    entryCount: count,
    createdAt: new Date('2026-11-01T10:00:00Z'),
    newestLemmas: [],
  };
}

type Create = (name: string) => Promise<string | undefined>;

function sheet({
  collections = [collection('c1', 'Essays', 1), collection('c2', 'Trips', 3)],
  filed = ['c2'],
  onToggle = jest.fn(),
  onCreate = jest.fn<Create>().mockResolvedValue(undefined),
  onClose = jest.fn(),
}: {
  collections?: readonly Collection[];
  filed?: readonly string[];
  onToggle?: (collectionId: string, filed: boolean) => void;
  onCreate?: Create;
  onClose?: () => void;
} = {}) {
  return (
    <SafeAreaProvider initialMetrics={metrics}>
      <TokensProvider tokens={coreTokens} colorScheme="light">
        <EditionProvider edition={{ locale: 'en' }} strings={strings}>
          <CollectionSheet
            visible
            collections={collections}
            isFiled={(id) => filed.includes(id)}
            onToggle={onToggle}
            onCreate={onCreate}
            onClose={onClose}
          />
        </EditionProvider>
      </TokensProvider>
    </SafeAreaProvider>
  );
}

/** What `onCreate` resolves to once the test says so. */
function answerLater() {
  let resolve: (refusal: string | undefined) => void = () => undefined;
  const promise = new Promise<string | undefined>((done) => {
    resolve = done;
  });
  return {
    promise,
    resolve: (refusal: string | undefined) => {
      resolve(refusal);
    },
  };
}

const newCollection = () => screen.getByRole('button', { name: 'New collection' });
const field = () => screen.getByLabelText('Collection name');
const create = () => screen.getByRole('button', { name: 'Create' });

describe('CollectionSheet', () => {
  it('shows each Collection as a cover with its count, checked where the Entry is filed', async () => {
    await render(sheet());

    expect(screen.getByRole('checkbox', { name: 'Essays, 1 word' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Trips, 3 words' })).toBeChecked();
    expect(newCollection()).toBeOnTheScreen();
    expect(screen.queryByLabelText('Collection name')).not.toBeOnTheScreen();
  });

  it('writes on the red cover in the text colour of the red', async () => {
    await render(sheet());

    const { accent, onAccent } = coreTokens.colors.light;
    expect(screen.getByRole('checkbox', { name: 'Essays, 1 word' })).toHaveStyle({
      backgroundColor: accent,
    });
    expect(screen.getByText('Essays')).toHaveStyle({ color: onAccent });
  });

  it('files the Entry in an unchecked Collection and takes it out of a checked one', async () => {
    const onToggle = jest.fn();
    await render(sheet({ onToggle }));

    await fireEvent.press(screen.getByRole('checkbox', { name: 'Essays, 1 word' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Trips, 3 words' }));

    expect(onToggle.mock.calls).toEqual([
      ['c1', true],
      ['c2', false],
    ]);
  });

  it('says there are no Collections yet, with a new one as the only button', async () => {
    await render(sheet({ collections: [] }));

    expect(screen.getByText('No collections yet')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeOnTheScreen();
    await fireEvent.press(newCollection());
    expect(field()).toBeOnTheScreen();
  });

  it('names a new Collection in a step of its own, its cover written with the field', async () => {
    const onCreate = jest.fn<Create>().mockResolvedValue(undefined);
    await render(sheet({ onCreate }));

    await fireEvent.press(newCollection());
    expect(screen.queryByRole('checkbox')).not.toBeOnTheScreen();
    await fireEvent.changeText(field(), 'Poems');
    expect(
      screen.getByTestId('collection-preview-name', { includeHiddenElements: true }),
    ).toHaveTextContent('Poems');
    await fireEvent.press(create());

    expect(onCreate).toHaveBeenCalledWith('Poems');
    expect(screen.queryByLabelText('Collection name')).not.toBeOnTheScreen();
    expect(screen.getByRole('checkbox', { name: 'Trips, 3 words' })).toBeOnTheScreen();
  });

  it('grows the cover being named with a long name, and shrinks the name where the sheet is short', async () => {
    await render(sheet());
    await fireEvent.press(newCollection());
    await fireEvent.changeText(field(), 'Words to tell my child one day');
    const hidden = { includeHiddenElements: true };
    const cover = () => screen.getByTestId('collection-preview', hidden);
    const drawn = () => screen.getByTestId('collection-preview-name', hidden);
    const { size } = typeRoles.collectionPreviewName;

    const lines = Array.from({ length: 8 }, (_, line) => ({ y: line * 20, height: 20, width: 90 }));
    await fireEvent(screen.getByTestId('collection-preview-whole', hidden), 'textLayout', {
      nativeEvent: { lines },
    });
    // The name's eight lines and the padding around them.
    expect(cover()).toHaveStyle({ height: 184 });
    await fireEvent(cover(), 'layout', { nativeEvent: { layout: { height: 184 } } });
    expect(drawn()).toHaveStyle({ fontSize: size });

    await fireEvent(cover(), 'layout', { nativeEvent: { layout: { height: 120 } } });
    // Text shrinks by the root of its area: 96 points are left of the 160 it asks.
    expect(drawn()).toHaveStyle({ fontSize: size * Math.sqrt(96 / 160) * 0.95 });
  });

  it('goes back to the covers and forgets the name typed', async () => {
    const onCreate = jest.fn<Create>();
    await render(sheet({ onCreate }));

    await fireEvent.press(newCollection());
    await fireEvent.changeText(field(), 'Poems');
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('checkbox', { name: 'Essays, 1 word' })).toBeOnTheScreen();
    expect(onCreate).not.toHaveBeenCalled();

    await fireEvent.press(newCollection());
    expect(field()).toHaveDisplayValue('');
  });

  it('keeps «Create» disabled until the name has a letter', async () => {
    const onCreate = jest.fn<Create>().mockResolvedValue(undefined);
    await render(sheet({ onCreate }));

    await fireEvent.press(newCollection());
    expect(create()).toBeDisabled();
    await fireEvent.changeText(field(), '   ');
    await fireEvent.press(create());
    expect(onCreate).not.toHaveBeenCalled();
    await fireEvent.changeText(field(), 'Poems');
    expect(create()).toBeEnabled();
  });

  it('keeps a refused name with its reason, and takes it again only once it is changed', async () => {
    const onCreate = jest.fn<Create>().mockResolvedValue('That name is taken');
    await render(sheet({ onCreate }));

    await fireEvent.press(newCollection());
    await fireEvent.changeText(field(), 'Essays');
    await fireEvent(field(), 'submitEditing');

    expect(screen.getByText('That name is taken')).toBeOnTheScreen();
    expect(field()).toHaveDisplayValue('Essays');
    expect(create()).toBeDisabled();
    await fireEvent(field(), 'submitEditing');
    expect(onCreate).toHaveBeenCalledTimes(1);

    await fireEvent.changeText(field(), 'Essays 2');
    expect(screen.queryByText('That name is taken')).not.toBeOnTheScreen();
    expect(create()).toBeEnabled();
  });

  it('lets the same name be tried again when keeping it failed', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const onCreate = jest.fn<Create>().mockRejectedValueOnce(new Error('disk full'));
    onCreate.mockResolvedValue(undefined);
    await render(sheet({ onCreate }));

    await fireEvent.press(newCollection());
    await fireEvent.changeText(field(), 'Poems');
    await fireEvent.press(create());
    expect(screen.getByText('Could not keep it.')).toBeOnTheScreen();

    await fireEvent.press(create());
    expect(onCreate).toHaveBeenCalledTimes(2);
    expect(screen.queryByLabelText('Collection name')).not.toBeOnTheScreen();
  });

  it.each([
    ["Android's back", () => screen.getByTestId('collection-sheet'), 'requestClose'],
    [
      "VoiceOver's escape",
      () => screen.getByTestId('collection-sheet-panel'),
      'accessibilityEscape',
    ],
  ])('goes a step back from the naming on %s, and closes from the covers', async (_, on, event) => {
    const onClose = jest.fn();
    await render(sheet({ onClose }));

    await fireEvent.press(newCollection());
    await fireEvent(on(), event);
    expect(screen.getByRole('checkbox', { name: 'Essays, 1 word' })).toBeOnTheScreen();
    expect(onClose).not.toHaveBeenCalled();

    await fireEvent(on(), event);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('passes over a refusal of a name changed while it was being kept', async () => {
    const answer = answerLater();
    await render(sheet({ onCreate: () => answer.promise }));

    await fireEvent.press(newCollection());
    await fireEvent.changeText(field(), 'Essays');
    await fireEvent.press(create());
    await fireEvent.changeText(field(), 'Essays 2');
    await act(async () => {
      answer.resolve('That name is taken');
      await answer.promise;
    });

    expect(screen.queryByText('That name is taken')).not.toBeOnTheScreen();
    expect(create()).toBeEnabled();
  });

  it('stays on a naming begun anew when the Collection of the one left is made', async () => {
    const answer = answerLater();
    await render(sheet({ onCreate: () => answer.promise }));

    await fireEvent.press(newCollection());
    await fireEvent.changeText(field(), 'Poems');
    await fireEvent.press(create());
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    await fireEvent.press(newCollection());
    await act(async () => {
      answer.resolve(undefined);
      await answer.promise;
    });

    expect(field()).toHaveDisplayValue('');
  });

  it('moves VoiceOver to each step, and to the Collection just made', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockReturnValue();
    focus.mockClear();
    const { rerender } = await render(sheet());
    expect(focus).not.toHaveBeenCalled();

    await fireEvent.press(newCollection());
    expect(focus).toHaveBeenCalledTimes(1);
    await fireEvent.changeText(field(), 'Poems ');
    await fireEvent.press(create());
    // The covers may be drawn before the new one is among them.
    expect(focus).toHaveBeenCalledTimes(1);
    await rerender(sheet({ collections: [collection('c3', 'Poems', 1)] }));
    expect(focus).toHaveBeenCalledTimes(2);
  });

  it('reports a tap on the tile of a new Collection', async () => {
    const onTap = jest.fn();
    await render(<TapsProvider tapped={onTap}>{sheet()}</TapsProvider>);

    await fireEvent.press(newCollection());
    expect(onTap).toHaveBeenCalledWith('collection-new');
  });

  it('only closes with «Done»', async () => {
    const onClose = jest.fn();
    const onToggle = jest.fn();
    await render(sheet({ onClose, onToggle }));

    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onToggle).not.toHaveBeenCalled();
  });
});
