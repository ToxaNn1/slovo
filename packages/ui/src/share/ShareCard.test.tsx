import type { ShareCardContent } from '@slovo/core';
import {
  coreTokens,
  EditionProvider,
  FeedGround,
  TokensProvider,
  type ColorScheme,
} from '@slovo/ui';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';

import { poster } from '../tokens';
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
  it("keeps the Edition's own families in the reader's Word Font", async () => {
    const file = (family: string) => ({
      files: [{ weight: '800' as const, family }],
      trackingScale: 0.5,
    });
    const tokens = {
      ...coreTokens,
      fontFamilies: { word: file('Book'), ui: file('BookText') },
      brandFontFamilies: { word: 'Brand', ui: 'BrandText' },
    };
    await render(
      <TokensProvider tokens={tokens} colorScheme="light">
        <EditionProvider edition={{ locale: 'en' }} strings={strings}>
          <ShareCard content={word} watermark="SLOVO" format="square" width={300} />
        </EditionProvider>
      </TokensProvider>,
    );
    expect(screen.getByText(/stle$/)).toHaveStyle({ fontFamily: 'Brand', fontWeight: '900' });
    expect(screen.getByText('A fuss.')).toHaveStyle({ fontFamily: 'BrandText' });
  });

  it("draws a Word's overline, Lemma, grammar line, Definition and watermark as given, and reads its label", async () => {
    const card = await renderCard(word, 'story');

    for (const text of ['Word of the Day', 'Bústle', 'n. · coll.', 'A fuss.', 'SLOVO']) {
      expect(within(card).getByText(text)).toBeOnTheScreen();
    }
    expect(card).toHaveAccessibleName('Word of the Day. bustle, stress on u. noun. A fuss.');
  });

  it("draws a Correction's forms under the Edition's labels: the standard one on the band, the other struck through", async () => {
    const card = await renderCard(correction, 'square');

    for (const text of ['Often said', 'Better', 'calque', 'SLOVO']) {
      expect(within(card).getByText(text)).toBeOnTheScreen();
    }
    expect(within(card).getByTestId('share-card-headline')).toHaveTextContent('Join in');
    expect(within(card).getByText('take part')).toHaveStyle({
      textDecorationLine: 'line-through',
    });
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

  it.each(['light', 'dark'] as const)(
    'stands on the ground of the %s Theme, with neither the Mascot nor a letter behind it',
    async (colorScheme) => {
      const card = await renderCard(word, 'story', colorScheme);

      expect(card).toHaveStyle({ backgroundColor: coreTokens.colors[colorScheme].background });
      expect(within(card).queryByTestId(/mascot|giant/)).toBeNull();
    },
  );

  it.each(['light', 'dark'] as const)(
    'keeps the %s Theme when shared from a Feed over a photo',
    async (colorScheme) => {
      await render(
        <TokensProvider tokens={coreTokens} colorScheme={colorScheme}>
          <EditionProvider edition={{ locale: 'en' }} strings={strings}>
            <FeedGround photo={{ source: 7, brightest: 0.85 }}>
              <ShareCard content={word} watermark="SLOVO" format="story" width={300} />
            </FeedGround>
          </EditionProvider>
        </TokensProvider>,
      );
      const { background, ink } = coreTokens.colors[colorScheme];
      expect(screen.getByTestId('share-card')).toHaveStyle({ backgroundColor: background });
      expect(screen.getByText('A fuss.')).toHaveStyle({ color: ink });
    },
  );

  it('starts a Definition with a capital, whatever the content holds', async () => {
    const card = await renderCard(
      {
        ...word,
        body: { kind: 'word', lemma: 'bústle', grammar: 'n.', definition: 'a fuss.' },
      },
      'story',
    );

    expect(within(card).getByText('A fuss.')).toBeOnTheScreen();
  });

  it("draws a Streak's headline with nothing under the band", async () => {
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

    expect(within(card).getByText('My streak')).toBeOnTheScreen();
    expect(within(card).getByTestId('share-card-headline')).toHaveTextContent('23 days in a row');
    expect(within(card).queryByTestId('share-card-text')).toBeNull();
  });

  const badgeCard: ShareCardContent = {
    shows: 'badge:week',
    overline: '2 November',
    label: 'Badge earned. A week',
    body: { kind: 'milestone', title: 'Badge earned', headline: 'A week', detail: undefined },
  };

  it("carries a Badge's poster mark", async () => {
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

  it("draws a Weekly Recap's numbers", async () => {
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
  });
});

/** Fires what the native side measures: the head's and the text's heights, the headline's line and words. */
async function measureCard({
  head = 28,
  text = 100,
  line,
  words,
}: {
  head?: number;
  text?: number;
  line: number;
  words: readonly number[];
}) {
  await layOut('share-card-head', head);
  await layOut('share-card-text', text);
  await measureHeadline(line, words);
}

const layOut = (testID: string, height: number) =>
  fireEvent(screen.getByTestId(testID), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 260, height } },
  });

async function measureHeadline(line: number, words: readonly number[]) {
  const hidden = { includeHiddenElements: true };
  await fireEvent(screen.getByTestId('share-card-headline-line', hidden), 'textLayout', {
    nativeEvent: { lines: [{ width: line }] },
  });
  await fireEvent(screen.getByTestId('share-card-headline-words', hidden), 'textLayout', {
    nativeEvent: { lines: words.map((width) => ({ width })) },
  });
}

describe("a Share Card's headline", () => {
  const drawn = () =>
    StyleSheet.flatten(
      screen.getByTestId('share-card-headline').props['style'] as StyleProp<TextStyle>,
    );

  it('stays unseen until it has its size', async () => {
    await renderCard(word, 'story');
    expect(screen.getByTestId('share-card-content')).toHaveStyle({ opacity: 0 });

    await measureCard({ line: 100, words: [100] });

    expect(screen.getByTestId('share-card-content')).not.toHaveStyle({ opacity: 0 });
  });

  it("grows one short word to the board's largest size", async () => {
    await renderCard(word, 'story');
    await measureCard({ line: 60, words: [60] });

    // 87 on the board's 360 points, on a card 300 wide.
    expect(drawn()?.fontSize).toBeCloseTo((87 * 300) / 360);
  });

  it("leaves a word that fills its line the card's side to spare, so rounded letters never break it", async () => {
    await renderCard(word, 'story');
    await measureCard({ line: 400, words: [400] });

    // The board's side on its 360 points, on a card 300 wide.
    expect(drawn()?.marginRight).toBeCloseTo((-poster.side * 300) / 360);
  });

  it('breaks a phrase between its words at the size that fits', async () => {
    await renderCard(
      {
        shows: 'i1',
        overline: 'proverb',
        label: 'proverb. sit by the door',
        body: {
          kind: 'idiom',
          expression: 'sit by the door',
          definition: 'Be modest.',
          etymology: undefined,
        },
      },
      'story',
    );
    await measureCard({ line: 370, words: [90, 80, 80, 90] });

    expect(screen.getByTestId('share-card-headline').props['children']).toBe('Sit by\nthe door');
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

  it('says it has settled only once its headline is measured and its text fits the card', async () => {
    const { onSettled } = await renderSettling();

    await layOut('share-card-head', 28);
    await layOut('share-card-text', 100);
    await pass(50);
    expect(onSettled).not.toHaveBeenCalled();

    await layOut('share-card-text', 460);
    await measureHeadline(100, [100]);
    await pass(50);
    expect(onSettled).not.toHaveBeenCalled();

    await layOut('share-card-text', 100);
    await pass(50);
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it('says it has settled after a while when nothing measures it, its text drawn by then', async () => {
    const { onSettled } = await renderSettling();

    await pass(200);
    expect(onSettled).not.toHaveBeenCalled();

    await pass(2000);
    // The frame after the one its text is drawn in.
    await pass(50);
    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('share-card-content')).not.toHaveStyle({ opacity: 0 });
  });
});
