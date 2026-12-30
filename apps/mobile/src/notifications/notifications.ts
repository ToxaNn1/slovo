import type {
  NotificationChoiceRefusal,
  NotificationSlot,
  NotificationsState,
  NotificationTimeRefusal,
  Weekday,
  WordSource,
} from '@slovo/core';
import { useMemo, useSyncExternalStore } from 'react';
import { Linking } from 'react-native';

import { useComposition } from '../composition';
import { logError } from '../diagnostics/log';
import { edition, editionStrings } from '../edition/edition';
import { keep } from '../keep';
import { useSubscribed } from '../opening';
import { useShell } from '../shell-value';
import { notificationsSummary } from './notifications-summary';

/** The Notification times and the sound as they stand, kept up to date. */
export function useNotificationsState(): NotificationsState {
  return useSubscribed(useComposition().notifications, ({ state }) => state);
}

/**
 * Whether the switch «Сповіщення» shows on: the reader's stored choice is on
 * and iOS lets the app notify, as nothing comes otherwise.
 */
export function useNotificationsShownOn(): boolean {
  const { times, permission } = useNotificationsState();
  return times.kind === 'on' && permission === 'allowed';
}

/** Opens the app's page of the iOS settings, where the reader allows notifications iOS denies. */
export function openNotificationSettings(): void {
  Linking.openSettings().catch((error: unknown) => {
    logError("Could not open the app's iOS settings", error);
  });
}

/** Stays unsubscribed where there is no exact-alarm permission. */
const noSubscription = () => () => undefined;

/**
 * What the «Точний час» row opens, or undefined when it doesn't show: it shows
 * on Android 12+ while the switch «Сповіщення» shows on and the reader hasn't
 * allowed the exact time, read again on each return to the app (#2888).
 */
export function useExactTimeOffer(): (() => void) | undefined {
  const { exactAlarm } = useShell();
  const shownOn = useNotificationsShownOn();
  const allowed = useSyncExternalStore(
    exactAlarm?.subscribe ?? noSubscription,
    () => exactAlarm?.allowed() ?? true,
  );
  if (exactAlarm === undefined || !shownOn || allowed) return undefined;
  return () => {
    exactAlarm.openSettings().catch((error: unknown) => {
      logError('Could not open the page of exact alarms', error);
    });
  };
}

/** The value of the «Сповіщення» row of Settings: the Word's and the Reminder's times, or «Вимкнено». */
export function useNotificationsSummary(): string {
  const state = useNotificationsState();
  return useMemo(
    () =>
      notificationsSummary({
        notifications: state,
        strings: editionStrings.notifications,
        locale: edition.locale,
      }),
    [state],
  );
}

/**
 * The calls that switch notifications, change their times and the sound, and ask for
 * permission. A change that could not be kept is logged and leaves things as
 * they were.
 */
export function useNotificationsChanges(): {
  /**
   * Keeps the time the reader picked for the Word or the Reminder. Resolves
   * to why it was refused, or nothing when it is kept or could not be written.
   */
  keepTime: (slot: NotificationSlot, time: string) => Promise<NotificationTimeRefusal | undefined>;
  /**
   * Keeps the reader's choice. Switching on while iOS doesn't allow
   * notifications also asks for permission, or, once iOS refuses to ask
   * because the reader denied it before, opens the app's iOS settings.
   */
  setOn: (on: boolean) => void;
  /** Keeps how many Word notifications come a day; resolves to why it was refused, or nothing. */
  setCount: (count: number) => Promise<NotificationTimeRefusal | undefined>;
  /** Switches a day of the week; resolves to `last` when it is the last day on, which stays on. */
  toggleDay: (day: Weekday) => Promise<NotificationChoiceRefusal | undefined>;
  /** Switches a Word source; resolves to `last` when it is the last source on, which stays on. */
  toggleSource: (source: WordSource) => Promise<NotificationChoiceRefusal | undefined>;
  /** Switches the Reminder; resolves to `order` when no time is left after the Word's, which stays off. */
  setReminder: (on: boolean) => Promise<NotificationTimeRefusal | undefined>;
  setSound: (on: boolean) => void;
  /** Asks the reader for permission to notify; a grant plans the notifications. */
  askPermission: () => void;
} {
  const { notifications } = useComposition();
  const subject = 'the notifications';
  return {
    keepTime: (slot, time) => keep(subject, notifications.keepTime(slot, time)),
    setOn: (on) => {
      const before = notifications.state.permission;
      // iOS asks only once: after a denial it answers without asking, so the
      // tap opens the app's iOS settings at once, never after the plan that
      // switching on makes (app pass 07.12, A-16: the tap went unanswered).
      if (on && before === 'denied') openNotificationSettings();
      void keep(subject, notifications.setOn(on)).then(async () => {
        if (!on || before !== 'not-asked') return;
        await keep(subject, notifications.askPermission());
      });
    },
    setCount: (count) => keep(subject, notifications.setCount(count)),
    toggleDay: (day) => keep(subject, notifications.toggleDay(day)),
    toggleSource: (source) => keep(subject, notifications.toggleSource(source)),
    setReminder: (on) => keep(subject, notifications.setReminder(on)),
    setSound: (on) => {
      void keep(subject, notifications.setSound(on));
    },
    askPermission: () => {
      void keep(subject, notifications.askPermission());
    },
  };
}
