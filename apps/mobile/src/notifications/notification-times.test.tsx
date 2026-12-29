import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { openComposition, systemRandom, type Composition } from '@slovo/core';
import {
  createFakeNotificationScheduler,
  createMemoryContentPort,
  seedUserState,
  loadEdition,
} from '@slovo/core/testing';
import { EditionProvider } from '@slovo/ui';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderInGestureRoot } from '../shell/test-render';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { activeEditionFiles, edition, editionStrings } from '../edition/edition';
import { NotificationTimes } from './notification-times';

const { config } = activeEditionFiles;

const strings = editionStrings.notifications;

/** The UA Edition as its config file gives it. */
const mockEdition = loadEdition(config);

/** The composition the times read, opened afresh for each test. */
let mockComposition: Composition;

jest.mock('../composition', () => ({ useComposition: () => mockComposition }));
// The installed binary has the time picker; a plain view stands in for its native one.
jest.mock('../device/device-native-modules', () => ({
  nativeModules: {
    has: () => true,
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    load: () => (require('react-native') as typeof import('react-native')).View,
  },
}));
// The picker starts at the row's time, or at the device's for a row with none.
jest.mock('../device/device-clock', () => ({
  deviceClock: { now: () => new Date(2026, 9, 27, 9, 0), timeZone: () => 'Europe/Kyiv' },
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

/** Lets the notifications' writes and the renders after them finish. */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** Opens the picker from the row of `slot`, turns it to `time` and keeps it. */
async function pickTime(slot: 'word' | 'last' | 'reminder', time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  await fireEvent.press(screen.getByTestId(`notifications-${slot}`));
  await fireEvent(
    screen.getByTestId('time-picker'),
    'valueChange',
    {},
    new Date(2026, 9, 27, hours, minutes),
  );
  await fireEvent.press(screen.getByTestId('time-picker-done'));
  await settle();
}

/** Taps `name` and lets the change finish. */
async function tap(name: string) {
  await fireEvent.press(screen.getByRole('button', { name }));
  await settle();
}

beforeEach(async () => {
  mockComposition = await openComposition({
    content: createMemoryContentPort({}),
    edition: mockEdition,
    userState: await seedUserState(),
    clock: { now: () => new Date('2026-10-27T09:00:00Z'), timeZone: () => 'Europe/Kyiv' },
    random: systemRandom,
    // iOS allows notifications, so the switch shows the reader's choice.
    scheduling: {
      scheduler: createFakeNotificationScheduler({ permission: 'allowed' }),
      ellipsis: '…',
      titles: ['{word}'],
      farewell: 'Farewell',
      streakWarning: 'Streak warning',
      goalNotMet: 'Goal not met',
      noWordToday: 'No word today',
    },
  });
  await renderInGestureRoot(
    <SafeAreaProvider initialMetrics={metrics}>
      <EditionProvider edition={edition} strings={editionStrings}>
        <NotificationTimes />
      </EditionProvider>
    </SafeAreaProvider>,
  );
});

// ADR 0243: the notifications on one screen, under the switch on top.
describe('the notifications screen', () => {
  it('shows the switch on, one a day at 09:00, every day, new Words and the Reminder at 19:00', () => {
    expect(screen.getByRole('switch', { name: strings.title })).toBeChecked();
    expect(screen.getByTestId('notifications-count-value')).toHaveTextContent('1');
    expect(screen.getByTestId('notifications-word')).toHaveTextContent(`${strings.when.time}09:00`);
    expect(screen.queryByTestId('notifications-last')).toBeNull();
    expect(screen.queryByTestId('notifications-times')).toBeNull();
    for (const name of strings.days.names) {
      expect(screen.getByRole('button', { name })).toBeSelected();
    }
    expect(screen.getByRole('button', { name: strings.sources.new })).toBeSelected();
    expect(screen.getByRole('button', { name: strings.sources.favorite })).not.toBeSelected();
    expect(screen.getByRole('switch', { name: strings.streak.reminder })).toBeChecked();
    expect(screen.getByTestId('notifications-reminder')).toHaveTextContent(
      `${strings.streak.time}19:00`,
    );
  });

  it('hides the cards once switched off, and brings them back once on', async () => {
    await fireEvent(screen.getByRole('switch', { name: strings.title }), 'valueChange', false);
    await settle();

    expect(mockComposition.notifications.state.times).toEqual({ kind: 'off' });
    expect(screen.queryByTestId('notifications-word')).toBeNull();
    expect(screen.queryByTestId('notifications-days')).toBeNull();

    await fireEvent(screen.getByRole('switch', { name: strings.title }), 'valueChange', true);
    await settle();

    expect(screen.getByTestId('notifications-word')).toHaveTextContent(`${strings.when.time}09:00`);
  });

  it('shows the first and the last time and every time between once more than one come a day', async () => {
    await tap(strings.count.more);
    await tap(strings.count.more);

    expect(mockComposition.notifications.state.schedule.count).toBe(3);
    expect(screen.getByTestId('notifications-word')).toHaveTextContent(
      `${strings.when.first}09:00`,
    );
    expect(screen.getByTestId('notifications-last')).toHaveTextContent(`${strings.when.last}20:30`);
    expect(screen.getByTestId('notifications-times')).toHaveTextContent(
      'Прийдуть: 09:00, 14:45 і 20:30.',
    );

    await pickTime('last', '21:00');
    expect(screen.getByTestId('notifications-times')).toHaveTextContent(
      'Прийдуть: 09:00, 15:00 і 21:00.',
    );
  });

  it('keeps a time picked for the first Word', async () => {
    await pickTime('word', '07:30');

    expect(mockComposition.notifications.state.times).toEqual({
      kind: 'on',
      word: '07:30',
      reminder: '19:00',
    });
    expect(screen.getByTestId('notifications-word')).toHaveTextContent(`${strings.when.time}07:30`);
  });

  it('says why a Reminder at or before the first Word is refused, until a time is kept', async () => {
    expect(screen.queryByTestId('notifications-streak-hint')).toBeNull();

    await pickTime('reminder', '08:00');

    expect(screen.getByTestId('notifications-streak-hint')).toHaveTextContent(strings.orderHint);
    expect(screen.getByTestId('notifications-reminder')).toHaveTextContent(
      `${strings.streak.time}19:00`,
    );

    await pickTime('reminder', '21:00');

    expect(screen.queryByTestId('notifications-streak-hint')).toBeNull();
    expect(screen.getByTestId('notifications-reminder')).toHaveTextContent(
      `${strings.streak.time}21:00`,
    );
  });

  it('switches days off, and keeps the last day on with a line that says so', async () => {
    const [monday = '', ...others] = strings.days.names;
    for (const name of others) await tap(name);

    expect(mockComposition.notifications.state.schedule.days).toEqual([1]);
    await tap(monday);

    expect(screen.getByRole('button', { name: monday })).toBeSelected();
    expect(screen.getByTestId('notifications-days-hint')).toHaveTextContent(strings.days.keepOne);
  });

  it('switches the Word sources, and keeps the last one on with a line that says so', async () => {
    await tap(strings.sources.favorite);
    await tap(strings.sources.new);

    expect(mockComposition.notifications.state.schedule.sources).toEqual(['favorite']);
    await tap(strings.sources.favorite);

    expect(screen.getByRole('button', { name: strings.sources.favorite })).toBeSelected();
    expect(screen.getByTestId('notifications-sources-hint')).toHaveTextContent(
      strings.sources.keepOne,
    );
  });

  it('says why the Reminder stays off after a Word at 23:59', async () => {
    await act(() => mockComposition.notifications.chooseOnboardingTime('23:59'));
    await settle();
    const reminder = screen.getByRole('switch', { name: strings.streak.reminder });

    await fireEvent(reminder, 'valueChange', true);
    await settle();

    expect(screen.getByTestId('notifications-streak-hint')).toHaveTextContent(strings.orderHint);
    expect(mockComposition.notifications.state.times).toMatchObject({ reminder: undefined });
  });

  it('says when the Reminder comes: by the Daily Goal, or by a day with no word without one', async () => {
    const shows = (line: string, not: string) => {
      // The row hides its texts from VoiceOver, whose switch reads the line as its hint.
      expect(screen.getByText(line, { includeHiddenElements: true })).toBeOnTheScreen();
      expect(screen.queryByText(not, { includeHiddenElements: true })).toBeNull();
      expect(screen.getByTestId('notifications-reminder-on')).toHaveProp('accessibilityHint', line);
    };
    const withGoal = 'Увечері, якщо ціль дня ще не виконана';
    const withoutGoal = 'Увечері, якщо сьогодні ще не було слова';
    shows(withoutGoal, withGoal);

    await act(() => mockComposition.xpLog.setDailyGoal(10));
    shows(withGoal, withoutGoal);

    await act(() => mockComposition.xpLog.setWeeklyGoal(50));
    shows(withoutGoal, withGoal);

    await act(() => mockComposition.xpLog.setDailyGoal(10));
    shows(withGoal, withoutGoal);

    await act(() => mockComposition.xpLog.setDailyGoal(null));
    shows(withoutGoal, withGoal);
  });

  it("hides the Reminder's time once the Reminder is off", async () => {
    await fireEvent(
      screen.getByRole('switch', { name: strings.streak.reminder }),
      'valueChange',
      false,
    );
    await settle();

    expect(screen.queryByTestId('notifications-reminder')).toBeNull();
    expect(mockComposition.notifications.state.times).toMatchObject({ reminder: undefined });
  });

  it('closes the picker on «Скасувати» and keeps no time', async () => {
    const before = mockComposition.notifications.state.times;
    await fireEvent.press(screen.getByTestId('notifications-word'));

    await fireEvent.press(screen.getByRole('button', { name: strings.cancel }));
    // The sheet slides away before it unmounts.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 500));
    });

    expect(screen.queryByTestId('time-picker-done')).toBeNull();
    expect(mockComposition.notifications.state.times).toBe(before);
  });
});
