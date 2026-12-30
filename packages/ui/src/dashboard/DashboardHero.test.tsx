import { coreDecor, loadDecor, type Decor, type WordOfTheDayHero } from '@slovo/core';
import {
  DashboardHero,
  DecorProvider,
  EditionProvider,
  InterfaceSoundsProvider,
  MascotShownProvider,
  ReduceMotionProvider,
} from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { testStrings } from '../test-strings';
import { coreTokens, dashboard, fontScaleCap, typeRoles } from '../tokens';
import { layOutRoom, measureLines } from '../primitives/text-fit.testing';

const strings = testStrings({
  wordOfTheDay: { shout: 'Catch the word!', reveal: 'Reveal' },
  dashboard: {
    reveal: 'Reveal the word',
    toCard: 'To the card →',
    kicker: 'Word of the day · {day}.{month}',
    kickerNumber: 'Word of the day · №{number}',
    subtitle: 'Rare. Fresh. Yours for a day.',
    wordLine: '{stress} · {partOfSpeech}',
    rarity: 'Rarity {rarity}/5',
    rarityLabel: 'Rarity {rarity} of 5',
  },
  wordCard: {
    stress: 'stress on {vowels}',
    stressOr: '{vowels} or',
    partsOfSpeech: { noun: { short: 'n.', full: 'noun' } },
    genders: { feminine: { short: 'f.', full: 'feminine' } },
    partOfSpeechWithGender: '{partOfSpeech}, {gender}',
  },
});

const date = { year: 2026, month: 11, day: 2 };

const unrevealed: WordOfTheDayHero = {
  state: 'unrevealed',
  wordId: 'w_harbour',
  date,
  number: 312,
};

const revealed: WordOfTheDayHero = {
  state: 'revealed',
  wordId: 'w_harbour',
  date,
  number: 312,
  lemmaWithStress: 'ha\u0301rbour',
  stressedVowels: ['a'],
  definition: 'A safe place for ships.',
  partOfSpeech: 'noun',
  gender: 'feminine',
  rarity: 4,
};

/** A Decor whose Mascot has a figure, every part one small rectangle, as an Edition's has. */
const shape = [{ path: 'M0 0h1v1H0z', fill: 'body' }];
const withMascot: Decor = loadDecor({
  mascot: {
    width: 150,
    height: 112,
    pivot: [30, 56],
    figure: shape,
    shine: shape,
    eyes: Object.fromEntries(
      [
        'sleeps',
        'waits',
        'shouts',
        'happy',
        'surprised',
        'cringes',
        'sad',
        'celebrates',
        'hatOff',
      ].map((state) => [state, shape]),
    ),
    hat: shape,
    hatOnGround: shape,
    rays: shape,
    confetti: shape,
    sleepMarks: shape,
  },
});

async function renderHero(
  hero: WordOfTheDayHero,
  {
    sparks = false,
    reduceMotion = false,
    decor = withMascot,
    shown = true,
  }: { sparks?: boolean; reduceMotion?: boolean; decor?: Decor; shown?: boolean } = {},
) {
  const handlers = { onReveal: jest.fn(), onToCard: jest.fn() };
  const play = jest.fn();
  const view = (hero: WordOfTheDayHero) => (
    <ReduceMotionProvider reduceMotion={reduceMotion}>
      <InterfaceSoundsProvider sounds={{ play }}>
        <EditionProvider edition={{ locale: 'uk' }} strings={strings}>
          <DecorProvider decor={decor}>
            <MascotShownProvider shown={shown}>
              <DashboardHero hero={hero} sparks={sparks} {...handlers} />
            </MascotShownProvider>
          </DecorProvider>
        </EditionProvider>
      </InterfaceSoundsProvider>
    </ReduceMotionProvider>
  );
  const { rerender } = await render(view(hero));
  return { ...handlers, play, show: (shown: WordOfTheDayHero) => rerender(view(shown)) };
}

describe('DashboardHero', () => {
  it("unrevealed, shouts under the day's number with «Reveal the word» and no way to the card", async () => {
    const { onReveal, onToCard } = await renderHero(unrevealed);

    expect(screen.getByText('Word of the day · №312')).toBeTruthy();
    expect(screen.queryByText('Word of the day · 02.11')).toBeNull();
    expect(screen.getByText('Catch the word!')).toBeTruthy();
    expect(screen.getByText('Rare. Fresh. Yours for a day.')).toBeTruthy();
    expect(screen.queryByText('To the card →')).toBeNull();
    expect(screen.queryByText('A safe place for ships.')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Reveal the word' }));

    expect(onReveal).toHaveBeenCalledTimes(1);
    expect(onToCard).not.toHaveBeenCalled();
  });

  it('revealed, shows the Lemma, its Stress and part of speech, its rarity and Definition', async () => {
    const { onToCard } = await renderHero(revealed);

    expect(screen.getByText('Word of the day · 02.11')).toBeTruthy();
    expect(screen.queryByText('Word of the day · №312')).toBeNull();
    expect(screen.getByTestId('dashboard-hero-lemma')).toHaveTextContent('harbour');
    expect(screen.getByText('ha\u0301rbour · n., f.')).toBeTruthy();
    expect(screen.getByLabelText('Rarity 4 of 5')).toBeTruthy();
    expect(screen.getByText('Rarity 4/5', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getAllByTestId('dashboard-hero-rarity-full')).toHaveLength(4);
    expect(screen.getAllByTestId('dashboard-hero-rarity-empty')).toHaveLength(1);
    expect(screen.getByText('A safe place for ships.')).toBeTruthy();
    expect(screen.queryByText('Reveal the word')).toBeNull();
    expect(screen.queryByText('Catch the word!')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'To the card →' }));

    expect(onToCard).toHaveBeenCalledTimes(1);
  });

  it('writes the Definition in the ink of the word line, not in the cream of its card', async () => {
    await renderHero(revealed);
    const { ink } = coreTokens.colors.light;
    expect(screen.getByText('ha\u0301rbour \u00b7 n., f.')).toHaveStyle({ color: ink });
    expect(screen.getByText('A safe place for ships.')).toHaveStyle({ color: ink });
  });

  it('shouts on two lines however narrow the font is, and VoiceOver reads them as one', async () => {
    await renderHero(unrevealed);

    expect(screen.getByLabelText('Catch the word!').props['children']).toBe('Catch the\nword!');
  });

  it('shouts as it reveals, and the Lemma flies in letter by letter', async () => {
    const { play, show } = await renderHero(unrevealed);

    await fireEvent.press(screen.getByRole('button', { name: 'Reveal the word' }));
    expect(play).toHaveBeenCalledWith('shout');
    expect(play).not.toHaveBeenCalledWith('tap');

    await show(revealed);
    const letters = screen.getAllByTestId('dashboard-hero-flying-letter', {
      includeHiddenElements: true,
    });
    expect(letters.map((letter) => String(letter.props['children']))).toEqual(
      Array.from('HARBOUR'),
    );
  });

  // App pass 06.12: after «Розкрий слово» VoiceOver found the Lemma's line with no Lemma in it.
  it('hands the Lemma back to VoiceOver once its letters have landed', async () => {
    jest.useFakeTimers();
    try {
      const { show } = await renderHero(unrevealed);
      await show(revealed);
      const lemma = screen.getByTestId('dashboard-hero-lemma', { includeHiddenElements: true });
      const line = lemma.parent;
      if (line === null) throw new Error('The Lemma has no line around it');
      await layOutRoom(line, 300);
      const measured = screen
        .getAllByText('harbour', { includeHiddenElements: true })
        .find((text) => text !== lemma);
      if (measured === undefined) throw new Error('The Lemma is not measured');
      await measureLines(measured, [100]);
      expect(screen.getByTestId('dashboard-hero-lemma')).not.toBeVisible();

      await act(() => {
        jest.advanceTimersByTime(dashboard.hero.reveal.shouts * 2);
      });

      expect(screen.getByTestId('dashboard-hero-lemma')).toBeVisible();
      expect(
        screen.queryAllByTestId('dashboard-hero-flying-letter', { includeHiddenElements: true }),
      ).toHaveLength(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('on a new day, revealed again, flies the new Lemma in though it opened revealed', async () => {
    const { show } = await renderHero(revealed);
    const tomorrow: WordOfTheDayHero = { ...unrevealed, date: { ...date, day: date.day + 1 } };

    await show(tomorrow);
    await show({ ...revealed, date: tomorrow.date });

    expect(
      screen.getAllByTestId('dashboard-hero-flying-letter', { includeHiddenElements: true }),
    ).not.toHaveLength(0);
  });

  it('opened already revealed, shows the Lemma still, with no letters flying', async () => {
    await renderHero(revealed);

    expect(screen.getByTestId('dashboard-hero-lemma')).toHaveTextContent('harbour');
    expect(
      screen.queryAllByTestId('dashboard-hero-flying-letter', { includeHiddenElements: true }),
    ).toHaveLength(0);
  });

  // Owner recording 12.11: the board's Рупор throws sparks from its megaphone.
  it("throws the board's five sparks from the Mascot's megaphone, closed and open", async () => {
    const { show } = await renderHero(unrevealed, { sparks: true });

    expect(
      await screen.findAllByTestId('dashboard-hero-spark', { includeHiddenElements: true }),
    ).toHaveLength(5);
    await show(revealed);
    expect(
      screen.getAllByTestId('dashboard-hero-spark', { includeHiddenElements: true }),
    ).toHaveLength(5);
  });

  it('throws no sparks while the sparks are off', async () => {
    await renderHero(unrevealed);

    expect(screen.getByText('Catch the word!')).toBeTruthy();
    expect(
      screen.queryAllByTestId('dashboard-hero-spark', { includeHiddenElements: true }),
    ).toHaveLength(0);
  });

  it("throws no sparks without the Decor's Mascot figure, which has the megaphone", async () => {
    await renderHero(unrevealed, { sparks: true, decor: coreDecor });

    expect(screen.getByText('Catch the word!')).toBeTruthy();
    expect(
      screen.queryAllByTestId('dashboard-hero-spark', { includeHiddenElements: true }),
    ).toHaveLength(0);
  });

  it('draws no Mascot and throws no sparks while the Mascot is off, its text whole', async () => {
    await renderHero(unrevealed, { sparks: true, shown: false });

    expect(screen.getByText('Catch the word!')).toBeTruthy();
    expect(screen.queryByTestId('mascot-waits', { includeHiddenElements: true })).toBeNull();
    expect(
      screen.queryAllByTestId('dashboard-hero-spark', { includeHiddenElements: true }),
    ).toHaveLength(0);
  });

  it('throws no sparks under Reduce Motion', async () => {
    await renderHero(unrevealed, { sparks: true, reduceMotion: true });

    expect(screen.getByText('Catch the word!')).toBeTruthy();
    expect(
      screen.queryAllByTestId('dashboard-hero-spark', { includeHiddenElements: true }),
    ).toHaveLength(0);
  });

  // Owner test pass 12.11: the cream ended short of the card's right edge, under its padding.
  it('fits a long Definition into its lines on the card, smaller, its scaling capped (audit 9.M1)', async () => {
    const definition =
      'A long Definition of a rare Word, longer than any four lines of the card hold at its full size, so it must draw smaller to stay above the button.';
    await renderHero({ ...revealed, definition });

    const text = screen.getByText(definition);
    expect(text).toHaveProp('numberOfLines', dashboard.hero.card.definitionLines);
    expect(text).toHaveProp('adjustsFontSizeToFit', true);
    expect(text).toHaveProp('maxFontSizeMultiplier', fontScaleCap.fixed);
    expect(screen.getByText('ha\u0301rbour · n., f.')).toHaveProp(
      'maxFontSizeMultiplier',
      fontScaleCap.number,
    );
    expect(screen.getByText('Rarity 4/5', { includeHiddenElements: true })).toHaveProp(
      'maxFontSizeMultiplier',
      fontScaleCap.number,
    );
  });

  it('ends its card above «To the card →» with every line at its largest size (audit 9.M1)', () => {
    const { height, card, button } = dashboard.hero;
    const line = (role: keyof typeof typeRoles, cap: number) => typeRoles[role].lineHeight * cap;
    const cardBottom =
      card.top +
      card.paddingTop +
      Math.max(line('dashboardWordLine', fontScaleCap.number), card.bars.height) +
      card.gap +
      card.definitionLines * line('dashboardDefinition', fontScaleCap.fixed) +
      card.gap +
      line('dashboardRarity', fontScaleCap.number) +
      card.paddingBottom;
    expect(cardBottom).toBeLessThanOrEqual(height - button.bottom - button.height);
  });

  it("draws the open hero's cream as wide as its card, padding and all", async () => {
    await renderHero(revealed);
    await fireEvent(screen.getByTestId('dashboard-hero-card'), 'layout', {
      nativeEvent: { layout: { width: 338, height: 196 } },
    });

    const cream = screen.getByTestId('dashboard-hero-card-cream', { includeHiddenElements: true });
    expect(cream).toHaveProp('width', 338);
    expect(cream).toHaveProp('height', 196);
  });

  // SLOVO-60: «ВЕРБОЛІЗ» ran past the hero's right edge.
  it('draws a Lemma wider than the hero smaller, so it fits its line', async () => {
    await renderHero(revealed);
    const lemma = screen.getByTestId('dashboard-hero-lemma');
    const line = lemma.parent;
    if (line === null) throw new Error('The Lemma has no line around it');
    await layOutRoom(line, 151);
    // The word measured at full size: twice as wide as the line has room for, less a point.
    const measured = screen
      .getAllByText('harbour', { includeHiddenElements: true })
      .find((text) => text !== lemma);
    if (measured === undefined) throw new Error('The Lemma is not measured');
    await measureLines(measured, [300]);

    expect(lemma).toHaveStyle({ fontSize: typeRoles.dashboardLemma.size / 2 });
    expect(lemma).not.toHaveStyle({ opacity: 0 });
  });
  // Sim 01.12: «ПРИГЛАДЖУВАТИСЯ» flew in at full size, and the card hid all but the top of its letters.
  it('flies a long Lemma in drawn smaller, by its whole width measured at full size', async () => {
    const long = { ...revealed, lemmaWithStress: 'antidisestablishméntarianism' };
    const { show } = await renderHero(unrevealed);
    await show(long);
    const room = screen.getByTestId('dashboard-hero-flying', { includeHiddenElements: true });
    await layOutRoom(room, 151);
    const measure = screen.getByTestId('dashboard-hero-flying-measure', {
      includeHiddenElements: true,
    });
    expect(measure).toHaveTextContent('ANTIDISESTABLISHMENTARIANISM');
    await measureLines(measure, [600]);

    const row = screen.getByTestId('dashboard-hero-flying-row', { includeHiddenElements: true });
    expect(row).toHaveStyle({ transform: [{ scale: 150 / 600 }] });
  });

  it("puts the card's top under the Lemma's line as it is drawn, never over it", async () => {
    await renderHero(revealed);
    const line = screen.getByTestId('dashboard-hero-lemma-line');
    const { lemma, card } = dashboard.hero;
    const gap = card.top - lemma.top - typeRoles.dashboardLemma.lineHeight;

    await fireEvent(line, 'layout', {
      nativeEvent: { layout: { width: 340, height: typeRoles.dashboardLemma.lineHeight } },
    });
    expect(screen.getByTestId('dashboard-hero-card')).toHaveStyle({ top: card.top });

    await fireEvent(line, 'layout', { nativeEvent: { layout: { width: 340, height: 100 } } });
    expect(screen.getByTestId('dashboard-hero-card')).toHaveStyle({
      top: lemma.top + 100 + gap,
    });
  });

  // Owner test pass 12.11: «високопревосходи́тельство · ім., ч. р.» wrapped beside the rarity bars and pushed the card onto the button.
  it('draws a word line wider than its room smaller, on one line beside the rarity bars', async () => {
    await renderHero(revealed);
    const wordLine = screen.getByText('ha\u0301rbour · n., f.');
    const room = wordLine.parent;
    if (room === null) throw new Error('The word line has no room around it');
    await layOutRoom(room, 151);
    // The line measured at full size: twice as wide as its room, less a point.
    const measured = screen
      .getAllByText('ha\u0301rbour · n., f.', { includeHiddenElements: true })
      .find((text) => text !== wordLine);
    if (measured === undefined) throw new Error('The word line is not measured');
    await measureLines(measured, [300]);

    expect(wordLine).toHaveProp('numberOfLines', 1);
    expect(wordLine).toHaveStyle({ fontSize: typeRoles.dashboardWordLine.size / 2 });
    expect(wordLine).not.toHaveStyle({ opacity: 0 });
    expect(screen.getAllByTestId('dashboard-hero-rarity-full')).toHaveLength(4);
  });
  it('keeps the word line drawn while its measure reports no lines', async () => {
    await renderHero(revealed);
    const wordLine = screen.getByText('ha\u0301rbour · n., f.');
    const room = wordLine.parent;
    if (room === null) throw new Error('The word line has no room around it');
    await layOutRoom(room, 151);
    const measured = screen
      .getAllByText('ha\u0301rbour · n., f.', { includeHiddenElements: true })
      .find((text) => text !== wordLine);
    if (measured === undefined) throw new Error('The word line is not measured');
    await fireEvent(measured, 'textLayout', { nativeEvent: { lines: [] } });

    expect(wordLine).not.toHaveStyle({ fontSize: -0 });
    expect(wordLine).toHaveStyle({ fontSize: typeRoles.dashboardWordLine.size });
  });
});
