import type { EntryRowModel } from '@slovo/core';
import {
  CollectionHeader,
  CollectionShareButton,
  CollectionWordRow,
  coreTokens,
  EditionProvider,
  TokensProvider,
} from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { testStrings } from '../test-strings';

const strings = testStrings({
  collections: { entries: { remove: 'Remove', removeLabel: 'Remove «{title}» from «{name}»' } },
  correctionCard: { insteadOf: 'instead of {form}' },
});

const word: EntryRowModel = {
  kind: 'word',
  entryId: 'w1',
  title: 'ríver',
  secondLine: 'what river means',
  labelKey: 'word',
  spoken: 'river, what river means',
  partOfSpeech: 'noun',
  gender: undefined,
  registers: [],
  rarity: 3,
};

const within = (children: ReactNode) =>
  render(
    <GestureHandlerRootView>
      <TokensProvider tokens={coreTokens} colorScheme="light">
        <EditionProvider edition={{ locale: 'en' }} strings={strings}>
          {children}
        </EditionProvider>
      </TokensProvider>
    </GestureHandlerRootView>,
  );

describe('CollectionHeader', () => {
  it('shows the name and the count, and goes back or opens the menu', async () => {
    const back = jest.fn();
    const menu = jest.fn();
    await within(
      <CollectionHeader
        name="For essays"
        count="5 words"
        back={{ label: 'Collections', onPress: back }}
        menu={{ label: 'Actions', open: false, onPress: menu }}
      />,
    );

    expect(screen.getByRole('header', { name: 'For essays' })).toBeOnTheScreen();
    expect(screen.getByText('5 words')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Collections' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Actions' }));
    expect(back).toHaveBeenCalledTimes(1);
    expect(menu).toHaveBeenCalledTimes(1);
  });

  it('has no menu while the Collection is gone', async () => {
    await within(
      <CollectionHeader
        name=""
        count="0 words"
        back={{ label: 'Collections', onPress: jest.fn() }}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Actions' })).toBeNull();
  });
});

describe('CollectionWordRow', () => {
  it('opens the Entry, and takes it out of the Collection once its row has folded away', async () => {
    jest.useFakeTimers();
    const open = jest.fn();
    const remove = jest.fn(() => Promise.resolve());
    await within(
      <CollectionWordRow
        item={{
          kind: 'entry',
          entryId: 'w1',
          row: word,
          addedAt: new Date('2026-10-13T09:00:00Z'),
        }}
        collectionName="For essays"
        onPress={open}
        onRemove={remove}
      />,
    );

    expect(screen.getByText('what river means')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('ríver'));
    await fireEvent(screen.getByTestId('collection-row-w1-open'), 'accessibilityAction', {
      nativeEvent: { actionName: 'remove' },
    });
    expect(open).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(300);
    });
    expect(remove).toHaveBeenCalledTimes(1);
    await screen.unmount();
    expect(remove).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  /** The row of `word`, whose «Remove» has just been chosen. */
  async function removed(remove: () => Promise<void>) {
    await within(
      <CollectionWordRow
        item={{
          kind: 'entry',
          entryId: 'w1',
          row: word,
          addedAt: new Date('2026-10-13T09:00:00Z'),
        }}
        collectionName="For essays"
        onPress={jest.fn()}
        onRemove={remove}
      />,
    );
    await fireEvent(screen.getByTestId('collection-row-w1-open'), 'accessibilityAction', {
      nativeEvent: { actionName: 'remove' },
    });
  }

  it('takes the Entry out also when the screen goes before the row has folded away', async () => {
    jest.useFakeTimers();
    const remove = jest.fn(() => Promise.resolve());
    await removed(remove);
    expect(remove).not.toHaveBeenCalled();

    await screen.unmount();

    expect(remove).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('stays folded and out of touch until the removal is done, and is back when it failed', async () => {
    jest.useFakeTimers();
    let done!: () => void;
    await removed(() => new Promise<void>((resolve) => (done = resolve)));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(300);
    });
    const around = () => {
      let view = screen.getByTestId('collection-row-w1').parent;
      while (view !== null && !['none', 'auto'].includes(String(view.props['pointerEvents'])))
        view = view.parent;
      return view;
    };
    expect(around()).toHaveProp('pointerEvents', 'none');

    // Still listed once it is over: it could not be taken out.
    await act(async () => {
      done();
      await Promise.resolve();
    });
    expect(around()).toHaveProp('pointerEvents', 'auto');
    jest.useRealTimers();
  });
});

describe('CollectionShareButton', () => {
  it('shares the Collection', async () => {
    const share = jest.fn();
    await within(<CollectionShareButton label="Share link" onPress={share} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Share link' }));
    expect(share).toHaveBeenCalledTimes(1);
  });

  it('sets its label on one line, shrunk to fit a narrow screen', async () => {
    await within(<CollectionShareButton label="Share link" onPress={jest.fn()} />);

    expect(screen.getByText('Share link')).toHaveProp('numberOfLines', 1);
    expect(screen.getByText('Share link')).toHaveProp('adjustsFontSizeToFit', true);
  });

  it('takes no tap while the link is asked for', async () => {
    const share = jest.fn();
    await within(<CollectionShareButton label="Share link" onPress={share} busy />);

    await fireEvent.press(screen.getByRole('button', { name: 'Share link' }));
    expect(share).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Share link' })).toBeBusy();
  });
});
