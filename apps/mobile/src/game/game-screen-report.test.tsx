import { beforeEach, describe, expect, it } from '@jest/globals';
import { openMistakeReports, systemRandom } from '@slovo/core';
import { createFakeBackend, seedUserState } from '@slovo/core/testing';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { opened } from '../shell/test-support';
import {
  answerSurvivalRound,
  editionInEffect,
  open,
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

  it('says to try tomorrow over the daily limit', async () => {
    await open({ corrections: 15 });
    const api = createFakeBackend();
    api.failNext({ reason: 'too-many-requests', retryAfter: 3600 });
    await renderScreen({ mistakeReports: await reportsInto(api) });
    await loseSurvival();

    await fireEvent.press(screen.getByTestId('game-review-report-2'));
    await fireEvent.press(screen.getByRole('button', { name: 'Надіслати' }));

    await waitFor(() => {
      expect(screen.getByTestId('undo-toast-message')).toHaveTextContent(
        'Забагато повідомлень сьогодні. Спробуй завтра.',
      );
    });
    expect(api.reports.received).toEqual([]);
  });

  it('is not offered while Mistake Reports are off', async () => {
    await open({ corrections: 15, switchedOff: ['mistakeReports'] });
    await renderScreen();
    await loseSurvival();

    expect(screen.getAllByTestId(/^game-review-row-/)).toHaveLength(4);
    expect(screen.queryByRole('button', { name: 'Погане питання?' })).toBeNull();
  });
});
