import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { systemSchedule } from '@slovo/ui';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import {
  open,
  renderScreen,
  answerSurvivalRound,
  pickTheWordOfThePrompt,
  timerLabel,
  pass,
  resetGameScreen,
  startMode,
  startTimed,
} from './test-support';

beforeEach(resetGameScreen);

describe('the Games boards’ Lives and time', () => {
  it('ends «Виживання» on the third mistake with its 3 Lives', async () => {
    await open({ corrections: 15 });
    await renderScreen();

    await startMode('survival');
    await waitFor(() => {
      expect(screen.getByTestId('game-lives')).toHaveAccessibleName('Життів: 3 з 3');
    });
    for (const right of [true, false, false, false]) {
      await answerSurvivalRound(right);
      await fireEvent.press(screen.getByTestId('game-next'));
    }

    await waitFor(() => {
      expect(screen.getByTestId('game-end-lives-over')).toBeOnTheScreen();
    });
    expect(await screen.findByText('1 з 4 влучань')).toBeOnTheScreen();
  });

  describe('«На час»', () => {
    beforeEach(() => {
      // `performance` stays the reader's own slow clock (`resetGameScreen`).
      jest.useFakeTimers({ now: new Date('2026-10-26T09:00:00Z'), doNotFake: ['performance'] });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    /** Starts «На час» with the faked system time, which the faked timers move and the timer reads too. */
    async function openTimed() {
      await open({
        clock: { now: () => new Date(), timeZone: () => 'Europe/Kyiv' },
        schedule: systemSchedule,
      });
      await renderScreen();
      await startTimed();
    }

    it('runs 60 seconds and goes straight to «Фініш» once they are up', async () => {
      await openTimed();
      expect(screen.getByTestId('game-timer')).toHaveTextContent('60 с');
      await pickTheWordOfThePrompt();
      // The banner's 550 ms take no play time.
      await pass(550);
      expect(screen.getByTestId('game-timer')).toHaveTextContent('60 с');
      await pass(5_000);
      expect(screen.getByTestId('game-timer')).toHaveTextContent('55 с');
      expect(timerLabel()).toBe('лишилося 55 секунд');
      await pass(54_000);

      expect(screen.getByTestId('game-round')).toBeOnTheScreen();

      await pass(1_000);

      await waitFor(() => {
        expect(screen.getByTestId('game-end-time-up')).toBeOnTheScreen();
      });
      expect(screen.getByText('ФІНІШ')).toBeOnTheScreen();
      expect(screen.queryByText('ЧАС!')).toBeNull();
      expect(await screen.findByText('1 з 1 влучання')).toBeOnTheScreen();
    });
  });
});
