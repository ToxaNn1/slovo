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

/** The UA Edition as its config file gives it. */
const mockEdition = loadEdition(config);

/** The composition the times read, opened afresh for each test. */
let mockComposition: Composition;

jest.mock('../composition', () => ({ useComposition: () => mockComposition }));
/** The opens of Android's time picker module, faked; each one's `onChange` answers it. */
const mockOpened: {
  value: Date;
  is24Hour?: boolean;
  onValueChange?: (event: object, date: Date) => void;
  onDismiss?: () => void;
}[] = [];
// Ticket #2841: on Android the binary's time picker is the system's clock dialog.
jest.mock('../device/device-platform', () => ({ devicePlatform: 'android' }));
jest.mock('../device/device-native-modules', () => ({
  nativeModules: {
    has: () => true,
    load: () => ({
      open: (args: (typeof mockOpened)[number]) => mockOpened.push(args),
      dismiss: () => Promise.resolve(true),
    }),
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

beforeEach(async () => {
  mockOpened.length = 0;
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
      noWordToday: 'No word today',
      farewell: 'Farewell',
      streakWarning: 'Streak warning',
      goalNotMet: 'Goal not met',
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

describe('the Notification times on Android', () => {
  it('open the clock dialog in the 24-hour form at the row’s time, and keep the time set', async () => {
    await fireEvent.press(screen.getByTestId('notifications-word'));

    expect(mockOpened).toHaveLength(1);
    const [opened] = mockOpened;
    expect(opened?.is24Hour).toBe(true);
    expect([opened?.value.getHours(), opened?.value.getMinutes()]).toEqual([9, 0]);
    expect(screen.queryByTestId('time-picker-sheet')).toBeNull();

    await act(() => {
      opened?.onValueChange?.({}, new Date(2026, 9, 27, 7, 30));
    });
    await settle();
    expect(mockComposition.notifications.state.times).toEqual({
      kind: 'on',
      word: '07:30',
      reminder: '19:00',
    });
  });

  it('keep no time when the dialog is dismissed, and open it again on the next tap', async () => {
    const before = mockComposition.notifications.state.times;
    await fireEvent.press(screen.getByTestId('notifications-reminder'));
    await act(() => {
      mockOpened[0]?.onDismiss?.();
    });
    await settle();
    expect(mockComposition.notifications.state.times).toBe(before);

    await fireEvent.press(screen.getByTestId('notifications-reminder'));
    expect(mockOpened).toHaveLength(2);
  });
});
