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
  | 'AndroidImportance'
  | 'setNotificationChannelAsync'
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

/** The names of the Android notification channels, one per sound, from the Edition's strings. */
export interface NotificationChannelNames {
  /** The channel of the Edition's own sound. */
  readonly edition: string;
  /** The channel of the system's sound. */
  readonly system: string;
  /** The channel with no sound. */
  readonly silent: string;
}

/** Where the app runs, as far as scheduling cares. */
export type NotificationEnvironment =
  | {
      readonly platform: 'ios';
      /**
       * Whether it is Expo Go. Expo Go never runs the `expo-notifications`
       * config plugin that bundles the Edition's sound file (ADR 0006), so
       * there the file can't be asked for by name.
       */
      readonly inExpoGo: boolean;
    }
  | {
      readonly platform: 'android';
      /** Whether it is Expo Go, as on iOS. */
      readonly inExpoGo: boolean;
      /** The file name of the Edition's own sound, if it has one. */
      readonly editionSound: string | undefined;
      /** The names the channels are created with. */
      readonly channels: NotificationChannelNames;
    };

/** The ids of the Android channels, one per sound: Android plays the channel's sound, not the notification's. */
const channelIds = { edition: 'edition-sound', system: 'system-sound', silent: 'silent' } as const;

/**
 * The notification scheduler port on `expo-notifications`, or, when the
 * installed binary lacks the module (`notifications` is undefined), a port
 * that reports not asked yet, asks nothing and schedules nothing.
 *
 * Where the Edition's sound file is not in the app, a notification that wants
 * it plays the system sound instead.
 *
 * On iOS each notification comes on a calendar trigger built from its local
 * date and time parts with no time zone, so iOS fires it at that wall-clock
 * time in whatever zone the device is in.
 *
 * Android has no calendar trigger that fires once: each notification comes on
 * a date trigger at its local time, on the channel of its sound, as Android
 * plays the channel's sound. The channels are created before permission is
 * asked, as Android 13 asks only once the app has a channel. expo-notifications
 * sets an exact alarm once the reader allows it (`modules/exact-alarm`, #2888);
 * without it, Android may deliver a notification up to an hour late.
 *
 * One the plan brings at once has no moment, so it is delivered now and no
 * later plan can cancel it: iOS never fires a calendar trigger in the past.
 * On Android it names its channel, as every other does.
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
  environment: NotificationEnvironment,
): NotificationSchedulerPort {
  const { PermissionStatus, SchedulableTriggerInputTypes } = notifications;
  const { inExpoGo } = environment;
  /** The Edition's sound file where it is in the app, which only a native build bundles. */
  const editionSound =
    environment.platform === 'android' && !inExpoGo ? environment.editionSound : undefined;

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

  function channelOf(sound: PlannedSound): string {
    if (sound === 'silent') return channelIds.silent;
    return sound !== 'system' && editionSound !== undefined
      ? channelIds.edition
      : channelIds.system;
  }

  /**
   * When a planned Notification fires: on iOS a calendar date, which follows
   * the phone's time zone; on Android an absolute moment, made in the zone of
   * when the plan was made, so after a change of zone it fires at the old
   * wall-clock time until the next plan (review 26.12).
   */
  function triggerOf({
    date,
    time,
    atOnce,
    sound,
  }: PlannedNotification): ExpoNotifications.NotificationTriggerInput {
    if (atOnce) return environment.platform === 'ios' ? null : { channelId: channelOf(sound) };
    const { year, month, day } = parseLocalDate(date);
    const { hour, minute } = parseTimeOfDay(time);
    if (environment.platform === 'ios')
      return { type: SchedulableTriggerInputTypes.CALENDAR, year, month, day, hour, minute };
    return {
      type: SchedulableTriggerInputTypes.DATE,
      date: new Date(year, month - 1, day, hour, minute),
      channelId: channelOf(sound),
    };
  }

  /**
   * The Android channels, created once a run; nothing on iOS. Each is of high
   * importance, so a Notification drops in at the top of the screen as on iOS;
   * the silent one only shows.
   */
  let channelsCreated: Promise<void> | undefined;
  function createChannels(): Promise<void> {
    if (environment.platform === 'ios') return Promise.resolve();
    const { channels } = environment;
    const { AndroidImportance } = notifications;
    channelsCreated ??= (async () => {
      if (editionSound !== undefined)
        await notifications.setNotificationChannelAsync(channelIds.edition, {
          name: channels.edition,
          importance: AndroidImportance.HIGH,
          sound: editionSound,
        });
      await notifications.setNotificationChannelAsync(channelIds.system, {
        name: channels.system,
        importance: AndroidImportance.HIGH,
        // No sound named: the channel plays the phone's, as Android reads any name as a file.
      });
      await notifications.setNotificationChannelAsync(channelIds.silent, {
        name: channels.silent,
        importance: AndroidImportance.HIGH,
        sound: null,
      });
    })();
    // A failed creation is tried again the next time.
    channelsCreated.catch(() => {
      channelsCreated = undefined;
    });
    return channelsCreated;
  }

  function schedule(planned: PlannedNotification) {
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
      trigger: triggerOf(planned),
    });
  }

  /**
   * Android 13 and later reads a permission never asked for as denied, so
   * there `canAskAgain` tells the two apart. A permission given with the
   * notifications switched off in the phone's settings can't be asked for.
   */
  async function permission(): Promise<NotificationPermission> {
    const current = await notifications.getPermissionsAsync();
    const askable = environment.platform === 'android' && !current.granted && current.canAskAgain;
    return askable ? 'not-asked' : permissionOf(current);
  }

  /** The last replacement asked, which the next one waits for, so two never interleave. */
  let replacing = Promise.resolve();

  async function replace(plan: readonly PlannedNotification[]) {
    await createChannels();
    await notifications.cancelAllScheduledNotificationsAsync();
    await Promise.all(plan.map(schedule));
  }

  return {
    permission,
    async askPermission() {
      const current = await permission();
      if (current !== 'not-asked') return current;
      await createChannels();
      return permissionOf(
        await notifications.requestPermissionsAsync({
          ios: { allowAlert: true, allowSound: true },
        }),
      );
    },
    replacePlan(plan) {
      const replaced = replacing.then(() => replace(plan));
      // The next replacement waits for this one, whether it fails or not.
      replacing = replaced.catch(() => undefined);
      return replaced;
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
  return typeof ownWordId === 'string' ? `/own-word/${encodeURIComponent(ownWordId)}` : undefined;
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
