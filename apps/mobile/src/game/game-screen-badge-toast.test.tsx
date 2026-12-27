import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fill, systemSchedule } from '@slovo/ui';
import { act, fireEvent, screen } from '@testing-library/react-native';
// First, so its mocks stand before the screen loads.
import { composition, editionInEffect, open, resetGameScreen, startMode } from './test-support';

import GameScreen from '../app/game';
import {
  CELEBRATION_MS,
  CLEAR_SCREEN_MS,
  MascotCelebrations,
  POSTER_BEAT_MS,
} from '../mascot/mascot';
import { editionStrings } from '../edition/edition';
import { renderApp } from '../shell/test-app';
import { opened, settingsAt, switchedTo, testShell } from '../shell/test-support';

// Owner check 15.11, item 25: a Badge's toast hid the answer banner's «Влучив!».

const hidden = { includeHiddenElements: true };

/** Moves the faked time on by `ms` milliseconds. */
async function advance(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

/** The Game screen with the celebrations over it, as the app draws them on a Game's route. */
async function renderGameWithCelebrations() {
  const shell = testShell({
    composition: opened(composition),
    remoteSwitches: switchedTo(editionInEffect),
    settings: await settingsAt({}),
  });
  await renderApp(
    <>
      <GameScreen />
      <MascotCelebrations />
    </>,
    { shell },
  );
  await advance(0);
}

describe('a Badge earned in a Game with the answer banner', () => {
  beforeEach(async () => {
    await resetGameScreen();
    jest.useFakeTimers({ now: new Date('2026-10-26T09:00:00Z') });
    await open({
      clock: { now: () => new Date(), timeZone: () => 'Europe/Kyiv' },
      schedule: systemSchedule,
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('toasts only once the banner has gone, so the banner’s verdict stays in sight, then goes after a while', async () => {
    await renderGameWithCelebrations();
    await startMode('stress');
    const wrong = screen
      .getAllByRole('button', { name: /^о, / })
      .find((vowel) => vowel.props['accessibilityLabel'] !== 'о, третя літера');
    if (wrong === undefined) throw new Error('No wrong vowel');
    await fireEvent.press(wrong);
    expect(screen.getByTestId('game-answer-banner')).toBeOnTheScreen();

    // A Badge earned while the banner shows.
    await act(async () => {
      composition.xpLog
        .award({ source: 'game-finished', mode: 'stress', right: 10, played: 10, won: true })
        .commit();
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(screen.queryByTestId('badge-toast', hidden)).toBeNull();

    await advance(950);
    await fireEvent.press(screen.getByRole('button', { name: 'Далі →' }));
    await advance(0);
    expect(screen.queryByTestId('game-answer-banner')).toBeNull();
    expect(screen.getByTestId('badge-toast', hidden)).toBeOnTheScreen();

    await advance(CELEBRATION_MS);
    expect(screen.queryByTestId('badge-toast', hidden)).toBeNull();
  });

  // App pass 08.12: answered within its while, the toast came back after every banner.
  it('keeps a toast for its while on screen in all, however quick the answers between banners', async () => {
    await renderGameWithCelebrations();
    await startMode('stress');
    await act(async () => {
      composition.xpLog
        .award({ source: 'game-finished', mode: 'stress', right: 10, played: 10, won: true })
        .commit();
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByTestId('badge-toast', hidden)).toBeOnTheScreen();

    // Each Round is answered a second after it opens, well within the toast's while.
    const quick = 1000;
    for (let shown = 0; shown < CELEBRATION_MS; shown += quick) {
      await advance(quick);
      await fireEvent.press(screen.getByRole('button', { name: 'о, третя літера' }));
      await advance(950);
    }
    expect(screen.queryByTestId('game-answer-banner')).toBeNull();
    expect(screen.queryByTestId('badge-toast', hidden)).toBeNull();
  });

  /** Plays the Game out to its «ФІНІШ», each right answer moving on once its banner has gone. */
  async function playOut() {
    for (let round = 1; round <= 15; round += 1) {
      const answer = screen.queryByRole('button', { name: 'о, третя літера' });
      if (answer === null) break;
      await fireEvent.press(answer);
      await advance(950);
      const next = screen.queryByTestId('game-next');
      if (next !== null) await fireEvent.press(next);
      await advance(0);
    }
    expect(screen.getByTestId('game-end-finished')).toBeOnTheScreen();
  }

  // Owner decision 08.12 (app pass 07.12, №4): the toast covered «ФІНІШ» on the poster.
  it('stamps a Badge earned at the «ФІНІШ» over the poster, with no toast', async () => {
    await renderGameWithCelebrations();
    await startMode('stress');
    await playOut();

    await act(async () => {
      composition.xpLog
        .award({ source: 'game-finished', mode: 'stress', right: 10, played: 10, won: true })
        .commit();
      await jest.advanceTimersByTimeAsync(0);
    });
    await advance(POSTER_BEAT_MS);
    expect(screen.queryByTestId('badge-toast', hidden)).toBeNull();
    expect(screen.getByTestId('badge-stamp')).toBeOnTheScreen();

    // The award earns several Badges at once: each is stamped in turn.
    while (screen.queryByTestId('badge-stamp') !== null) {
      expect(screen.queryByTestId('badge-toast', hidden)).toBeNull();
      await fireEvent.press(screen.getByTestId('badge-stamp-done'));
      await advance(0);
    }
    expect(screen.queryByTestId('badge-toast', hidden)).toBeNull();
    expect(screen.getByTestId('game-end-finished')).toBeOnTheScreen();
  });

  it('stamps a Badge earned on the last answer only once the poster has had its beat', async () => {
    await renderGameWithCelebrations();
    await startMode('stress');
    for (let round = 1; round < 15; round += 1) {
      await fireEvent.press(screen.getByRole('button', { name: 'о, третя літера' }));
      await advance(950);
      const next = screen.queryByTestId('game-next');
      if (next !== null) await fireEvent.press(next);
      await advance(0);
    }
    await fireEvent.press(screen.getByRole('button', { name: 'о, третя літера' }));
    await act(async () => {
      composition.xpLog
        .award({ source: 'game-finished', mode: 'stress', right: 10, played: 10, won: true })
        .commit();
      await jest.advanceTimersByTimeAsync(0);
    });
    await advance(950);
    const next = screen.queryByTestId('game-next');
    if (next !== null) await fireEvent.press(next);
    await advance(0);

    expect(screen.getByTestId('game-end-finished')).toBeOnTheScreen();
    expect(screen.queryByTestId('badge-stamp')).toBeNull();
    expect(screen.queryByTestId('badge-toast', hidden)).toBeNull();
    // QA 10.12: a stamp 1.5 s in came down over the reader's first tap on «До ігор»; it lands within 0.6 s.
    await advance(600);
    expect(screen.getByTestId('badge-stamp')).toBeOnTheScreen();
  });

  it('stamps a Badge whose toast is still waiting when the Game ends, never toasting it over the poster', async () => {
    await renderGameWithCelebrations();
    await startMode('stress');
    await act(async () => {
      composition.xpLog
        .award({ source: 'game-finished', mode: 'stress', right: 10, played: 10, won: true })
        .commit();
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByTestId('badge-toast', hidden)).toBeOnTheScreen();

    await playOut();
    expect(screen.queryByTestId('badge-toast', hidden)).toBeNull();
  });

  // App pass 07.12, A-23: the new Level screen covered a timed Game while its clock ran on.
  it('toasts a new Level met in play and keeps its screen for the «ФІНІШ»', async () => {
    const newLevel = editionStrings.settings.profile.newLevel;
    const title = fill(newLevel.title, { level: '1', name: editionInEffect.levels.names[0] ?? '' });
    await renderGameWithCelebrations();
    await startMode('stress');
    await fireEvent.press(screen.getByRole('button', { name: 'о, третя літера' }));

    // The 50th XP reaches Level 1 as a right answer shows, which has no banner to wait for.
    await act(async () => {
      for (let round = 0; round < 50; round += 1)
        composition.xpLog
          .award({ source: 'game-round', mode: 'guess-word', rarity: undefined })
          .commit();
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByTestId('level-toast', hidden)).toHaveTextContent(new RegExp(title));
    expect(screen.queryByRole('header', { name: title })).toBeNull();
    await advance(950);

    // Plays the Game out: each right answer moves on once its banner has gone.
    for (let round = 2; round <= 15; round += 1) {
      expect(screen.queryByRole('header', { name: title })).toBeNull();
      await fireEvent.press(screen.getByRole('button', { name: 'о, третя літера' }));
      await advance(950);
      const next = screen.queryByTestId('game-next');
      if (next !== null) await fireEvent.press(next);
      await advance(0);
    }

    expect(screen.getByTestId('game-end-finished')).toBeOnTheScreen();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(CLEAR_SCREEN_MS);
    });
    expect(screen.getByRole('header', { name: title })).toBeOnTheScreen();
  });
});
