import { afterEach, describe, expect, it, jest } from '@jest/globals';
import {
  openComposition,
  systemRandom,
  type Composition,
  type NotificationPermission,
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

/** A scheduler that reports `permission`, grants a first ask, and counts the asks. */
function stubScheduler(permission: NotificationPermission) {
  const fake = createFakeNotificationScheduler({ permission });
  const asks = jest.fn(() => fake.askPermission());
  return { scheduler: { ...fake, askPermission: asks }, asks };
}

/** Settings › Сповіщення as the app routes to it, over a composition whose scheduler reports `permission`. */
async function render(permission: NotificationPermission): Promise<{
  composition: Composition;
  asks: ReturnType<typeof stubScheduler>['asks'];
}> {
  const { scheduler, asks } = stubScheduler(permission);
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
    },
  });
  const shell = testShell({
    composition: opened(composition),
    remoteSwitches: switchedTo(edition),
  });
  await renderApp(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      'settings/notifications': NotificationsScreen,
    },
    { shell, initialUrl: '/settings/notifications' },
  );
  await settle();
  return { composition, asks };
}

afterEach(() => {
  // jest-expo's Linking is a mock already, so its calls outlive a restore.
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

describe('Settings › Сповіщення while the permission is not asked yet', () => {
  it('offers «Увімкнути сповіщення», which asks once, and a grant takes the offer away', async () => {
    const { composition, asks } = await render('not-asked');

    expect(screen.queryByTestId('notifications-denied')).toBeNull();
    const enable = screen.getByRole('button', { name: strings.enable });

    await fireEvent.press(enable);
    await settle();

    expect(asks).toHaveBeenCalledTimes(1);
    expect(composition.notifications.state.permission).toBe('allowed');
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
