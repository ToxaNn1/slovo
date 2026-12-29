import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Word } from '@slovo/contracts';
import { openComposition, type Composition, type Edition, type UserStateFact } from '@slovo/core';
import { createMemoryContentPort, seedUserState, SEEN_DWELL_MS } from '@slovo/core/testing';
import { EndOfCycleCard } from '@slovo/ui';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import { Pressable, StyleSheet } from 'react-native';

import { editionStrings } from '../edition/edition';
import { editionAtLaunch as shipped } from '../edition/edition-at-launch';
import { fill } from '@slovo/contracts';
import { opened, settingsAt, switchedTo, testShell } from '../shell/test-support';
import { renderApp } from '../shell/test-app';
import { useSettings } from '../settings/settings';
import { MascotAs } from '../mascot-as';
import { CELEBRATION_MS, CLEAR_SCREEN_MS, MascotCelebrations } from './mascot';

/** The UA Edition as it ships, with the Daily Crossword on, so its Badges show. */
const edition: Edition = {
  ...shipped,
  isFeatureEnabled: (feature) => feature === 'dailyCrossword' || shipped.isFeatureEnabled(feature),
};

const { mascot } = edition;

/** The one Word in the Feed, which a dwell makes Seen. */
const word: Word = {
  kind: 'word',
  id: 'w_test',
  lemma: 'test',
  stress: [0],
  partOfSpeech: 'noun',
  primaryDefinition: 'The meaning of test.',
  extraDefinitions: [],
  examples: [],
  synonyms: [],
  antonyms: [],
  registers: [],
  categoryId: 'test',
  rarity: 3,
  sources: [{ title: 'Test source' }],
  correctionIds: [],
  outOfGame: false,
  retired: false,
};

/** The route on screen, as the router gives it to the app's tree. */
let mockPathname = '/feed';
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  usePathname: () => mockPathname,
}));

/** The celebrations over a Core composition with one Word, whose clock moves with the fake timers, with the Mascot on or off in effect and the counters hidden or not. */
async function renderCelebrations({
  on = true,
  noCounters = false,
  crosswordStamp = false,
  crosswordDays = 0,
  route = '/feed',
  goalCard = true,
} = {}) {
  const composition = await openComposition({
    content: createMemoryContentPort({ words: [word] }),
    edition,
    userState: await seedUserState({ xpLog: crosswordsSolved(crosswordDays) }),
    clock: { now: () => new Date(), timeZone: () => 'Europe/Kyiv' },
    random: { next: () => 0.5 },
  });
  const shell = testShell({
    composition: opened(composition),
    remoteSwitches: switchedTo({
      ...edition,
      isFeatureEnabled: (feature) =>
        feature === 'mascot'
          ? on
          : feature === 'goalReachedCard'
            ? goalCard
            : feature === 'crosswordBadgeStamp'
              ? crosswordStamp
              : edition.isFeatureEnabled(feature),
    }),
    settings: await settingsAt({ noCounters }),
  });
  mockPathname = route;
  await renderApp(
    <>
      <MascotCelebrations />
      <SettingsReach />
    </>,
    { shell },
  );
  return composition;
}

/** A button that shows the counters again, as the settings screen's «Без лічильників» does. */
function SettingsReach() {
  const { update } = useSettings();
  return (
    <Pressable
      accessibilityRole="button"
      testID="show-counters"
      onPress={() => {
        update({ noCounters: false });
      }}
    />
  );
}

/** Shows the counters again. */
async function showCounters() {
  await fireEvent.press(screen.getByTestId('show-counters'));
  await act(async () => {
    await jest.advanceTimersByTimeAsync(0);
  });
}

/** The day `days` before today in Kyiv, as `YYYY-MM-DD`. */
const dayBefore = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toLocaleDateString('sv-SE', {
    timeZone: 'Europe/Kyiv',
  });

/**
 * The XP records of the Daily Crossword solved on each of the `days` days
 * before today, with the week's Streak Badge earned before them, as a reader
 * on a Streak has it.
 */
function crosswordsSolved(days: number): UserStateFact<'xpLog'> {
  if (days === 0) return {};
  const records: Record<string, UserStateFact<'xpLog'>[string]> = {
    'badge-streak-7': {
      kind: 'badge',
      date: dayBefore(30),
      at: `${dayBefore(30)}T09:00:00.000Z`,
      badge: 'streak-7',
    },
  };
  for (let day = 1; day <= days; day += 1) {
    const date = dayBefore(day);
    records[`seeded-crossword-${date}`] = {
      kind: 'xp',
      date,
      at: `${date}T09:00:00.000Z`,
      source: 'daily-crossword',
      amount: 15,
    };
  }
  return records;
}

/** Solves today's Daily Crossword, as the crossword screen does. */
async function solveCrossword(composition: Composition) {
  await act(async () => {
    composition.xpLog.award({ source: 'daily-crossword', date: dayBefore(0) }).commit();
    // Settles the writes without running the celebration's timer out.
    await jest.advanceTimersByTimeAsync(0);
  });
  await clearScreen();
  // The 7th solve's XP also reaches a new Level, whose screen comes first.
  await fireEvent.press(
    screen.getByRole('button', { name: editionStrings.settings.profile.newLevel.done }),
  );
  await clearScreen();
}

/** Lets the screen be clear for as long as a new Level screen or a stamp waits for. */
async function clearScreen() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(CLEAR_SCREEN_MS);
  });
}

/** Wins a Game for the first time, which earns a Badge. */
async function winGame(composition: Composition) {
  await act(async () => {
    composition.xpLog
      .award({ source: 'game-finished', mode: 'guess-word', right: 10, played: 10, won: true })
      .commit();
    // Settles the writes without running the celebration's timer out.
    await jest.advanceTimersByTimeAsync(0);
  });
  await clearScreen();
}

/** Wins a Correction Game with every Round right, which earns two Badges at once. */
async function winCorrectionsFlawlessly(composition: Composition) {
  await act(async () => {
    composition.xpLog
      .award({ source: 'game-finished', mode: 'correction', right: 10, played: 10, won: true })
      .commit();
    // Settles the writes without running the celebration's timer out.
    await jest.advanceTimersByTimeAsync(0);
  });
  await clearScreen();
}

/** Awards XP for `rounds` right Game Rounds, as the Game does. */
async function playRounds(composition: Composition, rounds: number) {
  await act(async () => {
    for (let round = 0; round < rounds; round += 1) {
      composition.xpLog
        .award({ source: 'game-round', mode: 'guess-word', rarity: undefined })
        .commit();
    }
    // Settles the writes without running the celebration's timer out.
    await jest.advanceTimersByTimeAsync(0);
  });
  await clearScreen();
}

/** The Mascot on screen; VoiceOver skips the celebration, so the query looks past what it hides. */
const shownMascot = () => screen.queryByTestId(/^mascot-/, { includeHiddenElements: true });
const celebration = (state: string) =>
  screen.getByTestId(`mascot-${state}`, { includeHiddenElements: true });

beforeEach(() => {
  jest.useFakeTimers({ advanceTimers: true });
});

afterEach(() => {
  jest.useRealTimers();
});

// Ticket #1386: the Mascot's celebrations, which never interrupt the Feed.
describe('the Mascot’s celebrations', () => {
  it('shows no Mascot on a Streak milestone, leaves the Daily Goal met to the Feed’s card, and screens a new Level', async () => {
    const composition = await renderCelebrations();
    expect(shownMascot()).toBeNull();

    // The 5th XP makes today an Active Day, the first day of the Streak: no
    // Mascot celebrates it (owner check 29.11).
    await playRounds(composition, 5);
    expect(shownMascot()).toBeNull();

    // The first Word Seen meets a Daily Goal of 1 Word; the Feed's card holds
    // the Mascot then, so no second one covers it (owner bug 21.11).
    await act(async () => {
      await composition.xpLog.setDailyGoal(1);
      await composition.feed.show(0);
      await jest.advanceTimersByTimeAsync(SEEN_DWELL_MS);
      await composition.feed.show(undefined);
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(composition.xpLog.state.dailyGoal?.met).toBe(true);
    expect(shownMascot()).toBeNull();

    // The 50th XP reaches Level 1.
    await playRounds(composition, 45);
    expect(screen.getByTestId('new-level-line')).toHaveTextContent(mascot.newLevel);
  });

  it('celebrates the Daily Goal met for a while when the Feed has no goal-reached card in effect', async () => {
    const composition = await renderCelebrations({ goalCard: false });

    await act(async () => {
      await composition.xpLog.setDailyGoal(1);
      await composition.feed.show(0);
      await jest.advanceTimersByTimeAsync(SEEN_DWELL_MS);
      await composition.feed.show(undefined);
      await jest.advanceTimersByTimeAsync(0);
    });

    expect(composition.xpLog.state.dailyGoal?.met).toBe(true);
    expect(celebration('dailyGoal')).toHaveTextContent(mascot.dailyGoal);
    // Over any screen, the line stands on a plate of its own (owner bug 07.11).
    const plate = screen.getByTestId('mascot-dailyGoal-line', { includeHiddenElements: true });
    expect(StyleSheet.flatten(plate.props['style'])).toHaveProperty('backgroundColor');
    // VoiceOver skips the line, which takes no touch either.
    expect(screen.queryByText(mascot.dailyGoal)).toBeNull();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(CELEBRATION_MS);
    });
    expect(shownMascot()).toBeNull();
  });

  it('celebrates nothing while the reader hides the counters («Без лічильників», ADR 0066)', async () => {
    const composition = await renderCelebrations({ noCounters: true });

    // The 50th XP reaches Level 1.
    await playRounds(composition, 50);

    expect(shownMascot()).toBeNull();
  });

  it('shows no Mascot on Settings › Перерва for the Daily Goal met', async () => {
    const composition = await renderCelebrations({
      route: '/settings/streak-break',
      goalCard: false,
    });

    await act(async () => {
      await composition.xpLog.setDailyGoal(1);
      await composition.feed.show(0);
      await jest.advanceTimersByTimeAsync(SEEN_DWELL_MS);
      await composition.feed.show(undefined);
      await jest.advanceTimersByTimeAsync(CELEBRATION_MS);
    });

    expect(composition.xpLog.state.dailyGoal?.met).toBe(true);
    expect(shownMascot()).toBeNull();
  });

  it('celebrates nothing met while the counters were hidden once they show again', async () => {
    const composition = await renderCelebrations({ noCounters: true });
    await playRounds(composition, 5);

    await showCounters();

    expect(shownMascot()).toBeNull();
  });

  it('celebrates nothing with its Feature Switch off, as in 0.9', async () => {
    const composition = await renderCelebrations({ on: false });

    await playRounds(composition, 50);

    expect(shownMascot()).toBeNull();
  });
});

// Ticket #1649: the new Level screen (p6) replaces the Mascot's overlay for a new Level.
// Ticket #1647: a Badge earned during a Game toasts; elsewhere it is stamped (board 10.7).
// Owner decision 08.12: past the Game's play, on its «ФІНІШ», it is stamped too; the
// toast in play is checked in `game/game-screen-badge-toast.test.tsx`.
describe('a Badge earned', () => {
  const stamp = editionStrings.settings.profile.badgeStamp;
  const hidden = { includeHiddenElements: true };

  it('is stamped on a Game’s route with no Game in play, as on its «ФІНІШ»', async () => {
    const composition = await renderCelebrations({ route: '/game/guess-word' });

    await winGame(composition);

    expect(screen.getByText(stamp.kicker)).toBeOnTheScreen();
    expect(screen.queryByTestId('badge-toast', hidden)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: stamp.done }));
    expect(screen.queryByText(stamp.kicker)).toBeNull();
  });

  it('is stamped outside a Game, and «ГОТОВО» closes the stamp', async () => {
    const composition = await renderCelebrations();

    await winGame(composition);

    expect(screen.getByText(stamp.kicker)).toBeOnTheScreen();
    expect(screen.queryByTestId('badge-toast', hidden)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: stamp.done }));
    expect(screen.queryByText(stamp.kicker)).toBeNull();
  });
});

describe('two Badges earned at once', () => {
  const stamp = editionStrings.settings.profile.badgeStamp;
  const hidden = { includeHiddenElements: true };
  const names = ['Перша перемога у виправленнях', 'Чиста мова'];

  it('are stamped in turn outside a Game, each opened by its «ГОТОВО»', async () => {
    const composition = await renderCelebrations();

    await winCorrectionsFlawlessly(composition);

    const first = names.find((name) => screen.queryByText(name) !== null);
    expect(first).toBeDefined();
    await fireEvent.press(screen.getByRole('button', { name: stamp.done }));
    expect(screen.queryByText(stamp.kicker)).toBeNull();
    await clearScreen();
    const second = names.find((name) => name !== first);
    expect(screen.getByText(second ?? '')).toBeOnTheScreen();
    expect(screen.queryByText(first ?? '')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: stamp.done }));
    expect(screen.queryByText(stamp.kicker)).toBeNull();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(composition.badges.state.filter((badge) => badge.earned && badge.isNew)).toEqual([]);
  });

  it('stamps the second with its own stamp, as the first was', async () => {
    const composition = await renderCelebrations();
    /** How opaque the stamped mark is: 0 before its stamp comes down, 1 once it has. */
    const markOpacity = () => {
      const box = screen.getByTestId('badge-stamp-mark', hidden).parent;
      return box === null ? undefined : (getAnimatedStyle(box) as { opacity?: number }).opacity;
    };

    await winCorrectionsFlawlessly(composition);
    expect(markOpacity()).toBe(0);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(3000);
    });
    expect(markOpacity()).toBe(1);
    await fireEvent.press(screen.getByRole('button', { name: stamp.done }));
    await clearScreen();

    expect(markOpacity()).toBe(0);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(3000);
    });
    expect(markOpacity()).toBe(1);
  });

  it('are stamped in turn on a Game’s «ФІНІШ», never toasted over it', async () => {
    const composition = await renderCelebrations({ route: '/game/correction' });

    await winCorrectionsFlawlessly(composition);

    const first = names.find((name) => screen.queryByText(name) !== null);
    expect(first).toBeDefined();
    expect(screen.queryByTestId('badge-toast', hidden)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: stamp.done }));
    expect(screen.queryByText(stamp.kicker)).toBeNull();
    await clearScreen();
    const second = names.find((name) => name !== first);
    expect(screen.getByText(second ?? '')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: stamp.done }));
    expect(screen.queryByText(stamp.kicker)).toBeNull();
    expect(screen.queryByTestId('badge-toast', hidden)).toBeNull();
  });

  it('show nothing when earned while the counters are hidden, nor once they show again (ADR 0066)', async () => {
    const composition = await renderCelebrations({ noCounters: true });
    await winCorrectionsFlawlessly(composition);

    await showCounters();

    expect(screen.queryByText(stamp.kicker)).toBeNull();
    for (const name of names) expect(screen.queryByText(name, hidden)).toBeNull();
  });
});

// Ticket #1683: a Badge earned by a crossword solve is stamped full screen (board 08.2).
describe('a Badge earned with the crossword Badge stamp on', () => {
  const stamp = editionStrings.settings.profile.badgeStamp;
  const hidden = { includeHiddenElements: true };

  it('stamps the 7th solve in a row with its kicker, mark, name and line, with no Mascot or ribbon', async () => {
    const composition = await renderCelebrations({
      crosswordStamp: true,
      crosswordDays: 6,
      route: '/game/crossword',
    });

    await solveCrossword(composition);

    expect(screen.getByText('7 ПОСПІЛЬ')).toBeOnTheScreen();
    expect(screen.getByTestId('badge-stamp-mark')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Сім кросвордів поспіль' })).toBeOnTheScreen();
    expect(screen.getByText('Нова відзнака — тепер вона твоя назавжди.')).toBeOnTheScreen();
    expect(screen.queryByText(stamp.ribbon, hidden)).toBeNull();
    expect(shownMascot()).toBeNull();
    expect(screen.queryByTestId('badge-toast', hidden)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: stamp.done }));
    expect(screen.queryByText('7 ПОСПІЛЬ')).toBeNull();
  });

  it('stamps a Badge earned at a Game’s «ФІНІШ» with the usual stamp', async () => {
    const composition = await renderCelebrations({
      crosswordStamp: true,
      route: '/game/guess-word',
    });

    await winGame(composition);

    expect(screen.getByText(stamp.kicker)).toBeOnTheScreen();
    expect(screen.queryByTestId('badge-toast', hidden)).toBeNull();
  });

  it('toasts a Badge of another family earned on the crossword’s screen', async () => {
    const composition = await renderCelebrations({
      crosswordStamp: true,
      route: '/game/crossword',
    });

    await winGame(composition);

    expect(screen.getByTestId('badge-toast', hidden)).toBeOnTheScreen();
    expect(screen.queryByTestId('badge-stamp', hidden)).toBeNull();
  });

  it('toasts the 7th solve as before with its Feature Switch off', async () => {
    const composition = await renderCelebrations({
      crosswordDays: 6,
      route: '/game/crossword',
    });

    await solveCrossword(composition);

    expect(screen.getByTestId('badge-toast', hidden)).toBeOnTheScreen();
    expect(screen.queryByText('7 ПОСПІЛЬ', hidden)).toBeNull();
  });
});

describe('the new Level screen', () => {
  const strings = editionStrings.settings.profile.newLevel;
  const title = fill(strings.title, { level: '1', name: edition.levels.names[0] ?? '' });

  it('shows at a new Level with its number and name and the Mascot, and «ГОТОВО» closes it', async () => {
    const composition = await renderCelebrations();
    await playRounds(composition, 49);
    expect(screen.queryByText(title)).toBeNull();

    // The 50th XP reaches Level 1.
    await playRounds(composition, 1);
    expect(screen.getByText(strings.kicker)).toBeOnTheScreen();
    expect(screen.getByText('1')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: title })).toBeOnTheScreen();
    // The Edition's line stands under the title, the Mascot carries none (board 10, p6).
    expect(screen.getByTestId('new-level-line')).toHaveTextContent(mascot.newLevel);
    expect(screen.getAllByText(mascot.newLevel, { includeHiddenElements: true })).toHaveLength(1);
    // The screen replaces the overlay: no second Mascot under it.
    expect(
      screen.getAllByTestId('mascot-celebrates', { includeHiddenElements: true }),
    ).toHaveLength(1);
    expect(screen.queryByTestId('mascot-newLevel', { includeHiddenElements: true })).toBeNull();

    // It waits for the reader, not for the celebration's timer.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(CELEBRATION_MS);
    });
    expect(screen.getByText(title)).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: strings.done }));
    expect(screen.queryByText(title)).toBeNull();
    expect(shownMascot()).toBeNull();
  });

  it('gives way whole to a new Level reached while a stamp is open, and the stamp comes back after it', async () => {
    const stamp = editionStrings.settings.profile.badgeStamp;
    const composition = await renderCelebrations();
    await winGame(composition);
    expect(screen.getByText(stamp.kicker)).toBeOnTheScreen();

    await act(async () => {
      for (let round = 0; round < 50; round += 1)
        composition.xpLog
          .award({ source: 'game-round', mode: 'guess-word', rarity: undefined })
          .commit();
      await jest.advanceTimersByTimeAsync(0);
    });
    // Neither is up while the stamp leaves the screen.
    expect(screen.queryByText(stamp.kicker)).toBeNull();
    expect(screen.queryByText(title)).toBeNull();
    await clearScreen();
    expect(screen.getByText(title)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: strings.done }));
    await clearScreen();
    expect(screen.getByText(stamp.kicker)).toBeOnTheScreen();
  });

  it('shows nothing while the reader hides the counters («Без лічильників», ADR 0066)', async () => {
    const composition = await renderCelebrations({ noCounters: true });

    await playRounds(composition, 50);

    expect(screen.queryByText(title)).toBeNull();
    expect(shownMascot()).toBeNull();
  });
});

// The Mascot switch hides the Mascot everywhere, not only in celebrations.
describe('the Mascot Feature Switch', () => {
  const hidden = { includeHiddenElements: true };

  /** The Edition in effect with the Mascot switched as given. */
  const mascotSwitched = (on: boolean) =>
    testShell({
      remoteSwitches: switchedTo({
        ...shipped,
        isFeatureEnabled: (feature) =>
          feature === 'mascot' ? on : shipped.isFeatureEnabled(feature),
      }),
    });

  it.each([true, false])(
    'draws the Mascot of the app and of the shared components only while it is on (%s)',
    async (on) => {
      await renderApp(
        <>
          <MascotAs state="sleeps" />
          <EndOfCycleCard />
        </>,
        { shell: mascotSwitched(on) },
      );

      expect(screen.queryByTestId('mascot-sleeps', hidden) !== null).toBe(on);
      expect(screen.queryByTestId('mascot-waits', hidden) !== null).toBe(on);
    },
  );
});
