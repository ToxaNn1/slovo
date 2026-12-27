import { z } from 'zod';

import { TextSchema } from '../shared';

/**
 * The texts of Settings › Сповіщення: the switch, the two Notification times
 * (ADR 0200), the sound switch, the ask for permission, the
 * denied-permission state and Android's exact time.
 */
export const NotificationsStringsSchema = z.strictObject({
  /** The screen's title; the name of the Settings row and of the switch on top of the screen. */
  title: TextSchema,
  /** The Settings row's value while off, or while permission is denied or not asked yet; the Reminder row's value with no Reminder. */
  off: TextSchema,
  /** The row of the Word's time. */
  word: TextSchema,
  /** The row of the Reminder's time. */
  reminder: TextSchema,
  /** The one-line hint when a picked time would put the Reminder at or before the Word. */
  orderHint: TextSchema,
  /** The label of the time picker. */
  pickerLabel: TextSchema,
  /** The button that keeps the picked time and closes the picker. */
  done: TextSchema,
  /** The button that closes the picker without a pick. */
  cancel: TextSchema,
  /** The switch for the notification sound. */
  sound: TextSchema,
  /** The names of the Android notification channels in the phone's settings, one per sound. */
  channels: z.strictObject({
    /** The channel of the Edition's own sound. */
    edition: TextSchema,
    /** The channel of the phone's sound. */
    system: TextSchema,
    /** The channel with no sound, for the sound switch off. */
    silent: TextSchema,
  }),
  /** When iOS has denied permission. */
  denied: z.strictObject({
    /** The line above the times. */
    message: TextSchema,
    /** The row that opens the app's iOS settings. */
    openSettings: TextSchema,
  }),
  /**
   * The row on Android 12+ while notifications are on and the exact time is
   * not allowed: it opens the system page «Alarms & reminders» (#2888).
   */
  exactTime: z.strictObject({
    /** The row's label. */
    title: TextSchema,
    /** The muted line under the label. */
    message: TextSchema,
  }),
});
