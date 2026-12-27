import {
  formatTimeOfDay,
  linkTo,
  parseLocalDate,
  parseTimeOfDay,
  type NotificationKind,
  type NotificationPermission,
  type NotificationSchedulerPort,
  type PlannedNotification,
  type PlannedSound,
} from '@slovo/core';
import type * as ExpoNotifications from 'expo-notifications';

/** What the shell uses of `expo-notifications`. */
export type NotificationsModule = Pick<
  typeof ExpoNotifications,
  | 'PermissionStatus'
  | 'SchedulableTriggerInputTypes'
  | 'getPermissionsAsync'
  | 'requestPermissionsAsync'
  | 'cancelAllScheduledNotificationsAsync'
  | 'scheduleNotificationAsync'
  | 'getLastNotificationResponse'
  | 'clearLastNotificationResponse'
  | 'addNotificationResponseReceivedListener'
>;

/** The local time of day a picked date stands for, as a Notification time `HH:MM`. */
export function timeOfDay(date: Date): string {
  return formatTimeOfDay({ hour: date.getHours(), minute: date.getMinutes() });
}

/** The Notification time `HH:MM` on the day of `day`, for the picker to start from. */
export function dateOfTime(time: string, day: Date): Date {
  const { hour, minute } = parseTimeOfDay(time);
  const date = new Date(day);
  date.setHours(hour, minute, 0, 0);
  return date;
}

/** Where the app runs, as far as scheduling cares. */
export interface NotificationEnvironment {
  /**
   * Whether it is Expo Go. Expo Go never runs the `expo-notifications` config
   * plugin that bundles the Edition's sound file (ADR 0006), so there the file
   * can't be asked for by name.
   */
  readonly inExpoGo: boolean;
  /** The device's own time, which iOS fires the notifications by. */
  readonly now: () => Date;
  /** Resolves after so many milliseconds. */
  readonly wait: (ms: number) => Promise<void>;
}

/** How far ahead a calendar trigger still reaches iOS before its minute starts; the least an interval may be. */
const SOON_SECONDS = 1;

/**
 * How long after its minute started a notification still comes, for a plan
 * that reached iOS late: the onboarding's waits for the reader to answer iOS.
 */
const LATE_AT_MOST_MS = 60 * 60_000;

/** How long the next plan waits for a notification that comes at once, so it is not cancelled before it does. */
const COMES_WITHIN_MS = SOON_SECONDS * 1000 + 500;

/**
 * The notification scheduler port on `expo-notifications`, or, when the
 * installed binary lacks the module (`notifications` is undefined), a port
 * that reports not asked yet, asks nothing and schedules nothing.
 *
 * Where the Edition's sound file is not in the app, a notification that wants
 * it plays the system sound instead.
 *
 * Each notification comes on a calendar trigger built from its local date and
 * time parts with no time zone, so iOS fires it at that wall-clock time in
 * whatever zone the device is in. One whose minute has just started comes at
 * once instead: iOS never fires a calendar trigger in the past.
 */
export function createNotificationScheduler(
  notifications: NotificationsModule | undefined,
  environment: NotificationEnvironment,
): NotificationSchedulerPort {
  if (notifications === undefined) {
    return {
      permission: () => Promise.resolve('not-asked'),
      askPermission: () => Promise.resolve('not-asked'),
      replacePlan: () => Promise.resolve(),
    };
  }
  return schedulerOn(notifications, environment);
}

function schedulerOn(
  notifications: NotificationsModule,
  { inExpoGo, now, wait }: NotificationEnvironment,
): NotificationSchedulerPort {
  const { PermissionStatus, SchedulableTriggerInputTypes } = notifications;

  function permissionOf({
    status,
  }: ExpoNotifications.NotificationPermissionsStatus): NotificationPermission {
    if (status === PermissionStatus.GRANTED) return 'allowed';
    return status === PermissionStatus.DENIED ? 'denied' : 'not-asked';
  }

  function soundOf(sound: PlannedSound): string | false {
    if (sound === 'silent') return false;
    return sound === 'system' || inExpoGo ? 'default' : sound.file;
  }

  /** What a tap opens: a Word or an Own Word, and nothing for the others. */
  function targetOf(planned: PlannedNotification) {
    if (planned.kind === 'word') return { wordId: planned.wordId };
    return planned.kind === 'ownWord' ? { ownWordId: planned.ownWordId } : {};
  }

  /** Whether the notification's minute has just started, or is too close for a calendar trigger. */
  function comesAtOnce({ date, time }: PlannedNotification): boolean {
    const { year, month, day } = parseLocalDate(date);
    const { hour, minute } = parseTimeOfDay(time);
    const ahead = new Date(year, month - 1, day, hour, minute).getTime() - now().getTime();
    return ahead < SOON_SECONDS * 1000 && ahead > -LATE_AT_MOST_MS;
  }

  function triggerOf(
    { date, time }: PlannedNotification,
    atOnce: boolean,
  ): ExpoNotifications.SchedulableNotificationTriggerInput {
    const { year, month, day } = parseLocalDate(date);
    const { hour, minute } = parseTimeOfDay(time);
    if (atOnce) {
      return { type: SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: SOON_SECONDS };
    }
    return { type: SchedulableTriggerInputTypes.CALENDAR, year, month, day, hour, minute };
  }

  function schedule(planned: PlannedNotification, atOnce: boolean) {
    const { date, time, body, sound } = planned;
    return notifications.scheduleNotificationAsync({
      // A Word and the evening Reminder may share a time (ADR 0243): each kind but the Word's names itself.
      identifier: planned.kind === 'word' ? `${date}T${time}` : `${date}T${time}-${planned.kind}`,
      content: {
        // The farewell and the evening notification have no title, so the
        // device shows the app's name, and carry no Word: a tap on it only opens the app.
        title: 'title' in planned ? planned.title : '',
        body,
        sound: soundOf(sound),
        data: { editionId: planned.editionId, kind: planned.kind, ...targetOf(planned) },
      },
      trigger: triggerOf(planned, atOnce),
    });
  }

  async function permission(): Promise<NotificationPermission> {
    return permissionOf(await notifications.getPermissionsAsync());
  }

  /** The last replacement asked, which the next one waits for, so two never interleave. */
  let replacing = Promise.resolve();

  /** Replaces the plan, and answers whether one of it comes at once. */
  async function replace(plan: readonly PlannedNotification[]): Promise<boolean> {
    await notifications.cancelAllScheduledNotificationsAsync();
    const timed = plan.map((planned) => ({ planned, atOnce: comesAtOnce(planned) }));
    await Promise.all(timed.map(({ planned, atOnce }) => schedule(planned, atOnce)));
    return timed.some(({ atOnce }) => atOnce);
  }

  return {
    permission,
    async askPermission() {
      const current = await permission();
      if (current !== 'not-asked') return current;
      return permissionOf(
        await notifications.requestPermissionsAsync({
          ios: { allowAlert: true, allowSound: true },
        }),
      );
    },
    replacePlan(plan) {
      const replaced = replacing.then(() => replace(plan));
      // The next replacement waits for this one, whether it fails or not, and for what it brings
      // at once: a change made within that second would cancel it, and plan it for tomorrow.
      replacing = replaced.then(
        (atOnce) => (atOnce ? wait(COMES_WITHIN_MS) : undefined),
        () => undefined,
      );
      return replaced.then(() => undefined);
    },
  };
}

/**
 * The Word a tapped notification carries, if it carries one and is the
 * active Edition's. A notification planned before notifications carried an
 * Edition is the active Edition's: before 1.0 there was one Edition, whose
 * user state the active Edition adopts (ADR 0065).
 */
function wordOf(data: Record<string, unknown>): string | undefined {
  const wordId = data['wordId'];
  return typeof wordId === 'string' ? wordId : undefined;
}

/** The link a tapped notification opens, a Word's or an Own Word's screen, if it has one. */
function linkOf(data: Record<string, unknown>): string | undefined {
  const wordId = wordOf(data);
  if (wordId !== undefined) return linkTo(wordId, 'notification');
  const ownWordId = data['ownWordId'];
  return typeof ownWordId === 'string'
    ? `/saved/own-words/${encodeURIComponent(ownWordId)}`
    : undefined;
}

const notificationKinds: readonly NotificationKind[] = ['word', 'ownWord', 'evening', 'farewell'];

/**
 * The kind of a tapped notification. One planned before notifications
 * carried their kind is a Word's when it carries a Word, else the farewell,
 * the only other kind before 1.0.
 */
function kindOf(data: Record<string, unknown>): NotificationKind {
  const kind = notificationKinds.find((known) => known === data['kind']);
  if (kind !== undefined) return kind;
  return wordOf(data) === undefined ? 'farewell' : 'word';
}

/**
 * The `data` of a tapped notification of the active Edition, or nothing for
 * another Edition's. A notification planned before notifications carried an
 * Edition is the active Edition's: before 1.0 there was one Edition, whose
 * user state the active Edition adopts (ADR 0065).
 */
function activeDataOf(
  response: ExpoNotifications.NotificationResponse,
  activeEditionId: string,
): Record<string, unknown> | undefined {
  const data: Record<string, unknown> = response.notification.request.content.data ?? {};
  const editionId = data['editionId'];
  return editionId === undefined || editionId === activeEditionId ? data : undefined;
}

/**
 * Calls `open` with the link of the Word or the Own Word of each notification of the active
 * Edition the reader taps: the one that launched the app, once, and each tap
 * while it runs. A tap on another Edition's notification opens the app as it
 * is: its Word is not in this Edition. Calls `opened` with the kind of each
 * tap of the active Edition, for Analytics. Returns the call that stops
 * listening. Without the module there is nothing to listen to.
 */
export function onNotificationTap(
  notifications: NotificationsModule | undefined,
  activeEditionId: string,
  open: (link: string) => void,
  opened: (kind: NotificationKind) => void = () => undefined,
): () => void {
  if (notifications === undefined) return () => undefined;
  // iOS keeps the last tap until it is cleared, so listening again, as after
  // a remount, doesn't open the same Word twice.
  function tapped(response: ExpoNotifications.NotificationResponse | null): void {
    if (response === null) return;
    notifications?.clearLastNotificationResponse();
    const data = activeDataOf(response, activeEditionId);
    if (data === undefined) return;
    opened(kindOf(data));
    const link = linkOf(data);
    if (link !== undefined) open(link);
  }
  tapped(notifications.getLastNotificationResponse());
  const subscription = notifications.addNotificationResponseReceivedListener(tapped);
  return () => {
    subscription.remove();
  };
}
