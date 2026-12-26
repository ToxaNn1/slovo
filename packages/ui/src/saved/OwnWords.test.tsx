import type { OwnWord, OwnWordDraft } from '@slovo/core';
import {
  coreTokens,
  EditionProvider,
  OwnWordCard,
  OwnWordFeedCard,
  OwnWordRow,
  OwnWordSheet,
  TokensProvider,
  type EditionWord,
  type OwnWordSaveRefusal,
} from '@slovo/ui';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ComponentProps, ReactElement } from 'react';
import { AccessibilityInfo } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { testStrings } from '../test-strings';

const strings = testStrings({
  knowledge: { known: 'Know', unknown: "Don't know", review: 'Review' },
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
  it('shows the word with the mark it has, and marks it', async () => {
    const onMark = jest.fn();
    const onEdit = jest.fn();
    await render(
      shell(
        <OwnWordCard
          word={word}
          onMark={onMark}
          actions={[{ label: 'Edit', onPress: onEdit, testID: 'edit' }]}
        />,
      ),
    );

    expect(screen.getByRole('header', { name: 'nightstand' })).toBeOnTheScreen();
    expect(screen.getByText('A small table by the bed.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Review: tomorrow')).toBeOnTheScreen();
    expect(button("Don't know")).toBeSelected();
    await fireEvent.press(button('Know'));
    expect(onMark).toHaveBeenCalledWith('known');
    await fireEvent.press(button('Edit'));
    expect(onEdit).toHaveBeenCalledTimes(1);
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
