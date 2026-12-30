import { afterEach, describe, expect, it, jest } from '@jest/globals';
import {
  openComposition,
  systemRandom,
  type Composition,
  type NotificationPermission,
  type PlannedNotification,
} from '@slovo/core';
import {
  createFakeNotificationScheduler,
  createMemoryContentPort,
  seedUserState,
} from '@slovo/core/testing';
import { Stack } from 'expo-router';
import { renderApp } from '../shell/test-app';
import { act, fireEvent, screen, within } from 'expo-router/testing-library';
import { Linking } from 'react-native';

import NotificationsScreen from '../app/settings/notifications';
import { editionStrings } from '../edition/edition';
import { editionAtLaunch as edition } from '../edition/edition-at-launch';
import type { ExactAlarm } from '../device/exact-alarm';
import { opened, switchedTo, testShell } from '../shell/test-support';

const strings = editionStrings.notifications;

/** Lets the Core's reads and writes and the renders after them finish. */
async function settle() {
  for (let turn = 0; turn < 10; turn += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

/** A scheduler that reports `permission`, grants a first ask, and counts the asks and the plans. */
function stubScheduler(permission: NotificationPermission) {
  const fake = createFakeNotificationScheduler({ permission });
  const asks = jest.fn(() => fake.askPermission());
  const plans = jest.fn((plan: readonly PlannedNotification[]) => fake.replacePlan(plan));
  return { scheduler: { ...fake, askPermission: asks, replacePlan: plans }, asks, plans };
}

/** Android 12+'s exact-alarm permission, `allowed` or not, which the test changes as the reader would. */
function fakeExactAlarm(allowed: boolean) {
  const listeners = new Set<() => void>();
  let current = allowed;
  const openSettings = jest.fn(() => Promise.resolve());
  const exactAlarm: ExactAlarm = {
    allowed: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    openSettings,
  };
  return {
    exactAlarm,
    openSettings,
    set: (changed: boolean) => {
      current = changed;
      for (const listener of listeners) listener();
    },
  };
}

/** Settings › Сповіщення as the app routes to it, over a composition whose scheduler reports `permission`. */
async function render(
  permission: NotificationPermission,
  exactAlarm?: ExactAlarm,
): Promise<{
  composition: Composition;
  asks: ReturnType<typeof stubScheduler>['asks'];
  plans: ReturnType<typeof stubScheduler>['plans'];
}> {
  const { scheduler, asks, plans } = stubScheduler(permission);
  const composition = await openComposition({
    content: createMemoryContentPort(),
    edition,
    userState: await seedUserState(),
    clock: { now: () => new Date('2026-10-27T09:00:00Z'), timeZone: () => 'Europe/Kyiv' },
    random: systemRandom,
    scheduling: {
      scheduler,
      ellipsis: '…',
      titles: ['{word}'],
      farewell: 'Farewell',
      streakWarning: 'Streak warning',
      goalNotMet: 'Goal not met',
      noWordToday: 'No word today',
    },
  });
  const shell = testShell({
    composition: opened(composition),
    remoteSwitches: switchedTo(edition),
    exactAlarm,
  });
  await renderApp(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      'settings/notifications': NotificationsScreen,
    },
    { shell, initialUrl: '/settings/notifications' },
  );
  await settle();
  return { composition, asks, plans };
}

afterEach(() => {
  // jest-expo's Linking is a mock already, so its calls outlive a restore.
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

describe('Settings › Сповіщення while the permission is not asked yet', () => {
  it('offers only the switch, with no sound switch while notifications are off', async () => {
    await render('not-asked');

    expect(screen.queryByTestId('notifications-denied')).toBeNull();
    expect(screen.getByRole('switch', { name: strings.title })).not.toBeChecked();
    expect(screen.queryByRole('switch', { name: strings.sound })).toBeNull();
    expect(screen.queryByTestId('notifications-enable')).toBeNull();
  });

  it('shows the switch off with no times, though the choice is on, and switching it on asks', async () => {
    const { composition, asks } = await render('not-asked');

    expect(composition.notifications.state.times.kind).toBe('on');
    const toggle = screen.getByRole('switch', { name: strings.title });
    expect(toggle).not.toBeChecked();
    expect(screen.queryByTestId('notifications-word')).toBeNull();

    await fireEvent(toggle, 'valueChange', true);
    await settle();

    expect(asks).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('switch', { name: strings.title })).toBeChecked();
    expect(screen.getByTestId('notifications-word')).toBeTruthy();
    expect(screen.getByRole('switch', { name: strings.sound })).toBeTruthy();
  });
});

describe('Settings › Сповіщення while iOS denies notifications', () => {
  it("says so, with a row that opens the app's iOS settings, and offers no ask", async () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    const { asks } = await render('denied');

    expect(screen.getByTestId('notifications-denied')).toBeTruthy();
    expect(screen.getByText(strings.denied.message)).toBeTruthy();
    expect(screen.queryByTestId('notifications-enable')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: strings.denied.openSettings }));
    await settle();

    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(asks).not.toHaveBeenCalled();
  });

  it("shows the switch off with no times, and switching it on opens the app's iOS settings, as iOS asks no more", async () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    await render('denied');

    const toggle = screen.getByRole('switch', { name: strings.title });
    expect(toggle).not.toBeChecked();
    expect(screen.queryByTestId('notifications-word')).toBeNull();

    await fireEvent(toggle, 'valueChange', true);
    await settle();

    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('switch', { name: strings.title })).not.toBeChecked();
  });
});

describe('Settings › Сповіщення while iOS allows notifications', () => {
  it('shows the switch on with the times, and switching it off asks nothing', async () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    const { asks } = await render('allowed');

    const toggle = screen.getByRole('switch', { name: strings.title });
    expect(toggle).toBeChecked();
    expect(screen.getByTestId('notifications-word')).toBeTruthy();

    await fireEvent(toggle, 'valueChange', false);
    await settle();

    expect(screen.getByRole('switch', { name: strings.title })).not.toBeChecked();
    expect(asks).not.toHaveBeenCalled();
    expect(openSettings).not.toHaveBeenCalled();
  });
});

describe('Settings › Сповіщення › «Точний час» on Android 12+ (#2888)', () => {
  const row = () => screen.queryByRole('button', { name: strings.exactTime.title });

  it('shows the row while notifications are on and the exact time is not allowed, and a tap opens the system page', async () => {
    const { exactAlarm, openSettings } = fakeExactAlarm(false);
    await render('allowed', exactAlarm);

    expect(screen.getByText(strings.exactTime.message)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('notifications-exact-time'));
    await settle();

    expect(openSettings).toHaveBeenCalledTimes(1);
  });

  it('shows no row once the exact time is allowed', async () => {
    await render('allowed', fakeExactAlarm(true).exactAlarm);

    expect(row()).toBeNull();
  });

  it('shows no row while notifications are off or not allowed', async () => {
    const { exactAlarm } = fakeExactAlarm(false);
    await render('allowed', exactAlarm);
    await fireEvent(screen.getByRole('switch', { name: strings.title }), 'valueChange', false);
    await settle();
    expect(row()).toBeNull();

    await screen.unmount();
    await render('denied', exactAlarm);
    expect(row()).toBeNull();
  });

  it('shows no row on an iPhone or an Android before 12, which have no such permission', async () => {
    await render('allowed');

    expect(row()).toBeNull();
    expect(screen.queryByTestId('notifications-exact-time')).toBeNull();
  });

  it('plans the notifications again once on the return with the exact time allowed, and the row goes', async () => {
    const { exactAlarm, set } = fakeExactAlarm(false);
    const { composition, plans } = await render('allowed', exactAlarm);
    const before = plans.mock.calls.length;
    const plan = plans.mock.calls.at(-1)?.[0];

    // The reader allows it on the system page and comes back: the app reports the return.
    await act(async () => {
      set(true);
      await composition.resume();
    });
    await settle();

    expect(row()).toBeNull();
    expect(plans).toHaveBeenCalledTimes(before + 1);
    // The device's plan is replaced whole, so no notification comes twice.
    expect(plans.mock.calls.at(-1)?.[0]).toEqual(plan);
  });

  // Android stops the app and cancels its exact alarms when the reader takes the
  // permission away, so the app only ever meets that as a new launch.
  it('plans the notifications on a launch with the exact time taken away, and shows the row', async () => {
    const { plans } = await render('allowed', fakeExactAlarm(false).exactAlarm);

    expect(plans).toHaveBeenCalledTimes(1);
    expect(plans.mock.calls[0]?.[0]).not.toHaveLength(0);
    expect(row()).toBeTruthy();
  });
});

describe('Notifications › its header (app pass 91)', () => {
  it('keeps the back header above the list, so it stays put under the status bar while the list scrolls', async () => {
    await render('allowed');

    expect(screen.getByRole('header', { name: strings.title })).toBeOnTheScreen();
    expect(
      within(screen.getByTestId('notifications-scroll')).queryByRole('header', {
        name: strings.title,
      }),
    ).toBeNull();
  });
});
