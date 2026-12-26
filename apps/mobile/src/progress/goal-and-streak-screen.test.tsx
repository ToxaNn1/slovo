import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { openComposition, systemRandom, type Composition, type Edition } from '@slovo/core';
import { createMemoryContentPort, seedUserState, loadEdition } from '@slovo/core/testing';
import { act, fireEvent, screen } from '@testing-library/react-native';

import GoalAndStreakScreen from '../app/settings/daily-goal';
import { activeEditionFiles, editionStrings } from '../edition/edition';
import { opened, settingsAt, switchedTo, testShell } from '../shell/test-support';
import { renderApp } from '../shell/test-app';

const { config } = activeEditionFiles;

/** The UA Edition with the Account off, and the Daily Goal on or off. */
function editionWith({ dailyGoal }: { dailyGoal: boolean }): Edition {
  const { featureSwitches, ...rest } = config as { featureSwitches: Record<string, string> };
  return loadEdition({
    ...rest,
    featureSwitches: { ...featureSwitches, account: 'off', dailyGoal: dailyGoal ? 'on' : 'off' },
  });
}

/** The Edition the screen reads, as it ships unless a test turns the Daily Goal off. */
let editionInEffect: Edition;

/** The user state the composition keeps, one for the whole file. */
let userState: Awaited<ReturnType<typeof seedUserState>>;

/** The composition the screen reads, opened afresh for each test. */
let composition: Composition;

jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ back: () => undefined, navigate: () => undefined, push: () => undefined }),
  // With the Daily Goal off the screen leads back to Settings and draws nothing of its own.
  Redirect: () => null,
}));

const strings = editionStrings.settings.dailyGoal;

/** A clock a second on at each reading, so each goal set comes after the one before it. */
let tick = 0;
const clock = {
  now: () => new Date(Date.parse('2026-10-27T09:00:00Z') + 1000 * (tick += 1)),
  timeZone: () => 'Europe/Kyiv',
};

function openOver(edition: Edition) {
  return openComposition({
    content: createMemoryContentPort({}),
    edition,
    userState,
    clock,
    random: systemRandom,
  });
}

beforeEach(async () => {
  userState = await seedUserState({}, { clock });
  editionInEffect = editionWith({ dailyGoal: true });
  composition = await openOver(editionInEffect);
});

/** The settings the screen changes, opened afresh for each render. */
let settings: Awaited<ReturnType<typeof settingsAt>>;

async function renderDailyGoal() {
  settings = await settingsAt();
  await renderApp(<GoalAndStreakScreen />, {
    shell: testShell({
      settings,
      userState: opened(userState),
      remoteSwitches: switchedTo(editionInEffect),
      composition: opened(composition),
    }),
  });
  await settle();
}

async function settle() {
  await act(async () => {
    await Promise.resolve();
  });
}

async function choose(segment: string) {
  await fireEvent.press(screen.getByRole('button', { name: `${strings.goalGroup}: ${segment}` }));
  await settle();
}

async function press(label: string) {
  await fireEvent.press(screen.getByLabelText(label));
  await settle();
}

const segment = (name: string) =>
  screen.getByRole('button', { name: `${strings.goalGroup}: ${name}` });

/** The XP log's goals as kept, read by a composition opened afresh over the user state. */
async function kept() {
  const { dailyGoal, weeklyGoal } = (await openOver(editionInEffect)).xpLog.state;
  return { day: dailyGoal?.goal, week: weeklyGoal?.goal };
}

// ADR 0244: «Ціль і серія» in the place of «Ціль дня».
describe('the screen «Ціль і серія»', () => {
  it('starts on «Без цілі», with no stepper', async () => {
    await renderDailyGoal();

    expect(segment(strings.per.none)).toBeSelected();
    expect(screen.queryByTestId('daily-goal-words')).not.toBeOnTheScreen();
    expect(screen.getByText(strings.noneLine)).toBeOnTheScreen();
  });

  it('sets a Daily Goal of the Edition’s 10 Words, then 5 more a step', async () => {
    await renderDailyGoal();

    await choose(strings.per.day);
    expect(screen.getByTestId('daily-goal-words-value')).toHaveTextContent('10');
    expect(await kept()).toEqual({ day: 10, week: undefined });

    await press(strings.more);
    expect(screen.getByText('15 нових слів щодня.')).toBeOnTheScreen();
    expect(await kept()).toEqual({ day: 15, week: undefined });
  });

  it('sets a Weekly Goal of five days of it, 10 more a step, and none again', async () => {
    await renderDailyGoal();

    await choose(strings.per.day);
    await choose(strings.per.week);
    expect(screen.getByText('50 нових слів за тиждень. Коли саме, вирішуєш ти.')).toBeOnTheScreen();
    expect(await kept()).toEqual({ day: undefined, week: 50 });

    await press(strings.fewer);
    expect(await kept()).toEqual({ day: undefined, week: 40 });

    await choose(strings.per.none);
    expect(segment(strings.per.none)).toBeSelected();
    expect(await kept()).toEqual({ day: undefined, week: undefined });
  });

  it('hides the Streak with «Показувати серію» off', async () => {
    await renderDailyGoal();

    await fireEvent(screen.getByTestId('daily-goal-show-streak'), 'valueChange', false);
    await settle();

    const { state } = settings;
    if (state.status !== 'ready') throw new Error('The settings are open in a test.');
    expect((await state.value.settings.read()).streakShown).toBe(false);
  });

  it('leads back to Settings while the Daily Goal is off in effect', async () => {
    editionInEffect = editionWith({ dailyGoal: false });
    composition = await openOver(editionInEffect);
    await renderDailyGoal();

    expect(screen.queryByTestId('daily-goal-screen')).not.toBeOnTheScreen();
  });
});
