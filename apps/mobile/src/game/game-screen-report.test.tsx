import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { openMistakeReports, systemRandom } from '@slovo/core';
import { systemSchedule } from '@slovo/ui';
import { createFakeBackend, seedUserState } from '@slovo/core/testing';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { opened } from '../shell/test-support';
import {
  answerSurvivalRound,
  editionInEffect,
  open,
  pickAnotherWord,
  renderScreen,
  resetGameScreen,
  startMode,
} from './test-support';

beforeEach(resetGameScreen);

/** Mistake Reports that send to a fake backend a test reads. */
async function reportsInto(api: ReturnType<typeof createFakeBackend>) {
  return opened(
    openMistakeReports({
      userState: await seedUserState(),
      backend: api.backend,
      edition: editionInEffect,
      appVersion: '1.0.1',
      contentVersion: () => 7,
      clock: { now: () => new Date('2026-10-26T09:00:00Z'), timeZone: () => 'Europe/Kyiv' },
      schedule: (run) => {
        run();
        return () => undefined;
      },
      random: systemRandom,
    }),
  );
}

/** The answer banner shows only when a schedule moves the Game on, as in the app. */
const withBanner = {
  clock: { now: () => new Date(), timeZone: () => 'Europe/Kyiv' },
  schedule: systemSchedule,
} as const;

describe('«Погане питання?» on an answered pick Round', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-10-26T09:00:00Z') });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('sends the Round as the reader saw it, with the comment', async () => {
    await open(withBanner);
    const api = createFakeBackend();
    await renderScreen({ mistakeReports: await reportsInto(api) });
    await startMode('guess-word');
    await pickAnotherWord();
    // The banner takes no tap while it slides in.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1000);
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Погане питання?' }));
    expect(screen.getByText('Що не так із варіантами?')).toBeOnTheScreen();
    await fireEvent.changeText(
      screen.getByLabelText('Коментар (необовʼязково)'),
      'Два варіанти схожі.',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Надіслати' }));

    await act(async () => {
      await jest.runOnlyPendingTimersAsync();
    });
    expect(api.reports.received).toHaveLength(1);
    const [report] = api.reports.received;
    expect(report).toMatchObject({
      editionId: 'uk',
      type: 'options',
      comment: 'Два варіанти схожі.',
      round: { mode: 'guess-word' },
    });
    if (report?.type !== 'options') throw new Error('No report on the options');
    const { round } = report;
    const keys = round.options.map(({ key }) => key);
    expect(keys).toContain(round.right);
    expect(keys).toContain(round.chosen);
    expect(round.chosen).not.toBe(round.right);
    expect(round.right).toBe(report.entryId);
  });

  it('says to try tomorrow over the daily limit', async () => {
    await open(withBanner);
    const api = createFakeBackend();
    api.failNext({ reason: 'too-many-requests', retryAfter: 3600 });
    await renderScreen({ mistakeReports: await reportsInto(api) });
    await startMode('guess-word');
    await pickAnotherWord();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1000);
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Погане питання?' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Надіслати' }));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(100);
    });

    expect(api.reports.received).toEqual([]);
    expect(screen.getByTestId('undo-toast-message')).toHaveTextContent(
      'Забагато повідомлень сьогодні. Спробуй завтра.',
    );
  });

  it('is not offered while Mistake Reports are off', async () => {
    await open({ ...withBanner, switchedOff: ['mistakeReports'] });
    await renderScreen();
    await startMode('guess-word');
    await pickAnotherWord();

    expect(screen.getByTestId('game-answer-banner')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Погане питання?' })).toBeNull();
  });
});

describe('«Погане питання?» in the Game Review (owner, 11.12)', () => {
  /** Plays «Виживання» to its third mistake. */
  async function loseSurvival() {
    await startMode('survival');
    for (const right of [false, true, false, false]) {
      await waitFor(() => {
        expect(screen.getByTestId('game-lives')).toBeOnTheScreen();
      });
      await answerSurvivalRound(right);
      await fireEvent.press(screen.getByTestId('game-next'));
    }
    await waitFor(() => {
      expect(screen.getByTestId('game-end-lives-over')).toBeOnTheScreen();
    });
  }

  it('reports a pick Round of the Game just over from its row', async () => {
    await open({ corrections: 15 });
    const api = createFakeBackend();
    await renderScreen({ mistakeReports: await reportsInto(api) });
    await loseSurvival();

    const buttons = screen.getAllByRole('button', { name: 'Погане питання?' });
    expect(buttons).toHaveLength(4);
    await fireEvent.press(screen.getByTestId('game-review-report-2'));
    expect(screen.getByText('Що не так із варіантами?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Надіслати' }));

    await waitFor(() => {
      expect(api.reports.received).toHaveLength(1);
    });
    const [report] = api.reports.received;
    if (report?.type !== 'options') throw new Error('No report on the options');
    expect(report.round.mode).toBe('survival');
    expect(report.round.chosen).toBe(report.round.right);
    expect(screen.getByTestId('game-end-lives-over')).toBeOnTheScreen();
  });

  it('is not offered while Mistake Reports are off', async () => {
    await open({ corrections: 15, switchedOff: ['mistakeReports'] });
    await renderScreen();
    await loseSurvival();

    expect(screen.getAllByTestId(/^game-review-row-/)).toHaveLength(4);
    expect(screen.queryByRole('button', { name: 'Погане питання?' })).toBeNull();
  });
});
