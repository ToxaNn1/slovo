import { loadDecor, type ShareCardContent } from '@slovo/core';
import {
  coreTokens,
  DecorProvider,
  EditionProvider,
  TokensProvider,
  type ColorScheme,
} from '@slovo/ui';
import { shareCardDrawing, withAlpha } from '../tokens';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { processColor, StyleSheet, type StyleProp, type TextStyle } from 'react-native';

import { ShareCard, type ShareCardProps } from './ShareCard';
import { testStrings } from '../test-strings';

const strings = testStrings({
  share: { nonStandard: 'Often said', standard: 'Better' },
  idiomCard: { etymology: 'Origin' },
});

async function renderCard(
  content: ShareCardContent,
  format: 'story' | 'square',
  colorScheme: ColorScheme = 'light',
  badge?: ShareCardProps['badge'],
) {
  await render(
    <TokensProvider tokens={coreTokens} colorScheme={colorScheme}>
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <ShareCard content={content} watermark="SLOVO" badge={badge} format={format} width={300} />
      </EditionProvider>
    </TokensProvider>,
  );
  return screen.getByTestId('share-card');
}

const word: ShareCardContent = {
  shows: 'w1',
  overline: 'Word of the Day',
  label: 'Word of the Day. bustle, stress on u. noun. A fuss.',
  body: { kind: 'word', lemma: 'bústle', grammar: 'n. · coll.', definition: 'A fuss.' },
};

const correction: ShareCardContent = {
  shows: 'c1',
  overline: 'calque',
  label: 'calque. Often said: take part. Better: join in',
  body: { kind: 'correction', nonStandardForm: 'take part', standardForm: 'join in' },
};

describe('ShareCard', () => {
  it("sets a Word's headline in the reader's Word Font, and a Correction's in the word family", async () => {
    const book = { family: 'Book', weight: '800', sizeScale: 1.5, trackingScale: 0.5 } as const;
    const tokens = { ...coreTokens, headword: book };
    const drawn = (content: ShareCardContent) => (
      <TokensProvider tokens={tokens} colorScheme="light">
        <EditionProvider edition={{ locale: 'en' }} strings={strings}>
          <ShareCard content={content} watermark="SLOVO" format="square" width={300} />
        </EditionProvider>
      </TokensProvider>
    );
    const card = await render(drawn(word));
    expect(screen.getByText(/stle$/)).toHaveStyle({ fontFamily: 'Book', fontWeight: '800' });

    await card.rerender(drawn(correction));
    expect(screen.getByText('join in')).not.toHaveStyle({ fontFamily: 'Book' });
  });

  it("draws a Word's overline, Lemma, grammar line, Definition and watermark as given, and reads its label", async () => {
    const card = await renderCard(word, 'story');

    for (const text of ['Word of the Day', 'bústle', 'n. · coll.', 'A fuss.', 'SLOVO']) {
      expect(within(card).getByText(text)).toBeOnTheScreen();
    }
    expect(card).toHaveAccessibleName('Word of the Day. bustle, stress on u. noun. A fuss.');
  });

  it("draws a Correction's forms under the Edition's labels, with the overline in the Square's footer", async () => {
    const card = await renderCard(correction, 'square');

    for (const text of ['Often said', 'take part', 'Better', 'join in', 'calque', 'SLOVO']) {
      expect(within(card).getByText(text)).toBeOnTheScreen();
    }
    expect(card).toHaveAccessibleName('calque. Often said: take part. Better: join in');
  });

  it("draws a Level's title, number and name", async () => {
    const card = await renderCard(
      {
        shows: 'level:5',
        overline: '1 November',
        label: '1 November. New level. Level 5. Expert',
        body: { kind: 'milestone', title: 'New level', headline: 'Level 5', detail: 'Expert' },
      },
      'story',
    );

    for (const text of ['1 November', 'New level', 'Level 5', 'Expert']) {
      expect(within(card).getByText(text)).toBeOnTheScreen();
    }
  });

  it('is red in the light Theme and the dark ground in the dark one, the giant glyph a faint cream or red', async () => {
    const { light, dark } = coreTokens.colors;

    const lightCard = await renderCard(word, 'story', 'light');
    expect(lightCard).toHaveStyle({ backgroundColor: light.accent });
    expect(within(lightCard).getByTestId('share-card-giant')).toHaveStyle({
      color: withAlpha(light.background, shareCardDrawing.giantAlpha),
    });

    const darkCard = await renderCard(word, 'square', 'dark');
    expect(darkCard).toHaveStyle({ backgroundColor: dark.background });
    expect(within(darkCard).getByTestId('share-card-giant')).toHaveStyle({
      color: withAlpha(dark.accent, shareCardDrawing.giantAlpha),
    });
  });

  it.each(['light', 'dark'] as const)(
    'draws the Mascot for its dark foot in the %s Theme: red, with cream parts (26.12)',
    async (colorScheme) => {
      const part = (fill: string) => [{ path: 'M0 0h1v1H0z', fill }];
      const states = ['sleeps', 'waits', 'shouts', 'happy', 'surprised', 'cringes', 'sad'];
      const decor = loadDecor({
        mascot: {
          width: 150,
          height: 112,
          pivot: [30, 56],
          figure: [...part('body'), ...part('ink')],
          shine: part('#FFFFFF'),
          eyes: Object.fromEntries(
            [...states, 'celebrates', 'hatOff'].map((state) => [state, part('ink')]),
          ),
          hat: part('accent'),
          hatOnGround: part('body'),
          rays: part('ink'),
          confetti: part('body'),
          sleepMarks: [...part('ink'), ...part('ink')],
        },
      });
      await render(
        <TokensProvider tokens={coreTokens} colorScheme={colorScheme}>
          <DecorProvider decor={decor}>
            <EditionProvider edition={{ locale: 'en' }} strings={strings}>
              <ShareCard content={word} watermark="SLOVO" format="story" width={300} />
            </EditionProvider>
          </DecorProvider>
        </TokensProvider>,
      );

      const { dark } = coreTokens.colors;
      const fills = screen
        .getAllByTestId(/^mascot-body-\d+$/, { includeHiddenElements: true })
        .map((path) => (path.props['fill'] as { payload: number }).payload);
      expect(fills).toEqual([processColor(dark.accent), processColor(dark.ink)]);
    },
  );

  it("puts an Entry's first letter, without its Stress, behind it, and the Mascot shouting", async () => {
    const card = await renderCard(
      {
        shows: 'w2',
        overline: 'Word of the Day',
        label: 'Word of the Day. echo',
        body: { kind: 'word', lemma: 'écho', grammar: 'n.', definition: 'A sound.' },
      },
      'story',
    );

    expect(within(card).getByTestId('share-card-giant')).toHaveTextContent('E');
    expect(within(card).getByTestId('mascot-shouts')).toBeOnTheScreen();
  });

  it("puts a milestone's number behind it, and the Mascot celebrating", async () => {
    const card = await renderCard(
      {
        shows: 'streak:23',
        overline: '2 November',
        label: '23 days in a row',
        body: {
          kind: 'milestone',
          title: 'My streak',
          headline: '23 days in a row',
          detail: undefined,
        },
      },
      'square',
    );

    expect(within(card).getByTestId('share-card-giant')).toHaveTextContent('23');
    expect(within(card).getByTestId('mascot-celebrates')).toBeOnTheScreen();
  });

  const badgeCard: ShareCardContent = {
    shows: 'badge:week',
    overline: '2 November',
    label: 'Badge earned. A week',
    body: { kind: 'milestone', title: 'Badge earned', headline: 'A week', detail: undefined },
  };

  it("carries a Badge's poster mark over its title", async () => {
    const card = await renderCard(badgeCard, 'square', 'light', {
      shape: 'hexagon',
      tone: 'ink',
      symbol: '7',
    });

    expect(within(card).getByTestId('share-card-badge-symbol')).toHaveTextContent('7');
  });

  it('carries no mark on a milestone that is not a Badge', async () => {
    const card = await renderCard(badgeCard, 'square');

    expect(within(card).queryByTestId('share-card-badge')).toBeNull();
  });

  it("draws a Weekly Recap's numbers with no giant glyph, and the Mascot happy", async () => {
    const card = await renderCard(
      {
        shows: 'week:2026-10-26',
        overline: '26.10–1.11',
        label: 'My week. 48 seen',
        body: { kind: 'weeklyRecap', title: 'My week', numbers: [{ label: 'seen', count: 48 }] },
      },
      'story',
    );

    for (const text of ['26.10–1.11', 'My week', '48', 'seen']) {
      expect(within(card).getByText(text)).toBeOnTheScreen();
    }
    expect(within(card).queryByTestId('share-card-giant')).toBeNull();
    expect(within(card).getByTestId('mascot-happy')).toBeOnTheScreen();
  });

  describe('the headline', () => {
    /** The Story 300 wide at the design's 270: its text line and the Entry headline's full size. */
    const line = 300 - (2 * 20 * 300) / 270;
    const full = (40 * 300) / 270;

    /** The size it is drawn at, measured this wide on one line, its widest word this wide. */
    async function sizeOf(lineWidth: number, widestWord: number) {
      await renderCard(word, 'story');
      const hidden = { includeHiddenElements: true };
      expect(screen.getByTestId('share-card-headline', hidden)).toHaveStyle({ opacity: 0 });
      await fireEvent(screen.getByTestId('share-card-headline-line', hidden), 'textLayout', {
        nativeEvent: { lines: [{ width: lineWidth }] },
      });
      await fireEvent(screen.getByTestId('share-card-headline-words', hidden), 'textLayout', {
        nativeEvent: { lines: [{ width: widestWord }, { width: 20 }] },
      });
      const drawn = StyleSheet.flatten(
        screen.getByTestId('share-card-headline').props['style'] as StyleProp<TextStyle>,
      );
      expect(drawn?.opacity).toBeUndefined();
      return Number(drawn?.fontSize);
    }

    it('keeps its size on a line it fits', async () => {
      expect(await sizeOf(line, line)).toBeCloseTo(full);
    });

    it('shrinks to just under its line, so rounding never breaks its word', async () => {
      const size = await sizeOf(line * 1.25, line * 1.25);

      expect(size).toBeCloseTo((full * (line - 1)) / (line * 1.25));
    });

    it('too long for its line at half its size, wraps at that size', async () => {
      expect(await sizeOf(line * 3, line)).toBeCloseTo(full / 2);
    });

    it('with a word too long for the line at half its size, shrinks until the word is whole', async () => {
      expect(await sizeOf(line * 4, line * 2.5)).toBeCloseTo((full * (line - 1)) / (line * 2.5));
    });
  });
});

describe('a Share Card settling at its size', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  async function renderSettling() {
    const onSettled = jest.fn();
    await render(
      <TokensProvider tokens={coreTokens} colorScheme="light">
        <EditionProvider edition={{ locale: 'en' }} strings={strings}>
          <ShareCard
            content={word}
            watermark="SLOVO"
            format="story"
            width={300}
            onSettled={onSettled}
          />
        </EditionProvider>
      </TokensProvider>,
    );
    return { onSettled };
  }

  async function pass(ms: number) {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });
  }

  /** Measures the headline: on one line, then by its widest word. */
  async function measureHeadline() {
    for (const testID of ['share-card-headline-line', 'share-card-headline-words']) {
      await fireEvent(screen.getByTestId(testID, { includeHiddenElements: true }), 'textLayout', {
        nativeEvent: { lines: [{ width: 100 }] },
      });
    }
  }
  const layOut = (testID: string, height: number) =>
    fireEvent(screen.getByTestId(testID), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 260, height } },
    });

  it('says it has settled only once its headline is measured and its text fits the card', async () => {
    const { onSettled } = await renderSettling();

    await layOut('share-card-room', 300);
    await layOut('share-card-text', 280);
    await pass(50);
    expect(onSettled).not.toHaveBeenCalled();

    await layOut('share-card-text', 400);
    await measureHeadline();
    await pass(50);
    expect(onSettled).not.toHaveBeenCalled();

    await layOut('share-card-text', 280);
    await pass(50);
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it('says it has settled after a while when nothing measures it', async () => {
    const { onSettled } = await renderSettling();

    await pass(200);
    expect(onSettled).not.toHaveBeenCalled();

    await pass(2000);
    expect(onSettled).toHaveBeenCalledTimes(1);
  });
});
