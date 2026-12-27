import { linkSourceOf, type PlannedNotification } from '@slovo/core';
import type { NotificationRequestInput, NotificationResponse } from 'expo-notifications';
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
  lastResponse = null,
}: { status?: Status; answer?: Status; lastResponse?: NotificationResponse | null } = {}) {
  const permission = (value: Status) => ({ status: value, granted: value === 'granted' });
  const tapListeners: ((response: NotificationResponse) => void)[] = [];
  const stopListening = vi.fn();
  const module = {
    PermissionStatus: { GRANTED: 'granted', DENIED: 'denied', UNDETERMINED: 'undetermined' },
    SchedulableTriggerInputTypes: { CALENDAR: 'calendar', TIME_INTERVAL: 'timeInterval' },
    getPermissionsAsync: vi.fn(() => Promise.resolve(permission(status))),
    requestPermissionsAsync: vi.fn(() => Promise.resolve(permission(answer))),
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

/** Before every notification the tests plan. */
const now = () => new Date(2026, 9, 1, 8, 0);

const wait = () => Promise.resolve();

const native = { inExpoGo: false, now, wait };

const planned = (
  overrides: Partial<Pick<PlannedNotification, 'date' | 'time' | 'sound'>> = {},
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

  it('brings at once a notification whose minute has just started, which a calendar trigger would miss', async () => {
    /** The trigger of a notification of 15:43 scheduled at the time. */
    const triggerAt = async (hour: number, minute: number, second: number) => {
      const { module, notifications } = mockNotifications();
      await createNotificationScheduler(notifications, {
        ...native,
        now: () => new Date(2026, 9, 15, hour, minute, second, 500),
      }).replacePlan([planned({ time: '15:43' })]);
      return module.scheduleNotificationAsync.mock.calls[0]?.[0].trigger;
    };
    const atOnce = { type: 'timeInterval', seconds: 1 };
    const calendar = { type: 'calendar', year: 2026, month: 10, day: 15, hour: 15, minute: 43 };

    expect(await triggerAt(15, 42, 58)).toEqual(calendar);
    // Too close to its minute: the call may reach iOS past it.
    expect(await triggerAt(15, 42, 59)).toEqual(atOnce);
    expect(await triggerAt(15, 43, 5)).toEqual(atOnce);
    expect(await triggerAt(15, 44, 1)).toEqual(atOnce);
    // The reader took their time to answer iOS in the onboarding.
    expect(await triggerAt(16, 13, 0)).toEqual(atOnce);
    // A plan the app slept through brings nothing hours late.
    expect(await triggerAt(17, 0, 0)).toEqual(calendar);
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

  it('cancels a notification that comes at once only after it came, though a plan is asked before', async () => {
    const { module, notifications } = mockNotifications();
    const waits: { ms: number; end: () => void }[] = [];
    const scheduler = createNotificationScheduler(notifications, {
      ...native,
      now: () => new Date(2026, 9, 15, 15, 43, 5),
      wait: (ms) =>
        new Promise((resolve) => {
          waits.push({ ms, end: resolve });
        }),
    });

    await scheduler.replacePlan([planned({ time: '15:43' })]);
    const next = scheduler.replacePlan([planned({ date: '2026-10-16', time: '15:43' })]);
    for (let turn = 0; turn < 50; turn += 1) await Promise.resolve();

    expect(module.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(1);
    expect(waits.map(({ ms }) => ms > 1000)).toEqual([true]);

    waits[0]?.end();
    await next;
    expect(module.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(2);
    // A plan with nothing at once holds back no other.
    expect(waits).toHaveLength(1);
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
    const scheduler = createNotificationScheduler(notifications, { inExpoGo: true, now, wait });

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

  it('without the module reports not asked yet, asks nothing and schedules nothing', async () => {
    const scheduler = createNotificationScheduler(undefined, native);

    expect(await scheduler.permission()).toBe('not-asked');
    expect(await scheduler.askPermission()).toBe('not-asked');
    await expect(scheduler.replacePlan([planned()])).resolves.toBeUndefined();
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

    expect(open.mock.calls).toEqual([['/saved/own-words/own-abc']]);
    expect(opened.mock.calls).toEqual([['ownWord']]);
  });

  it('listens to nothing without the module', () => {
    const open = vi.fn();

    const stop = onNotificationTap(undefined, 'uk', open);
    stop();

    expect(open).not.toHaveBeenCalled();
  });
});
