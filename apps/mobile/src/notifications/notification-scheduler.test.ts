import { linkSourceOf, type PlannedNotification } from '@slovo/core';
import type {
  NotificationChannelInput,
  NotificationRequestInput,
  NotificationResponse,
} from 'expo-notifications';
import { describe, expect, it, vi } from 'vitest';

import {
  createNotificationScheduler,
  dateOfTime,
  onNotificationTap,
  timeOfDay,
  type NotificationsModule,
} from './notification-scheduler';

type Status = 'granted' | 'denied' | 'undetermined';

/** A mocked `expo-notifications`: the permission it reports, and what asking turns it into. */
function mockNotifications({
  status = 'granted',
  answer = 'granted',
  canAskAgain = false,
  granted = status === 'granted',
  lastResponse = null,
}: {
  status?: Status;
  answer?: Status;
  canAskAgain?: boolean;
  granted?: boolean;
  lastResponse?: NotificationResponse | null;
} = {}) {
  const tapListeners: ((response: NotificationResponse) => void)[] = [];
  const stopListening = vi.fn();
  const module = {
    PermissionStatus: { GRANTED: 'granted', DENIED: 'denied', UNDETERMINED: 'undetermined' },
    SchedulableTriggerInputTypes: { CALENDAR: 'calendar', DATE: 'date' },
    AndroidImportance: { LOW: 2, DEFAULT: 3, HIGH: 4 },
    setNotificationChannelAsync: vi.fn((_id: string, _channel: NotificationChannelInput) =>
      Promise.resolve(null),
    ),
    getPermissionsAsync: vi.fn(() => Promise.resolve({ status, granted, canAskAgain })),
    requestPermissionsAsync: vi.fn(() =>
      Promise.resolve({ status: answer, granted: answer === 'granted', canAskAgain }),
    ),
    cancelAllScheduledNotificationsAsync: vi.fn(() => Promise.resolve()),
    scheduleNotificationAsync: vi.fn<(request: NotificationRequestInput) => Promise<string>>(() =>
      Promise.resolve('id'),
    ),
    getLastNotificationResponse: vi.fn(() => lastResponse),
    clearLastNotificationResponse: vi.fn(),
    addNotificationResponseReceivedListener: vi.fn(
      (listener: (response: NotificationResponse) => void) => {
        tapListeners.push(listener);
        return { remove: stopListening };
      },
    ),
  };
  return {
    module,
    notifications: module as unknown as NotificationsModule,
    stopListening,
    tap: (response: NotificationResponse) => {
      for (const listener of tapListeners) listener(response);
    },
  };
}

const native = { platform: 'ios', inExpoGo: false } as const;

const channels = {
  edition: 'Зі звуком SLOVO',
  system: 'Зі звуком телефона',
  silent: 'Без звуку',
};

const android = {
  platform: 'android',
  inExpoGo: false,
  editionSound: 'notification.wav',
  channels,
} as const;

const planned = (
  overrides: Partial<Pick<PlannedNotification, 'date' | 'time' | 'sound' | 'atOnce'>> = {},
): PlannedNotification => ({
  kind: 'word',
  editionId: 'uk',
  date: '2026-10-15',
  time: '09:00',
  title: 'кракелю́р',
  body: 'Сітка тріщин на фарбі.',
  wordId: 'w_00g2ap',
  sound: { file: 'notification.wav' },
  ...overrides,
});

/** The response iOS hands over when the reader taps a notification with this `data`. */
const tapOn = (data: Record<string, unknown>) =>
  ({ notification: { request: { content: { data } } } }) as unknown as NotificationResponse;

describe('the notification scheduler on expo-notifications', () => {
  it('schedules a plan as calendar triggers from local date parts, with no time zone', async () => {
    const { module, notifications } = mockNotifications();
    const scheduler = createNotificationScheduler(notifications, native);

    await scheduler.replacePlan([planned(), planned({ date: '2026-12-31', time: '19:45' })]);

    expect(module.scheduleNotificationAsync.mock.calls.map(([request]) => request)).toEqual([
      {
        identifier: '2026-10-15T09:00',
        content: {
          title: 'кракелю́р',
          body: 'Сітка тріщин на фарбі.',
          sound: 'notification.wav',
          data: { editionId: 'uk', kind: 'word', wordId: 'w_00g2ap' },
        },
        trigger: { type: 'calendar', year: 2026, month: 10, day: 15, hour: 9, minute: 0 },
      },
      {
        identifier: '2026-12-31T19:45',
        content: expect.anything() as unknown,
        trigger: { type: 'calendar', year: 2026, month: 12, day: 31, hour: 19, minute: 45 },
      },
    ]);
    for (const [{ trigger }] of module.scheduleNotificationAsync.mock.calls)
      expect(trigger).not.toHaveProperty('timezone');
  });

  it('delivers immediately what the plan brings at once, and leaves the others to their minute', async () => {
    const { module, notifications } = mockNotifications();

    // Both long gone: only the plan's word brings one at once.
    await createNotificationScheduler(notifications, native).replacePlan([
      planned({ date: '2020-10-15', time: '15:43', atOnce: true }),
      planned({ date: '2020-10-15', time: '15:44' }),
    ]);

    expect(module.scheduleNotificationAsync.mock.calls.map(([{ trigger }]) => trigger)).toEqual([
      null,
      { type: 'calendar', year: 2020, month: 10, day: 15, hour: 15, minute: 44 },
    ]);
  });

  it('schedules a Word and the evening Reminder at the same time as two notifications', async () => {
    const { module, notifications } = mockNotifications();
    const scheduler = createNotificationScheduler(notifications, native);

    await scheduler.replacePlan([
      planned({ time: '20:30' }),
      {
        kind: 'evening',
        editionId: 'uk',
        date: '2026-10-15',
        time: '20:30',
        message: 'goalNotMet',
        body: 'Ціль ще не виконана',
        sound: 'system',
      },
    ]);

    expect(
      module.scheduleNotificationAsync.mock.calls.map(([request]) => request.identifier),
    ).toEqual(['2026-10-15T20:30', '2026-10-15T20:30-evening']);
  });

  it('schedules the farewell with no title and no Word', async () => {
    const { module, notifications } = mockNotifications();
    const scheduler = createNotificationScheduler(notifications, native);
    await scheduler.replacePlan([
      {
        kind: 'farewell',
        editionId: 'uk',
        date: '2026-10-28',
        time: '19:00',
        body: 'До зустрічі',
        sound: { file: 'notification.wav' },
      },
    ]);

    expect(module.scheduleNotificationAsync.mock.calls[0]?.[0].content).toEqual({
      title: '',
      body: 'До зустрічі',
      sound: 'notification.wav',
      data: { editionId: 'uk', kind: 'farewell' },
    });
  });

  it('schedules an Own Word with its title, and its id for the tap', async () => {
    const { module, notifications } = mockNotifications();
    const scheduler = createNotificationScheduler(notifications, native);
    await scheduler.replacePlan([
      {
        kind: 'ownWord',
        editionId: 'uk',
        date: '2026-10-28',
        time: '09:00',
        title: 'накастлик',
        body: 'Тумбочка біля ліжка.',
        ownWordId: 'own-abc',
        sound: 'silent',
      },
    ]);

    expect(module.scheduleNotificationAsync.mock.calls[0]?.[0].content).toEqual({
      title: 'накастлик',
      body: 'Тумбочка біля ліжка.',
      sound: false,
      data: { editionId: 'uk', kind: 'ownWord', ownWordId: 'own-abc' },
    });
  });

  it('cancels the old plan before it schedules the new one', async () => {
    const { module, notifications } = mockNotifications();
    const scheduler = createNotificationScheduler(notifications, native);

    await scheduler.replacePlan([planned()]);
    await scheduler.replacePlan([]);

    expect(module.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(2);
    expect(module.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
    expect(module.cancelAllScheduledNotificationsAsync.mock.invocationCallOrder[0]).toBeLessThan(
      module.scheduleNotificationAsync.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('replaces one plan at a time, so a plan asked while the last is scheduled cancels all of it', async () => {
    const { module, notifications } = mockNotifications();
    const told: string[] = [];
    module.cancelAllScheduledNotificationsAsync.mockImplementation(async () => {
      told.push('cancel');
      await Promise.resolve();
    });
    module.scheduleNotificationAsync.mockImplementation(async (request) => {
      await Promise.resolve();
      told.push(`schedule ${String(request.identifier)}`);
      return 'id';
    });
    const scheduler = createNotificationScheduler(notifications, native);

    await Promise.all([
      scheduler.replacePlan([planned({ time: '09:00' })]),
      scheduler.replacePlan([planned({ time: '10:00' })]),
    ]);

    expect(told).toEqual([
      'cancel',
      'schedule 2026-10-15T09:00',
      'cancel',
      'schedule 2026-10-15T10:00',
    ]);
  });

  it('switches off at once after a plan that brought a notification at once', async () => {
    vi.useFakeTimers();
    try {
      const { module, notifications } = mockNotifications();
      const scheduler = createNotificationScheduler(notifications, native);

      await scheduler.replacePlan([planned({ atOnce: true }), planned({ time: '10:00' })]);
      // No timer runs here, so a wait would never end.
      await scheduler.replacePlan([]);

      expect(module.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(2);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('replaces the next plan after one that failed', async () => {
    const { module, notifications } = mockNotifications();
    module.cancelAllScheduledNotificationsAsync.mockRejectedValueOnce(new Error('denied'));
    const scheduler = createNotificationScheduler(notifications, native);

    await expect(scheduler.replacePlan([planned()])).rejects.toThrow('denied');
    await scheduler.replacePlan([planned({ time: '10:00' })]);

    expect(module.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
  });

  it("plays the Edition's sound, the system sound, or none in a native build", async () => {
    const { module, notifications } = mockNotifications();
    const scheduler = createNotificationScheduler(notifications, native);

    await scheduler.replacePlan([
      planned({ time: '09:00', sound: { file: 'notification.wav' } }),
      planned({ time: '13:00', sound: 'system' }),
      planned({ time: '19:00', sound: 'silent' }),
    ]);

    expect(
      module.scheduleNotificationAsync.mock.calls.map(([{ content }]) => content.sound),
    ).toEqual(['notification.wav', 'default', false]);
  });

  it("asks for the system sound where the Edition's file is not in the app, Expo Go", async () => {
    const { module, notifications } = mockNotifications();
    const scheduler = createNotificationScheduler(notifications, {
      platform: 'ios',
      inExpoGo: true,
    });

    await scheduler.replacePlan([
      planned({ time: '09:00', sound: { file: 'notification.wav' } }),
      planned({ time: '13:00', sound: 'system' }),
      planned({ time: '19:00', sound: 'silent' }),
    ]);

    expect(
      module.scheduleNotificationAsync.mock.calls.map(([{ content }]) => content.sound),
    ).toEqual(['default', 'default', false]);
  });

  it('reports the permission as allowed, denied or not asked yet', async () => {
    const report = (status: Status) =>
      createNotificationScheduler(mockNotifications({ status }).notifications, native).permission();

    expect(await report('granted')).toBe('allowed');
    expect(await report('denied')).toBe('denied');
    expect(await report('undetermined')).toBe('not-asked');
  });

  it('asks for the permission only when it is not asked yet', async () => {
    const notAsked = mockNotifications({ status: 'undetermined', answer: 'denied' });
    const denied = mockNotifications({ status: 'denied' });

    expect(await createNotificationScheduler(notAsked.notifications, native).askPermission()).toBe(
      'denied',
    );
    expect(notAsked.module.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(await createNotificationScheduler(denied.notifications, native).askPermission()).toBe(
      'denied',
    );
    expect(denied.module.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('asks on Android 13 and later, where a permission never asked for reads as denied', async () => {
    const { module, notifications } = mockNotifications({
      status: 'denied',
      canAskAgain: true,
      answer: 'granted',
    });
    const scheduler = createNotificationScheduler(notifications, android);

    expect(await scheduler.permission()).toBe('not-asked');
    expect(await scheduler.askPermission()).toBe('allowed');
    expect(module.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('answers denied once the reader refuses on Android, though it may ask again', async () => {
    const { notifications } = mockNotifications({
      status: 'denied',
      canAskAgain: true,
      answer: 'denied',
    });

    expect(await createNotificationScheduler(notifications, android).askPermission()).toBe(
      'denied',
    );
  });

  it('reports denied on Android when only the phone’s settings can allow it', async () => {
    const report = (granted: boolean, canAskAgain: boolean) =>
      createNotificationScheduler(
        mockNotifications({ status: 'denied', granted, canAskAgain }).notifications,
        android,
      ).permission();

    // Refused for good, and allowed but switched off in the phone's settings.
    expect(await report(false, false)).toBe('denied');
    expect(await report(true, true)).toBe('denied');
  });

  it('without the module reports not asked yet, asks nothing and schedules nothing', async () => {
    const scheduler = createNotificationScheduler(undefined, native);

    expect(await scheduler.permission()).toBe('not-asked');
    expect(await scheduler.askPermission()).toBe('not-asked');
    await expect(scheduler.replacePlan([planned()])).resolves.toBeUndefined();
  });
});

describe('the notification scheduler on Android', () => {
  it('schedules a plan as date triggers at the local time, each on the channel of its sound', async () => {
    const { module, notifications } = mockNotifications();
    const scheduler = createNotificationScheduler(notifications, android);

    await scheduler.replacePlan([
      planned({ date: '2026-10-15', time: '09:00', sound: { file: 'notification.wav' } }),
      planned({ date: '2026-12-31', time: '19:45', sound: 'system' }),
      planned({ date: '2027-01-01', time: '07:05', sound: 'silent' }),
    ]);

    expect(module.scheduleNotificationAsync.mock.calls.map(([{ trigger }]) => trigger)).toEqual([
      { type: 'date', date: new Date(2026, 9, 15, 9, 0), channelId: 'edition-sound' },
      { type: 'date', date: new Date(2026, 11, 31, 19, 45), channelId: 'system-sound' },
      { type: 'date', date: new Date(2027, 0, 1, 7, 5), channelId: 'silent' },
    ]);
  });

  it('delivers what the plan brings at once immediately, on the channel of its sound', async () => {
    const { module, notifications } = mockNotifications();

    await createNotificationScheduler(notifications, android).replacePlan([
      planned({ date: '2020-10-15', atOnce: true, sound: 'silent' }),
    ]);

    expect(module.scheduleNotificationAsync.mock.calls.map(([{ trigger }]) => trigger)).toEqual([
      { channelId: 'silent' },
    ]);
  });

  it("creates one channel per sound, named from the Edition's strings, each shown at the top of the screen, before it asks for permission", async () => {
    const { module, notifications } = mockNotifications({ status: 'undetermined' });
    const scheduler = createNotificationScheduler(notifications, android);

    await scheduler.askPermission();

    expect(module.setNotificationChannelAsync.mock.calls).toEqual([
      ['edition-sound', { name: channels.edition, importance: 4, sound: 'notification.wav' }],
      ['system-sound', { name: channels.system, importance: 4 }],
      ['silent', { name: channels.silent, importance: 4, sound: null }],
    ]);
    const [created] = module.setNotificationChannelAsync.mock.invocationCallOrder;
    const [asked] = module.requestPermissionsAsync.mock.invocationCallOrder;
    expect(created).toBeLessThan(asked ?? 0);
  });

  it('creates the channels before the first plan, once', async () => {
    const { module, notifications } = mockNotifications();
    const scheduler = createNotificationScheduler(notifications, android);

    await scheduler.replacePlan([planned()]);
    await scheduler.replacePlan([planned()]);

    expect(module.setNotificationChannelAsync).toHaveBeenCalledTimes(3);
    const created = module.setNotificationChannelAsync.mock.invocationCallOrder.at(-1) ?? 0;
    const [scheduled] = module.scheduleNotificationAsync.mock.invocationCallOrder;
    expect(created).toBeLessThan(scheduled ?? 0);
  });

  it("puts the Edition's sound on the system channel where the file is not in the app", async () => {
    const expoGo = mockNotifications();
    const withoutSound = mockNotifications();

    await createNotificationScheduler(expoGo.notifications, {
      ...android,
      inExpoGo: true,
    }).replacePlan([planned({ sound: { file: 'notification.wav' } })]);
    await createNotificationScheduler(withoutSound.notifications, {
      ...android,
      editionSound: undefined,
    }).replacePlan([planned({ sound: 'system' })]);

    for (const { module } of [expoGo, withoutSound]) {
      expect(module.setNotificationChannelAsync.mock.calls.map(([id]) => id)).toEqual([
        'system-sound',
        'silent',
      ]);
      expect(module.scheduleNotificationAsync.mock.calls[0]?.[0].trigger).toMatchObject({
        channelId: 'system-sound',
      });
    }
  });

  it('creates no channel on iOS and keeps its calendar triggers', async () => {
    const { module, notifications } = mockNotifications({ status: 'undetermined' });
    const scheduler = createNotificationScheduler(notifications, native);

    await scheduler.askPermission();
    await scheduler.replacePlan([planned()]);

    expect(module.setNotificationChannelAsync).not.toHaveBeenCalled();
    expect(module.scheduleNotificationAsync.mock.calls[0]?.[0].trigger).toEqual({
      type: 'calendar',
      year: 2026,
      month: 10,
      day: 15,
      hour: 9,
      minute: 0,
    });
  });
});

describe('the time the picker works with', () => {
  it('reads a picked date as the local time «HH:MM», with a leading zero', () => {
    expect(timeOfDay(new Date(2026, 9, 14, 7, 5))).toBe('07:05');
    expect(timeOfDay(new Date(2026, 9, 14, 21, 30))).toBe('21:30');
    expect(timeOfDay(new Date(2026, 9, 14, 0, 0))).toBe('00:00');
  });

  it('shows a time on the given day, at the same local time', () => {
    const day = new Date(2026, 9, 14, 15, 42, 11);

    expect(timeOfDay(dateOfTime('06:15', day))).toBe('06:15');
    expect(dateOfTime('06:15', day).getDate()).toBe(14);
  });
});

describe('a tap on a notification', () => {
  /** The search params the Entry route reads from a link. */
  const paramsOf = (link: string) =>
    Object.fromEntries(new URL(link, 'slovo-uk://app').searchParams);

  it("opens its Word's Entry link, which reads as from a notification", () => {
    const { notifications, tap } = mockNotifications();
    const open = vi.fn<(link: string) => void>();

    onNotificationTap(notifications, 'uk', open);
    tap(tapOn({ editionId: 'uk', wordId: 'w_00g2ap' }));

    const [[link]] = open.mock.calls as [[string]];
    expect(link).toBe('/entry/w_00g2ap?from=notification');
    expect(linkSourceOf(paramsOf(link))).toBe('notification');
  });

  it('opens the Word of each tap while the app runs, and stops when told', () => {
    const { module, notifications, stopListening, tap } = mockNotifications();
    const open = vi.fn();

    const stop = onNotificationTap(notifications, 'uk', open);
    tap(tapOn({ editionId: 'uk', wordId: 'w_00g2ap' }));
    tap(tapOn({}));

    expect(open.mock.calls).toEqual([['/entry/w_00g2ap?from=notification']]);
    // So listening again, as after a remount, doesn't open the same Word twice.
    expect(module.clearLastNotificationResponse).toHaveBeenCalled();
    stop();
    expect(stopListening).toHaveBeenCalled();
  });

  it('opens the Word of the tap that launched the app, once', () => {
    const { module, notifications } = mockNotifications({
      lastResponse: tapOn({ editionId: 'uk', wordId: 'w_00g2ap' }),
    });
    const open = vi.fn();

    onNotificationTap(notifications, 'uk', open);

    expect(open.mock.calls).toEqual([['/entry/w_00g2ap?from=notification']]);
    expect(module.clearLastNotificationResponse).toHaveBeenCalled();
  });

  it("opens no Word of another Edition's notification, and the app opens as it is", () => {
    const { module, notifications, tap } = mockNotifications({
      lastResponse: tapOn({ editionId: 'en', wordId: 'w_00g2ap' }),
    });
    const open = vi.fn();

    onNotificationTap(notifications, 'uk', open);
    tap(tapOn({ editionId: 'en', wordId: 'w_00g2aq' }));
    tap(tapOn({ editionId: 'uk', wordId: 'w_00g2ar' }));

    expect(open.mock.calls).toEqual([['/entry/w_00g2ar?from=notification']]);
    expect(module.clearLastNotificationResponse).toHaveBeenCalled();
  });

  it('opens the Word of a notification planned before notifications carried an Edition', () => {
    const { notifications, tap } = mockNotifications();
    const open = vi.fn();

    onNotificationTap(notifications, 'uk', open);
    tap(tapOn({ wordId: 'w_00g2ap' }));

    expect(open.mock.calls).toEqual([['/entry/w_00g2ap?from=notification']]);
  });

  it('reports the kind of each tapped notification of the active Edition', () => {
    const { notifications, tap } = mockNotifications({
      lastResponse: tapOn({ editionId: 'uk', kind: 'evening' }),
    });
    const opened = vi.fn();

    onNotificationTap(notifications, 'uk', vi.fn(), opened);
    tap(tapOn({ editionId: 'uk', kind: 'word', wordId: 'w_00g2ap' }));
    tap(tapOn({ editionId: 'en', kind: 'farewell' }));
    // Planned before notifications carried their kind: a Word's, or else the farewell.
    tap(tapOn({ editionId: 'uk', wordId: 'w_00g2aq' }));
    tap(tapOn({ editionId: 'uk' }));

    expect(opened.mock.calls).toEqual([['evening'], ['word'], ['word'], ['farewell']]);
  });

  it("opens an Own Word's screen from its notification", () => {
    const { notifications, tap } = mockNotifications();
    const open = vi.fn();
    const opened = vi.fn();

    onNotificationTap(notifications, 'uk', open, opened);
    tap(tapOn({ editionId: 'uk', kind: 'ownWord', ownWordId: 'own-abc' }));

    expect(open.mock.calls).toEqual([['/own-word/own-abc']]);
    expect(opened.mock.calls).toEqual([['ownWord']]);
  });

  it('listens to nothing without the module', () => {
    const open = vi.fn();

    const stop = onNotificationTap(undefined, 'uk', open);
    stop();

    expect(open).not.toHaveBeenCalled();
  });
});
