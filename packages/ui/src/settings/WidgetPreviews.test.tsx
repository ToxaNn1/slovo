import type { FontFiles } from '@slovo/contracts';
import { coreTokens, EditionProvider, TokensProvider, WidgetPreviews } from '@slovo/ui';
import { describe, expect, it } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { testStrings } from '../test-strings';

const strings = testStrings({});

/** The drawing is a picture VoiceOver skips, so its queries look among hidden elements. */
const HIDDEN = { includeHiddenElements: true };

const NAMES = { small: 'Small', medium: 'Medium', large: 'Large', lockScreen: 'Lock Screen' };

async function renderPreviews(
  lockScreen: boolean,
  onPick?: (size: string) => void,
  more: Partial<Parameters<typeof WidgetPreviews>[0]> = {},
) {
  await render(
    <EditionProvider edition={{ locale: 'en' }} strings={strings}>
      <WidgetPreviews
        testID="previews"
        title="Rare word"
        accessibilityLabel="Widgets"
        names={NAMES}
        lockScreen={lockScreen}
        mode="ALL WORDS"
        lemma="word"
        definition="a short line"
        {...(onPick !== undefined && { onPick })}
        {...more}
      />
    </EditionProvider>,
  );
}

describe('WidgetPreviews', () => {
  it('opens on the medium widget and flips to each size the reader taps', async () => {
    await renderPreviews(true);
    expect(screen.getByTestId('previews-widget-medium', HIDDEN)).toHaveTextContent(/a short line/);

    await fireEvent.press(screen.getByTestId('previews-small'));
    expect(screen.getByTestId('previews-widget-small', HIDDEN)).toHaveTextContent(/word/);
    expect(screen.queryByTestId('previews-widget-medium', HIDDEN)).toBeNull();
    expect(screen.getByTestId('previews-small')).toBeSelected();
    // The small widget draws the Word alone, without its short line.
    expect(screen.getByTestId('previews-widget-small', HIDDEN)).not.toHaveTextContent(
      /a short line/,
    );

    await fireEvent.press(screen.getByTestId('previews-large'));
    expect(screen.getByTestId('previews-widget-large', HIDDEN)).toHaveTextContent(/a short line/);

    await fireEvent.press(screen.getByTestId('previews-lockScreen'));
    expect(screen.getByTestId('previews-widget-lockScreen', HIDDEN)).toHaveTextContent(/word/);
    expect(screen.getByTestId('previews-widget-lockScreen', HIDDEN)).toHaveTextContent(/ALL WORDS/);
  });

  it('tells each preview the reader picks', async () => {
    const picked: string[] = [];
    await renderPreviews(true, (size) => picked.push(size));

    await fireEvent.press(screen.getByTestId('previews-lockScreen'));
    await fireEvent.press(screen.getByTestId('previews-small'));

    expect(picked).toEqual(['lockScreen', 'small']);
  });

  it('offers the lock-screen preview only when it is given', async () => {
    await renderPreviews(false);
    expect(screen.getByText('Small')).toBeOnTheScreen();
    expect(screen.getByText('Medium')).toBeOnTheScreen();
    expect(screen.getByText('Large')).toBeOnTheScreen();
    expect(screen.queryByText('Lock Screen')).toBeNull();
  });

  it('marks no preview with a ✓, as nothing is chosen for good', async () => {
    await renderPreviews(true);
    expect(screen.queryByText('✓')).toBeNull();
    expect(screen.queryByTestId('choice-mark')).toBeNull();
  });

  it('draws the sound, heart and share buttons on the medium and the large widget while they are on', async () => {
    await renderPreviews(true, undefined, { buttons: true });
    expect(screen.getByTestId('previews-widget-medium-buttons', HIDDEN)).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('previews-large'));
    expect(screen.getByTestId('previews-widget-large-buttons', HIDDEN)).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('previews-small'));
    expect(screen.queryByTestId('previews-widget-small-buttons', HIDDEN)).toBeNull();
  });

  it('draws no buttons while they are off', async () => {
    await renderPreviews(true);
    expect(screen.queryByTestId('previews-widget-medium-buttons', HIDDEN)).toBeNull();
  });

  it('draws the Pinned Word with its sticker on the home-screen widgets, never on the lock screen', async () => {
    await renderPreviews(true, undefined, {
      pinned: { sticker: 'MY WORD', lemma: 'pinned', definition: 'its line' },
    });
    expect(screen.getByTestId('previews-widget-medium', HIDDEN)).toHaveTextContent(/MY WORD/);
    expect(screen.getByTestId('previews-widget-medium', HIDDEN)).toHaveTextContent(/pinned/);
    expect(screen.getByTestId('previews-widget-medium-pin', HIDDEN)).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('previews-large'));
    expect(screen.getByTestId('previews-widget-large-pin', HIDDEN)).toBeOnTheScreen();

    // The small widget has no room for the pin beside the words.
    await fireEvent.press(screen.getByTestId('previews-small'));
    expect(screen.getByTestId('previews-widget-small', HIDDEN)).toHaveTextContent(/MY WORD/);
    expect(screen.queryByTestId('previews-widget-small-pin', HIDDEN)).toBeNull();

    await fireEvent.press(screen.getByTestId('previews-lockScreen'));
    expect(screen.getByTestId('previews-widget-lockScreen', HIDDEN)).toHaveTextContent(/ALL WORDS/);
    expect(screen.getByTestId('previews-widget-lockScreen', HIDDEN)).not.toHaveTextContent(
      /MY WORD/,
    );
  });

  it('draws the Widget Quiz under the switcher with its question and four options', async () => {
    await renderPreviews(false, undefined, {
      quiz: {
        title: 'Quiz',
        sticker: 'WHICH WORD?',
        definition: 'a riddle',
        options: ['one', 'two', 'three', 'four'],
        hint: 'only its background',
      },
    });

    expect(screen.getByRole('header', { name: 'Quiz' })).toBeOnTheScreen();
    expect(screen.getByTestId('previews-quiz-hint')).toHaveTextContent('only its background');
    const quiz = screen.getByTestId('previews-quiz', HIDDEN);
    expect(quiz).toHaveTextContent(/WHICH WORD\?/);
    expect(quiz).toHaveTextContent(/a riddle/);
    for (const option of ['one', 'two', 'three', 'four']) {
      expect(quiz).toHaveTextContent(new RegExp(option));
    }
  });

  it('keeps an option of the Widget Quiz whole on one line, as the widget does', async () => {
    await renderPreviews(false, undefined, {
      quiz: {
        title: 'Quiz',
        sticker: 'WHICH WORD?',
        definition: 'a question',
        options: ['short', 'deetymologisation', 'third', 'fourth'],
        hint: 'only its background',
      },
    });
    const option = screen.getByText('deetymologisation', HIDDEN);
    expect(option.props['numberOfLines']).toBe(1);
    expect(option.props['adjustsFontSizeToFit']).toBe(true);
  });

  it('draws the widgets in the Edition’s own look in a Word Font and a Colour Set, and the switcher in the reader’s', async () => {
    const file = (family: string): FontFiles => ({
      files: [{ weight: '700', family }],
      trackingScale: 1,
    });
    const tokens = {
      ...coreTokens,
      colors: {
        light: { ...coreTokens.colors.light, ink: '#123456', tile: '#654321', muted: '#ABCDEF' },
        dark: coreTokens.colors.dark,
      },
      fontFamilies: { word: file('Book'), ui: file('BookText') },
      brandFontFamilies: { word: 'Brand', ui: 'BrandText' },
    };
    await render(
      <TokensProvider tokens={tokens} colorScheme="light">
        <EditionProvider edition={{ locale: 'en' }} strings={strings}>
          <WidgetPreviews
            testID="previews"
            title="Rare word"
            accessibilityLabel="Widgets"
            names={NAMES}
            lockScreen
            mode="ALL WORDS"
            lemma="lemma"
            definition="a short line"
            quiz={{
              title: 'Quiz',
              sticker: 'WHICH WORD?',
              definition: 'a riddle',
              options: ['one', 'two', 'three', 'four'],
              hint: 'hold',
            }}
          />
        </EditionProvider>
      </TokensProvider>,
    );

    expect(screen.getByText('lemma', HIDDEN)).toHaveStyle({ fontFamily: 'Brand' });
    expect(screen.getByText('a riddle', HIDDEN)).toHaveStyle({ fontFamily: 'BrandText' });
    const { ink, tile } = coreTokens.colors.light;
    expect(screen.getByText('lemma', HIDDEN)).toHaveStyle({ color: ink });
    expect(screen.getByText('a riddle', HIDDEN)).toHaveStyle({ color: ink });
    for (const id of ['previews-widget-medium', 'previews-quiz']) {
      expect(screen.getByTestId(id, HIDDEN)).toHaveStyle({ backgroundColor: tile });
    }
    expect(screen.getByText('Rare word')).toHaveStyle({ color: '#ABCDEF' });
    expect(screen.getByText(NAMES.small)).toHaveStyle({ fontFamily: 'BookText' });
  });

  it('names the Word widget and says under it how to change it', async () => {
    await renderPreviews(false, undefined, { hint: 'hold it' });
    expect(screen.getByRole('header', { name: 'Rare word' })).toBeOnTheScreen();
    expect(screen.getByTestId('previews-hint')).toHaveTextContent('hold it');
  });

  it('draws no Widget Quiz while it is off', async () => {
    await renderPreviews(false);
    expect(screen.queryByTestId('previews-quiz', HIDDEN)).toBeNull();
  });
});
