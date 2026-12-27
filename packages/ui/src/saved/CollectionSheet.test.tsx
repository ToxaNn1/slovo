import type { Collection } from '@slovo/core';
import { CollectionSheet, coreTokens, EditionProvider, TokensProvider } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { testStrings } from '../test-strings';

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
      within(
        screen.getByTestId('collection-preview', { includeHiddenElements: true }),
      ).getAllByText('Poems', { includeHiddenElements: true }),
    ).not.toHaveLength(0);
    await fireEvent.press(create());

    expect(onCreate).toHaveBeenCalledWith('Poems');
    expect(screen.queryByLabelText('Collection name')).not.toBeOnTheScreen();
    expect(screen.getByRole('checkbox', { name: 'Trips, 3 words' })).toBeOnTheScreen();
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

  it('only closes with «Done»', async () => {
    const onClose = jest.fn();
    const onToggle = jest.fn();
    await render(sheet({ onClose, onToggle }));

    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onToggle).not.toHaveBeenCalled();
  });
});
