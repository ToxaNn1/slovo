import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, screen, within } from '@testing-library/react-native';
import { systemSchedule } from '@slovo/ui';
import { solveCrossingWord } from './crossing-crossword.test-support';
import {
  composition,
  mockRouted,
  open,
  sendingShareCard,
  renderScreen,
  shape,
  resetGameScreen,
  startMode,
} from './test-support';

beforeEach(resetGameScreen);

afterEach(() => {
  jest.useRealTimers();
});

describe('the Game screen', () => {
  describe('remembering the chosen mode', () => {
    const chosen = () => screen.queryByTestId('game-mode-stress-play') !== null;

    it('keeps the mode picked on the hub after leaving its Game', async () => {
      await renderScreen();
      await startMode('stress');

      await fireEvent.press(screen.getByTestId('game-exit'));
      await fireEvent.press(screen.getByTestId('game-exit-dialog-destructive'));

      expect(chosen()).toBe(true);
      expect(screen.queryByTestId('game-mode-guess-word-play')).toBeNull();
    });

    it('keeps the mode picked on the hub after the app opens again', async () => {
      await renderScreen();
      await fireEvent.press(screen.getByTestId('game-mode-stress'));
      await screen.unmount();
      await open();

      await renderScreen();

      expect(chosen()).toBe(true);
    });

    it('falls back to the first mode when the kept one is no longer on offer', async () => {
      await renderScreen();
      await fireEvent.press(screen.getByTestId('game-mode-correction'));
      await screen.unmount();
      await open({ switchedOff: ['corrections'] });

      await renderScreen();

      expect(screen.getByTestId('game-mode-guess-word-play')).toBeTruthy();
    });
  });

  it("opens with the new games under «Нове», then lists the old ones: the leading rows with no group title, then the board's groups in the board's order", async () => {
    await renderScreen();

    expect(shape()).toEqual([
      'Ігри',
      'Нове',
      'game-mode-word-definition',
      'game-mode-synonyms',
      'game-mode-fill-gap',
      'game-mode-flashcards',
      'game-mode-guess-word',
      'game-mode-survival',
      'Звук',
      'game-mode-stress',
      'Значення',
      'game-mode-correction',
      'game-mode-pairs',
      'game-mode-idiom-meaning',
      'game-mode-type-word',
      'game-mode-origin',
      'game-mode-anglicism',
      'game-mode-build-idiom',
      'Букви',
      'game-mode-anagram',
      'game-mode-by-letters',
      'Швидкість',
      'game-mode-timed',
    ]);
    // The group's own title says it: no badge «нове» beside it.
    expect(screen.queryByText('нове')).toBeNull();
  });

  it('leaves out the switched-off modes', async () => {
    await open({ switchedOff: ['corrections'] });
    await renderScreen();

    expect(shape()).toEqual([
      'Ігри',
      'Нове',
      'game-mode-word-definition',
      'game-mode-synonyms',
      'game-mode-fill-gap',
      'game-mode-flashcards',
      'game-mode-guess-word',
      'Звук',
      'game-mode-stress',
      'Значення',
      'game-mode-pairs',
      'game-mode-idiom-meaning',
      'game-mode-origin',
      'game-mode-build-idiom',
      'Букви',
      'game-mode-anagram',
      'game-mode-by-letters',
      'Швидкість',
      'game-mode-timed',
    ]);
  });

  describe('Flashcards', () => {
    it('deals them from their row and opens their screen', async () => {
      await renderScreen();

      await startMode('flashcards');

      expect(mockRouted).toEqual(['push /game/flashcards']);
      expect(composition.flashcards.state?.status).toBe('playing');
      expect(composition.game.state.current).toBeUndefined();
    });

    it('says how many Words they need while there are fewer, and opens nothing', async () => {
      // 4 of the 15 Words are left.
      for (let index = 0; index < 11; index += 1) {
        await composition.hiddenEntries.hide(`w_test${String(index)}`);
      }
      await renderScreen();
      expect(screen.getByText('Потрібно щонайменше 5 слів')).toBeTruthy();

      await startMode('flashcards');

      expect(screen.getByTestId('undo-toast-message')).toHaveTextContent(
        'Потрібно щонайменше 5 слів',
      );
      expect(mockRouted).toEqual([]);
      expect(composition.flashcards.state).toBeUndefined();
    });

    it('have no row with their Feature Switch off', async () => {
      await open({ switchedOff: ['flashcards'] });
      await renderScreen();

      expect(shape()).toContain('game-mode-guess-word');
      expect(shape()).not.toContain('game-mode-flashcards');
    });
  });

  describe('as board 06 «Хаб ігор»', () => {
    const HUB = ['gameModeToast'];

    it("shows each row's hub line and «Рекорд: N з M», «Рекорд: N» or no note before the first Game, read as it shows", async () => {
      await open({ best: { 'guess-word': 12, survival: 23 } });
      await renderScreen();

      const guessWord = within(screen.getByTestId('game-mode-guess-word'));
      expect(guessWord.getByText('Визначення є. Яке це слово?')).toBeTruthy();
      expect(guessWord.getByText('Рекорд: 12 з 15')).toBeTruthy();
      expect(within(screen.getByTestId('game-mode-survival')).getByText('Рекорд: 23')).toBeTruthy();
      expect(screen.getByTestId('game-mode-stress')).toHaveAccessibleName(
        'Наголос. Торкнись наголошеної голосної',
      );
      expect(screen.queryByText(/★/)).toBeNull();
    });

    it("shows the owner's glyphs and hub lines where the board's ones did not fit", async () => {
      // The Vocabulary Size Test's card says «Дві хвилини» of itself; the mode rows must not.
      await open({ corrections: 15, idioms: 15, switchedOff: ['vocabularySize'] });
      await renderScreen();

      const rows: readonly (readonly [string, string, string])[] = [
        ['survival', '⚑⚑⚑', 'Три життя. Як далеко зайдеш?'],
        ['timed', '60 с', 'Шістдесят секунд. Скільки слів встигнеш?'],
        ['pairs', '=', 'Зʼєднай чотири слова з їхніми значеннями.'],
        ['type-word', 'Аб|', 'Помилка, яку часто чуєш. Впиши, як краще.'],
        ['build-idiom', '«…»', 'Читаєш значення — складаєш вислів.'],
      ];
      for (const [modeId, glyph, line] of rows) {
        const row = within(screen.getByTestId(`game-mode-${modeId}`));
        expect(row.getByText(glyph)).toBeTruthy();
        expect(row.getByText(line)).toBeTruthy();
      }
      for (const mode of screen.getAllByTestId(/^game-mode-[a-z-]+$/)) {
        expect(within(mode).queryByText(/[Хх]вилин/)).toBeNull();
      }
    });

    it('shows the toast on a tap of a mode that cannot be played, and starts nothing', async () => {
      await open({ switchedOn: HUB });
      await renderScreen();

      await startMode('correction');

      expect(
        screen.getByText('«Обери правильне» ще розминається. Влучай поки в «Наголос»!'),
      ).toBeTruthy();
      expect(screen.getByTestId('game-modes')).toBeTruthy();
      expect(composition.game.state.current).toBeUndefined();
    });

    it('shows the toast on a tap of «Англіцизми» with 12 anglicisms of the 15 it needs, and starts nothing', async () => {
      await open({ switchedOn: HUB, corrections: 15, anglicisms: 12 });
      await renderScreen();

      await startMode('anglicism');

      expect(
        screen.getByText('«Англіцизми» ще розминається. Влучай поки в «Наголос»!'),
      ).toBeTruthy();
      expect(screen.getByTestId('game-modes')).toBeTruthy();
      expect(composition.game.state.current).toBeUndefined();
    });

    it('names the reason on a tap of a mode the reader took out of their Mix, and starts nothing', async () => {
      await open({ switchedOn: HUB, corrections: 15, outOfMix: ['correction'] });
      await renderScreen();

      await startMode('correction');

      expect(screen.getByTestId('undo-toast-message')).toHaveTextContent(
        'Виправлення вимкнено. Увімкни їх на вкладці «Теми».',
      );
      expect(screen.queryByText(/ще розминається/)).toBeNull();
      expect(composition.game.state.current).toBeUndefined();
    });

    it('shows the toast when a mode on offer turns out short of Entries as it starts, and starts nothing', async () => {
      await open({ switchedOn: HUB, corrections: 15, anglicisms: 15 });
      // The Entries went short since the offer was planned: the start makes no Game.
      jest.spyOn(composition.game, 'start').mockResolvedValue(undefined);
      await renderScreen();

      await startMode('anglicism');

      expect(
        await screen.findByText('«Англіцизми» ще розминається. Влучай поки в «Наголос»!'),
      ).toBeTruthy();
      expect(composition.game.state.current).toBeUndefined();
    });

    it('keeps a mode that cannot be played tappable, with its line and why under it', async () => {
      await open({ switchedOn: HUB });
      await renderScreen();

      const correction = screen.getByTestId('game-mode-correction');
      expect(correction).not.toBeDisabled();
      expect(within(correction).getByText('Як кажуть українською')).toBeTruthy();
      expect(within(correction).getByText(/^Цьому режиму бракує виправлень\./)).toBeTruthy();
    });
  });

  /** Opens the app with today's crossing Daily Crossword, on a clock that runs with the faked timers from the morning of 26 October. */
  async function openTimed(switchedOn: string[]) {
    jest.useFakeTimers({ now: new Date('2026-10-26T09:00:00Z') });
    await open({
      crossing: true,
      switchedOn,
      clock: { now: () => new Date(), timeZone: () => 'Europe/Kyiv' },
      schedule: systemSchedule,
    });
  }

  /** Today's crossing Daily Crossword, as the composition opens it. */
  async function crossingCrossword() {
    const opening = await composition.dailyCrossword.open();
    if (opening.kind !== 'open') throw new Error(`Expected the puzzle, got ${opening.kind}`);
    return opening.crossword;
  }

  /** Solves every Word of today's crossing Daily Crossword, after these seconds on screen. */
  async function solveCrossing(seconds = 0, { hint = false } = {}) {
    const crossword = await crossingCrossword();
    if (seconds > 0) {
      crossword.resume();
      jest.advanceTimersByTime(seconds * 1000);
      await crossword.pause();
    }
    if (hint) await crossword.play({ type: 'hint' });
    for (const index of crossword.puzzle.words.keys()) await solveCrossingWord(crossword, index);
    await crossword.pause();
    return crossword;
  }

  it('puts the Daily Crossword’s card «Щодня нове», «Кросворд дня» above the groups, with its date, size, count of Words and «Розгадати»', async () => {
    await open({ crossing: true });
    const { words } = (await crossingCrossword()).puzzle;
    await renderScreen();

    const card = await screen.findByTestId('daily-crossword');
    expect(within(card).getByText('Щодня нове')).toBeOnTheScreen();
    expect(within(card).getByText('Кросворд дня')).toBeOnTheScreen();
    expect(
      within(card).getByText(`26 жовтня, 5×5 · ${String(words.length)} слів`),
    ).toBeOnTheScreen();
    expect(within(card).getByText('Розгадати')).toBeOnTheScreen();
    expect(card.props['accessibilityLabel']).toBe(
      `Щодня нове. Кросворд дня. 26 жовтня, 5×5 · ${String(words.length)} слів. Розгадати`,
    );
    const cards = within(screen.getByTestId('game-modes'))
      .getAllByTestId(/^(daily-crossword|game-mode-.+)$/)
      .map((node): unknown => node.props['testID']);
    expect(cards[0]).toBe('daily-crossword');
    expect(cards.slice(1)).toContain('game-mode-guess-word');
  });

  it('offers «Продовжити» with a bar of the Words solved once a Word of today’s is, and names their count', async () => {
    await open({ crossing: true });
    const crossword = await crossingCrossword();
    await solveCrossingWord(crossword, 0);
    await crossword.pause();
    await renderScreen();

    const card = await screen.findByTestId('daily-crossword');
    expect(card.props['accessibilityLabel']).toBe(
      `Щодня нове. Кросворд дня. 26 жовтня. Розгадано 1 з ${String(crossword.puzzle.words.length)} слів. Продовжити`,
    );
    expect(within(card).queryByText(/слів$/)).toBeNull();
  });

  it('marks the card «✓ Розгадано» «за {time} · без підказок» with its grid of cells once today’s is solved', async () => {
    await openTimed(['crosswordSolveTime']);
    const crossword = await solveCrossing(252);
    await renderScreen();

    const card = await screen.findByTestId('daily-crossword');
    expect(card.props['accessibilityLabel']).toBe(
      'Кросворд дня · 26 жовтня. ✓ Розгадано. за 4:12 · без підказок',
    );
    expect(within(card).getByText('за 4:12 · без підказок')).toBeOnTheScreen();
    expect(within(card).queryByText('Продовжити')).toBeNull();
    const { blocks } = crossword.puzzle;
    expect(within(card).getAllByTestId(/^daily-crossword-block-/)).toHaveLength(blocks.length);
    expect(within(card).getAllByTestId(/^daily-crossword-cell-/)).toHaveLength(25 - blocks.length);
  });

  it('leaves «без підказок» off the solved card once «Підказка» was used', async () => {
    await openTimed(['crosswordSolveTime', 'crosswordHint']);
    await solveCrossing(65, { hint: true });
    await renderScreen();

    const card = await screen.findByTestId('daily-crossword');
    expect(within(card).getByText('за 1:05')).toBeOnTheScreen();
    expect(within(card).queryByText(/без підказок/)).toBeNull();
  });

  it('shows no time line on the solved card when its record has no time', async () => {
    await open({ crossing: true });
    await solveCrossing();
    await renderScreen();

    const card = await screen.findByTestId('daily-crossword');
    expect(card.props['accessibilityLabel']).toBe('Кросворд дня · 26 жовтня. ✓ Розгадано');
    expect(within(card).queryByText(/^за /)).toBeNull();
  });

  it('leaves out the Daily Crossword’s card on a day no pattern fills', async () => {
    await open();
    await renderScreen();

    await screen.findByTestId('game-modes');
    expect(screen.queryByTestId('daily-crossword')).toBeNull();
  });

  it('puts the Vocabulary Size Test’s card «Скільки слів ти знаєш?» above the Daily Crossword’s, and opens the test', async () => {
    await open({ crossing: true });
    await renderScreen();

    const card = await screen.findByTestId('vocabulary-size-card');
    expect(within(card).getByText('Скільки слів ти знаєш?')).toBeOnTheScreen();
    expect(within(card).getByText('Перевірити')).toBeOnTheScreen();
    const cards = within(screen.getByTestId('game-modes'))
      .getAllByTestId(/^(vocabulary-size-card|daily-crossword)$/)
      .map((node): unknown => node.props['testID']);
    expect(cards).toEqual(['vocabulary-size-card', 'daily-crossword']);

    await fireEvent.press(card);
    expect(mockRouted.at(-1)).toMatch(/\/game\/vocabulary-size$/);
  });

  it('leaves out the Vocabulary Size Test’s card with its Feature Switch off', async () => {
    await open({ switchedOff: ['vocabularySize'] });
    await renderScreen();

    await screen.findByTestId('game-modes');
    expect(screen.queryByTestId('vocabulary-size-card')).toBeNull();
  });

  it('shows the XP earned in all, over every day, beside the title', async () => {
    await open({
      xp: [
        { date: '2026-10-20', amount: 30 },
        { date: '2026-10-26', amount: 15 },
      ],
    });
    await renderScreen();

    const pill = screen.getByTestId('games-xp');
    expect(pill).toHaveTextContent('45 XP');
    expect(pill.props['accessibilityLabel']).toBe('Усього XP: 45');
  });

  it('shows no XP while the reader hides the counters', async () => {
    await renderScreen({ settings: { noCounters: true } });

    expect(screen.queryByTestId('games-xp')).toBeNull();
  });

  it('shows no XP with the XP log switched off', async () => {
    await open({ switchedOff: ['xpLog'] });
    await renderScreen();

    expect(screen.queryByTestId('games-xp')).toBeNull();
  });

  it('leaves out the Daily Crossword’s card with its Feature Switch off', async () => {
    await open({ switchedOff: ['dailyCrossword'] });
    await renderScreen();

    expect(screen.queryByTestId('daily-crossword')).toBeNull();
    expect(screen.getByTestId('game-mode-guess-word')).toBeOnTheScreen();
  });

  it('offers no progress Share Card on the hub, even for a Level reached today', async () => {
    await open({ xp: [{ date: '2026-10-26', amount: 60 }] });
    await renderScreen({ shareCard: sendingShareCard });
    await screen.findByTestId('game-mode-guess-word');

    expect(screen.queryAllByTestId(/^progress-share-/)).toEqual([]);
    expect(screen.queryByRole('button', { name: /Новий рівень/ })).toBeNull();
  });
});
