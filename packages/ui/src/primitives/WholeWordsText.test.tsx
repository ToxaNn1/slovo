import type { FontFiles } from '@slovo/contracts';
import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import { makeMutable } from 'react-native-reanimated';

import { FontSizeProvider } from '../providers/FontSizeProvider';
import { TokensProvider } from '../providers/TokensProvider';
import { coreTokens, titleScale, typeRoles, typeStyle } from '../tokens';
import { layOutRoom, measureLines } from './text-fit.testing';
import { widthScale } from './TextFit';
import { WholeWordsText } from './WholeWordsText';

/** Lays the text's line out `width` wide. */
async function layOut(testID: string, width: number) {
  const line = screen.getByTestId(testID).parent;
  if (line === null) throw new Error('The text has no line around it');
  await layOutRoom(line, width);
}

/** Reports the widest word, at the size the text is tried at, as `width` wide. */
async function measureWords(testID: string, width: number) {
  await measureLines(screen.getByTestId(`${testID}-words`, { includeHiddenElements: true }), [
    width,
  ]);
}

/** Reports the whole text, at the size it is tried at, as taking `count` lines. */
async function countLines(testID: string, count: number) {
  await measureLines(
    screen.getByTestId(`${testID}-lines`, { includeHiddenElements: true }),
    Array.from({ length: count }, () => 100),
  );
}

describe('WholeWordsText', () => {
  it('draws and measures in the Word Font in effect, tracked as it asks', async () => {
    const book: FontFiles = { files: [{ weight: '800', family: 'Book' }], trackingScale: 0.5 };
    const tokens = { ...coreTokens, fontFamilies: { word: book, ui: undefined } };
    await render(
      <TokensProvider tokens={tokens} colorScheme="light">
        <WholeWordsText
          testID="word"
          text="Hedgehog"
          typeRole="heroWord"
          stepped
          style={typeStyle('heroWord', tokens)}
        />
      </TokensProvider>,
    );
    // The role tracks its 44 points by -1.3, of which this font keeps half.
    const inBook: TextStyle = {
      fontFamily: 'Book',
      fontWeight: '800',
      fontSize: 44,
      letterSpacing: -0.65,
    };
    expect(screen.getByTestId('word')).toHaveStyle(inBook);
    expect(screen.getByTestId('word-words', { includeHiddenElements: true })).toHaveStyle(inBook);
  });

  it('holds a one-letter word to the word after it, so it never ends a line (QA 10.12)', async () => {
    await render(
      <WholeWordsText testID="tile" text="Body a mind" typeRole="heroWord" style={{}} />,
    );
    const asIs = { normalizer: (text: string) => text };
    expect(screen.getByText('Body a\u00a0mind', asIs)).toBeOnTheScreen();
    expect(screen.queryByText('Body a mind', asIs)).toBeNull();
  });

  it('gives a capital mark room at the size it draws a word role at', async () => {
    // The hero word, drawn at 58 on a 58-point line:
    // the Stress mark over «ї» needs 1.325 × 58 = 76.9 points, so 19 above the line.
    await render(
      <WholeWordsText
        testID="word"
        text="Hedgehog"
        typeRole="heroWord"
        size={{ fontSize: 58, lineHeight: 58 }}
        style={typeStyle('heroWord', coreTokens)}
      />,
    );
    expect(screen.getByTestId('word')).toHaveStyle({ paddingTop: 19, marginTop: -19 });
  });

  it('adds no room when the line already holds the marks', async () => {
    // A line 1.4 × its size already clears the marks.
    await render(
      <WholeWordsText
        testID="word"
        text="Hedgehog"
        typeRole="heroWord"
        size={{ fontSize: 51, lineHeight: 71.4 }}
        style={typeStyle('heroWord', coreTokens)}
      />,
    );
    expect(screen.getByTestId('word')).toHaveStyle({ paddingTop: 0, marginTop: 0 });
  });

  it('keeps a phrase to its lines and a single word to one, shrinking rather than breaking', async () => {
    await render(
      <>
        <WholeWordsText
          testID="phrase"
          text="Take part"
          typeRole="heroWord"
          lines={3}
          style={typeStyle('heroWord', coreTokens)}
        />
        <WholeWordsText
          testID="word"
          text="Hedgehog"
          typeRole="heroWord"
          lines={3}
          style={typeStyle('heroWord', coreTokens)}
        />
      </>,
    );
    expect(screen.getByTestId('phrase').props).toMatchObject({
      numberOfLines: 3,
      adjustsFontSizeToFit: true,
      minimumFontScale: 0.5,
    });
    expect(screen.getByTestId('word').props).toMatchObject({
      numberOfLines: 1,
      adjustsFontSizeToFit: true,
      minimumFontScale: 0.5,
    });
  });

  // A view that hugs its text, as the struck form's does, is as wide as the word:
  // shrinking it there would narrow the view and shrink the word again, to nothing.
  it('keeps its size when the widest word fits the line exactly', async () => {
    await render(
      <WholeWordsText
        testID="word"
        text="Hedgehog"
        typeRole="heroWord"
        style={typeStyle('heroWord', coreTokens)}
      />,
    );
    const shown = screen.getByTestId('word');
    const line = shown.parent;
    if (line === null) throw new Error('The word has no line around it');
    await layOutRoom(line, 240);
    const measured = screen
      .getAllByText('Hedgehog', { includeHiddenElements: true })
      .find((element) => element !== shown);
    if (measured === undefined) throw new Error('The word is not measured');
    await measureLines(measured, [240]);

    expect(screen.getByTestId('word')).toHaveStyle({ fontSize: 44 });
  });

  it('keeps the start size for a short word', async () => {
    await render(
      <WholeWordsText
        testID="word"
        text="Hedgehog"
        typeRole="heroWord"
        lines={2}
        stepped
        style={typeStyle('heroWord', coreTokens)}
      />,
    );
    await layOut('word', 300);
    await measureWords('word', 120);

    expect(screen.getByTestId('word')).toHaveStyle({ fontSize: 44 });
    expect(screen.getByTestId('word')).not.toHaveStyle({ opacity: 0 });
  });

  it('draws a word too wide for its line at the next lower step of the scale, never a fraction', async () => {
    await render(
      <WholeWordsText
        testID="word"
        text="Synchrophasotron"
        typeRole="heroWord"
        lines={2}
        stepped
        style={typeStyle('heroWord', coreTokens)}
      />,
    );
    await layOut('word', 300);
    // At 44 the word takes 320 of the line's 300: (300 − 1) / 320 of 44 would be 41.1.
    await measureWords('word', 320);
    expect(screen.getByTestId('word')).toHaveStyle({ opacity: 0 });
    // At 40 it takes 320 × 40 / 44 = 290.9, which fits.
    await measureWords('word', 290.9);

    const word = screen.getByTestId('word');
    expect(word).toHaveStyle({ fontSize: 40 });
    expect(word).not.toHaveStyle({ opacity: 0 });
    // A single word stays whole on its one line.
    expect(word.props).toMatchObject({ numberOfLines: 1 });
  });

  it('jumps to the step its widest word fits at in one measure, not a pass per step (27.11 pass)', async () => {
    await render(
      <WholeWordsText
        testID="word"
        text="Synchrophasotronically"
        typeRole="heroWord"
        lines={2}
        stepped
        style={typeStyle('heroWord', coreTokens)}
      />,
    );
    await layOut('word', 300);
    // At 44 the word takes 560: it fits at 300 / 560 × 44 = 23.6 or less, so at 22.
    await measureWords('word', 560);
    expect(screen.getByTestId('word')).toHaveStyle({ fontSize: 22, opacity: 0 });
    await measureWords('word', 280);

    const word = screen.getByTestId('word');
    expect(word).toHaveStyle({ fontSize: 22 });
    expect(word).not.toHaveStyle({ opacity: 0 });
  });

  it('takes the steps of the scale at the in-app text size', async () => {
    // At the larger ladder step every step is 51 / 44 of its size at M, as the Lemma grows.
    await render(
      <FontSizeProvider size={'larger'}>
        <WholeWordsText
          testID="word"
          text="Synchrophasotron"
          typeRole="heroWord"
          size={{ fontSize: 51, lineHeight: 66.3 }}
          lines={2}
          stepped
          style={typeStyle('heroWord', coreTokens)}
        />
      </FontSizeProvider>,
    );
    await layOut('word', 340);
    await measureWords('word', 371.2);
    await measureWords('word', 326.6);

    expect(screen.getByTestId('word')).toHaveStyle({ fontSize: (40 * 51) / 44 });
  });

  it('steps a phrase down until it fits its lines, wrapping only between words', async () => {
    await render(
      <WholeWordsText
        testID="phrase"
        text="Beat the bushes all day"
        typeRole="idiomExpression"
        lines={3}
        stepped
        style={typeStyle('idiomExpression', coreTokens)}
      />,
    );
    const start = typeRoles.idiomExpression.size;
    // The title scale runs from the largest down, so the next lower step is the first below.
    const lower = titleScale.find((step) => step < start);
    if (lower === undefined) throw new Error('No lower step on the title scale');
    await layOut('phrase', 300);
    await measureWords('phrase', 200);
    // At its start the phrase takes four lines, a step lower three.
    await countLines('phrase', 4);
    expect(screen.getByTestId('phrase')).toHaveStyle({ opacity: 0 });
    await measureWords('phrase', 180);
    await countLines('phrase', 3);

    const phrase = screen.getByTestId('phrase');
    expect(phrase).toHaveStyle({ fontSize: lower });
    expect(phrase).not.toHaveStyle({ opacity: 0 });
    expect(phrase.props).toMatchObject({ numberOfLines: 3 });
  });

  it('gives a phrase too long at the smallest step the lines it takes, never a native shrink (26.12)', async () => {
    await render(
      <WholeWordsText
        testID="phrase"
        text="Beat the bushes all day"
        typeRole="heroWord"
        size={{ fontSize: 20, lineHeight: 26 }}
        lines={2}
        stepped
        style={typeStyle('heroWord', coreTokens)}
      />,
    );
    await layOut('phrase', 300);
    await measureWords('phrase', 200);
    await countLines('phrase', 3);

    const phrase = screen.getByTestId('phrase');
    expect(phrase).toHaveStyle({ fontSize: 20 });
    expect(phrase).not.toHaveStyle({ opacity: 0 });
    // iOS ignores `minimumFontScale` and would shrink it to a few points.
    expect(phrase).not.toHaveProp('adjustsFontSizeToFit', true);
    expect(phrase.props['numberOfLines']).toBeUndefined();
  });

  it('draws a phrase at the smallest step just small enough for its widest word', async () => {
    await render(
      <WholeWordsText
        testID="phrase"
        text="Beat thelongestwordintheworld"
        typeRole="heroWord"
        size={{ fontSize: 20, lineHeight: 26 }}
        lines={2}
        stepped
        style={typeStyle('heroWord', coreTokens)}
      />,
    );
    await layOut('phrase', 300);
    await measureWords('phrase', 320);

    const phrase = screen.getByTestId('phrase');
    expect(phrase).toHaveStyle({ fontSize: 20 * widthScale(300, 320) });
    expect(phrase).not.toHaveStyle({ opacity: 0 });
    expect(phrase).not.toHaveProp('adjustsFontSizeToFit', true);
    // The words are still measured at the step itself, so the measure settles.
    expect(screen.getByTestId('phrase-words', { includeHiddenElements: true })).toHaveStyle({
      fontSize: 20,
    });
  });

  it('shrinks a single word to 0.7 of the smallest step when even that is too wide', async () => {
    await render(
      <WholeWordsText
        testID="word"
        text="Thelongestwordintheworld"
        typeRole="heroWord"
        lines={2}
        stepped
        style={typeStyle('heroWord', coreTokens)}
      />,
    );
    await layOut('word', 100);
    for (let step = 0; step < 10; step += 1) await measureWords('word', 400);

    const word = screen.getByTestId('word');
    expect(word).toHaveStyle({ fontSize: 20 });
    expect(word).not.toHaveStyle({ opacity: 0 });
    expect(word.props).toMatchObject({
      numberOfLines: 1,
      adjustsFontSizeToFit: true,
      minimumFontScale: 0.7,
    });
  });

  it('ends a text cut at its lines with an ellipsis only when asked', async () => {
    await render(
      <>
        <WholeWordsText
          testID="asked"
          text="Take part"
          typeRole="heroWord"
          lines={2}
          stepped
          ellipsis
          style={typeStyle('heroWord', coreTokens)}
        />
        <WholeWordsText
          testID="plain"
          text="Take part"
          typeRole="heroWord"
          lines={2}
          stepped
          style={typeStyle('heroWord', coreTokens)}
        />
      </>,
    );

    expect(screen.getByTestId('asked')).toHaveProp('ellipsizeMode', 'tail');
    expect(screen.getByTestId('plain')).not.toHaveProp('ellipsizeMode');
  });

  describe('with a least scale (07.12 pass: iOS ignores minimumFontScale and shrank a name to 4 pt)', () => {
    const role = typeRoles.collectionCardName;

    async function renderName(text: string) {
      await render(
        <WholeWordsText
          testID="name"
          text={text}
          typeRole="collectionCardName"
          lines={3}
          leastScale={0.8}
          style={typeStyle('collectionCardName', coreTokens)}
        />,
      );
    }

    it('keeps a phrase that fits its lines at its size, never shrinking it natively', async () => {
      await renderName('Rarest words for letters');
      await layOut('name', 150);
      await measureWords('name', 120);
      await countLines('name', 3);

      const name = screen.getByTestId('name');
      expect(name).not.toHaveStyle({ opacity: 0 });
      expect(name).toHaveStyle({ fontSize: role.size });
      expect(name.props['adjustsFontSizeToFit']).toBeFalsy();
      expect(name.props['numberOfLines']).toBe(3);
    });

    it('keeps a word wider than the least scale whole, and shows the phrase at its size', async () => {
      await renderName('Rarest words for letters to grandma');
      await layOut('name', 150);
      await measureWords('name', 300);
      await countLines('name', 4);

      const name = screen.getByTestId('name');
      expect(name).not.toHaveStyle({ opacity: 0 });
      expect(name).toHaveStyle({ fontSize: role.size * widthScale(150, 300) });
    });

    it('draws a phrase too long for its lines at the least scale, ending in «…» past it', async () => {
      await renderName('Rarest words for letters to grandma');
      await layOut('name', 150);
      await measureWords('name', 120);
      await countLines('name', 4);
      // Still four lines at the least scale: drawn there, shown, with «…».
      await countLines('name', 4);

      const name = screen.getByTestId('name');
      expect(name).not.toHaveStyle({ opacity: 0 });
      expect(name).toHaveStyle({ fontSize: role.size * 0.8 });
      expect(name.props['adjustsFontSizeToFit']).toBeFalsy();
      expect(name.props['ellipsizeMode']).toBe('tail');
    });
  });

  it('sizes a short label by the widest word of the labels sharing its size', async () => {
    const role = typeRoles.recapLabelMarked;
    await render(
      <WholeWordsText
        testID="label"
        text="Known"
        sharedWords={['seen', 'Known', 'reviewed']}
        typeRole="recapLabelMarked"
        style={typeStyle('recapLabelMarked', coreTokens)}
      />,
    );
    const words = screen.getByTestId('label-words', { includeHiddenElements: true });
    expect(words).toHaveTextContent('seen\nKnown\nreviewed');

    await layOut('label', 100);
    // «reviewed», the widest of them, is 160 wide: «Known» is drawn at its size too.
    await measureWords('label', 160);

    const label = screen.getByTestId('label');
    expect(label).toHaveTextContent('Known');
    expect(label).toHaveStyle({ fontSize: role.size * widthScale(100, 160) });
  });

  // iOS reports the measure again only when what it measures changes, and the shared words do not:
  // «ДОДАТИ» stayed unseen on a Card back once a tap changed its button (release look 29.12).
  it('shows a label that changes among the same shared words without a new measure', async () => {
    const label = (text: string) => (
      <WholeWordsText
        testID="label"
        text={text}
        sharedWords={['In', 'Add', 'Partly']}
        typeRole="buttonLabel"
        lines={1}
        style={typeStyle('buttonLabel', coreTokens)}
      />
    );
    await render(label('In'));
    await layOut('label', 100);
    await measureWords('label', 125);
    await screen.rerender(label('Add'));

    const shown = screen.getByTestId('label');
    expect(shown).toHaveTextContent('Add');
    expect(shown).not.toHaveStyle({ opacity: 0 });
    expect(shown).toHaveStyle({ fontSize: typeRoles.buttonLabel.size * widthScale(100, 125) });
  });

  // Owner's video, 26.12: on the onboarding's first Word the red stressed letter stood in place
  // while the Lemma flew in with a second one, as the clear text under it kept its letter red.
  it.each([
    ['still', undefined],
    ['falling', { mark: '\u0301', playing: false }],
  ])(
    'draws the text under a flying one clear, its stressed letter too, with a %s mark',
    async (_, falling) => {
      await render(
        <WholeWordsText
          testID="word"
          text={'La\u0301va'}
          typeRole="heroWord"
          flying={{ landed: makeMutable(0.5) }}
          falling={falling}
          stressed={{ mark: '\u0301', style: { color: 'red' } }}
          style={{ color: 'black' }}
        />,
      );
      const under = screen.getByTestId('word');
      const flying = screen.getByTestId('word-flying', { includeHiddenElements: true });
      // The colours of the text's parts that draw letters: the text and every part inside it.
      const colours = (text: Drawn): unknown[] => [
        (StyleSheet.flatten(text.props['style'] as StyleProp<TextStyle>) as TextStyle | undefined)
          ?.color,
        ...text.children.flatMap((part) => (typeof part === 'string' ? [] : colours(part))),
      ];
      expect(colours(under).length).toBeGreaterThan(1);
      expect(new Set(colours(under))).toEqual(new Set(['transparent']));
      // The flying Lemma carries the red stressed letter with it.
      const flown = flying.children.flatMap((part) =>
        typeof part === 'string' ? [] : colours(part),
      );
      expect(flown).toContain('red');
    },
  );
});

/** A drawn text: its style and its parts. */
interface Drawn {
  props: Record<string, unknown>;
  children: (string | Drawn)[];
}
