import type { OwnWord, OwnWordDraft } from '@slovo/core';
import {
  coreTokens,
  EditionProvider,
  OwnWordCard,
  OwnWordFeedCard,
  OwnWordMenuSheet,
  OwnWordRow,
  OwnWordSheet,
  TokensProvider,
  type EditionWord,
  type OwnWordSaveRefusal,
} from '@slovo/ui';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import type { ComponentProps, ReactElement } from 'react';
import { AccessibilityInfo } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { testStrings } from '../test-strings';

const strings = testStrings({
  knowledge: {
    known: 'Know',
    unknown: "Don't know",
    review: 'Review',
    swipe: { menu: { close: 'Close' } },
  },
  learning: {
    reviewDay: {
      today: 'today',
      tomorrow: 'tomorrow',
      inDays: { one: 'in {count} day', other: 'in {count} days' },
    },
  },
  ownWords: {
    one: 'My word',
    partsOfSpeech: {
      noun: 'Noun',
      verb: 'Verb',
      adjective: 'Adjective',
      adverb: 'Adverb',
      other: 'Other',
    },
    form: {
      text: 'Word',
      meaning: 'What does it mean?',
      partOfSpeech: 'Part of speech',
      save: 'Save',
      cancel: 'Cancel',
      exists: { title: '“{word}” is here already', message: 'With a meaning' },
      refusal: {
        emptyText: 'Write the word.',
        emptyMeaning: 'Write its meaning.',
        textTooLong: 'The word is too long.',
        meaningTooLong: 'The meaning is too long.',
        duplicate: 'You have it already.',
      },
      failed: 'Could not keep it.',
    },
    screen: { edit: 'Edit', delete: 'Delete' },
  },
});

const metrics = {
  frame: { x: 0, y: 0, width: 375, height: 667 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const shell = (content: ReactElement) => (
  <SafeAreaProvider initialMetrics={metrics}>
    <GestureHandlerRootView>
      <TokensProvider tokens={coreTokens} colorScheme="light">
        <EditionProvider edition={{ locale: 'en' }} strings={strings}>
          {content}
        </EditionProvider>
      </TokensProvider>
    </GestureHandlerRootView>
  </SafeAreaProvider>
);

const word: OwnWord = {
  kind: 'ownWord',
  ownWordId: 'own-1',
  text: 'nightstand',
  meaning: 'A small table by the bed.',
  partOfSpeech: 'noun',
  addedAt: new Date(0),
  editedAt: new Date(0),
  daysUntilReview: 1,
  shown: 'unknown',
};

const none = () => Promise.resolve(undefined);

type SheetProps = ComponentProps<typeof OwnWordSheet>;
const sheet = (props: Partial<SheetProps>) =>
  shell(
    <OwnWordSheet
      visible
      findWord={none}
      onOpenWord={jest.fn()}
      onSave={none}
      onClose={jest.fn()}
      {...props}
    />,
  );

const button = (name: string) => screen.getByRole('button', { name });

afterEach(() => {
  jest.restoreAllMocks();
});

describe('OwnWordRow', () => {
  it('shows two lines of a long meaning, which VoiceOver reads whole', async () => {
    const meaning = 'A small table by the bed, as grandmother called it. '.repeat(6).trim();
    await render(shell(<OwnWordRow word={{ ...word, meaning }} dayShown onPress={jest.fn()} />));

    expect(screen.getByText(meaning)).toHaveProp('numberOfLines', 2);
    expect(button(`nightstand, ${meaning}, tomorrow`)).toBeOnTheScreen();
  });

  it('reads the word, its meaning and its Review day, and opens on a tap', async () => {
    const onPress = jest.fn();
    await render(shell(<OwnWordRow word={word} dayShown onPress={onPress} />));

    await fireEvent.press(button('nightstand, A small table by the bed., tomorrow'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('has no day for a word that is Learned', async () => {
    const learned = { ...word, daysUntilReview: undefined };
    await render(shell(<OwnWordRow word={learned} dayShown onPress={jest.fn()} />));

    expect(button('nightstand, A small table by the bed.')).toBeOnTheScreen();
  });
});

describe('OwnWordSheet', () => {
  it('keeps the word, the meaning and the part of speech the reader gave', async () => {
    const onSave = jest.fn<(draft: OwnWordDraft) => Promise<OwnWordSaveRefusal | undefined>>();
    onSave.mockResolvedValue(undefined);
    await render(sheet({ onSave }));

    expect(screen.getByRole('header', { name: 'My word' })).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Word'), 'to nap');
    await fireEvent.changeText(screen.getByLabelText('What does it mean?'), 'To sleep a little.');
    expect(button('Part of speech: Noun')).toBeSelected();
    await fireEvent.press(button('Part of speech: Verb'));
    await fireEvent.press(button('Save'));

    expect(onSave).toHaveBeenCalledWith({
      text: 'to nap',
      meaning: 'To sleep a little.',
      partOfSpeech: 'verb',
    });
  });

  it('says why a word is refused and keeps it as typed, until it changes', async () => {
    await render(sheet({ onSave: () => Promise.resolve('duplicate') }));

    await fireEvent.changeText(screen.getByLabelText('Word'), 'nap');
    await fireEvent.press(button('Save'));
    expect(await screen.findByText('You have it already.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Word')).toHaveDisplayValue('nap');

    await fireEvent.changeText(screen.getByLabelText('Word'), 'naps');
    expect(screen.queryByText('You have it already.')).not.toBeOnTheScreen();
  });

  it('offers the Word the Edition has and does not save over it', async () => {
    const found: EditionWord = { entryId: 'w1', lemma: 'nap' };
    const onOpenWord = jest.fn();
    const onSave = jest.fn(none);
    const findWord = (text: string) => Promise.resolve(text === 'nap' ? found : undefined);
    await render(sheet({ findWord, onOpenWord, onSave }));

    await fireEvent.changeText(screen.getByLabelText('Word'), 'nap');
    await fireEvent.press(
      await screen.findByRole('button', { name: '“Nap” is here already. With a meaning' }),
    );
    expect(onOpenWord).toHaveBeenCalledWith(found);
    expect(button('Save')).toBeDisabled();

    await fireEvent.changeText(screen.getByLabelText('Word'), 'naps');
    expect(screen.queryByTestId('own-word-exists')).not.toBeOnTheScreen();
    expect(button('Save')).toBeEnabled();
  });

  it('shows the Word the Edition has when «Save» comes before the look-up, keeping what was typed', async () => {
    const found: EditionWord = { entryId: 'w1', lemma: 'nap' };
    // The form's look-up never answers in time; the Core's check at the save does.
    const findWord = () => new Promise<EditionWord | undefined>(() => undefined);
    const onSave = jest.fn(() => Promise.resolve({ inEdition: found }));
    await render(sheet({ findWord, onSave }));

    await fireEvent.changeText(screen.getByLabelText('Word'), 'nap');
    await fireEvent.changeText(screen.getByLabelText('What does it mean?'), 'A short sleep.');
    await fireEvent.press(button('Save'));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(await screen.findByTestId('own-word-exists')).toBeOnTheScreen();
    expect(button('Save')).toBeDisabled();
    expect(screen.getByLabelText('Word')).toHaveDisplayValue('nap');
    expect(screen.getByLabelText('What does it mean?')).toHaveDisplayValue('A short sleep.');
  });

  it('tells VoiceOver that the Edition has the Word, and why «Save» rests', async () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockReturnValue();
    const findWord = () => Promise.resolve({ entryId: 'w1', lemma: 'doze' });
    await render(sheet({ findWord }));
    expect(button('Save')).not.toHaveProp('accessibilityHint', expect.anything());

    await fireEvent.changeText(screen.getByLabelText('Word'), 'doze');
    await screen.findByTestId('own-word-exists');

    expect(announce).toHaveBeenCalledWith('“Doze” is here already', { queue: true });
    expect(button('Save')).toHaveProp('accessibilityHint', '“Doze” is here already');
  });

  it('lets the reader change a word the Edition has come to have since', async () => {
    const findWord = jest.fn(() => Promise.resolve({ entryId: 'w1', lemma: 'nightstand' }));
    await render(sheet({ findWord, initial: word }));

    await fireEvent.changeText(screen.getByLabelText('What does it mean?'), 'A bedside table.');
    expect(findWord).not.toHaveBeenCalled();
    expect(button('Save')).toBeEnabled();
  });
});

describe('OwnWordCard', () => {
  const card = (props: Partial<ComponentProps<typeof OwnWordCard>>) =>
    shell(<OwnWordCard word={word} corner={null} onMark={jest.fn()} {...props} />);

  it('shows the word whole, with its Review day and the mark it has, and marks it', async () => {
    const onMark = jest.fn();
    const meaning = 'A small table by the bed. '.repeat(12).trim();
    await render(card({ word: { ...word, meaning }, onMark }));

    expect(screen.getByLabelText('My word')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Nightstand' })).toBeOnTheScreen();
    expect(screen.getByText('Noun')).toBeOnTheScreen();
    // The whole meaning, which scrolls inside the card rather than ends in «…».
    expect(within(screen.getByTestId('own-word-scroll')).getByText(meaning)).not.toHaveProp(
      'numberOfLines',
      expect.anything(),
    );
    expect(screen.getByLabelText('Review: tomorrow')).toBeOnTheScreen();
    expect(button("Don't know")).toBeSelected();
    await fireEvent.press(button('Know'));
    expect(onMark).toHaveBeenCalledWith('known');
  });

  it('has neither mark chosen again once a marked word comes due', async () => {
    const due: OwnWord = { ...word, shown: 'review' };
    const { rerender } = await render(card({ word: due }));
    await fireEvent.press(button("Don't know"));
    await rerender(card({ word }));
    expect(button("Don't know")).toBeSelected();

    await rerender(card({ word: due }));

    expect(button("Don't know")).not.toBeSelected();
    expect(button('Know')).not.toBeSelected();
  });

  it('has no Review day for a word that is Learned', async () => {
    await render(card({ word: { ...word, daysUntilReview: undefined, shown: 'known' } }));

    expect(screen.getByTestId('own-word-card')).toBeOnTheScreen();
    expect(screen.queryByTestId('own-word-review')).not.toBeOnTheScreen();
  });
});

describe('OwnWordMenuSheet', () => {
  it('offers to change the word and to delete it', async () => {
    const onEdit = jest.fn();
    const onDelete = jest.fn();
    await render(
      shell(
        <OwnWordMenuSheet
          visible
          word={word}
          onEdit={onEdit}
          onDelete={onDelete}
          onClose={jest.fn()}
        />,
      ),
    );

    expect(screen.getByRole('header', { name: 'Nightstand' })).toBeOnTheScreen();
    await fireEvent.press(button('Edit'));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onDelete).not.toHaveBeenCalled();
    await fireEvent.press(button('Delete'));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});

describe('OwnWordFeedCard', () => {
  it('reads whose word it is, the word and its meaning, and opens it with a tap', async () => {
    const onOpen = jest.fn();
    await render(shell(<OwnWordFeedCard word={word} onOpen={onOpen} />));

    await fireEvent.press(
      screen.getByLabelText('My word, nightstand, Noun, A small table by the bed.'),
    );

    expect(screen.getByTestId('feed-own-word-kicker')).toBeTruthy();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
