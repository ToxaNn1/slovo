import { z } from 'zod';

import { TextSchema } from '../shared';
import { PluralSchema, templateOf } from './shared';

/** Seven texts, one for each day of the week, Monday first. */
const WeekSchema = z.array(TextSchema).length(7);

/**
 * The texts of Settings › Сповіщення, the notifications on one screen (ADR
 * 0243): the switch, how many a day, when, on which days, which Words, the
 * Streak's evening Reminder, the sound switch, the time picker and the
 * denied-permission state.
 */
export const NotificationsStringsSchema = z.strictObject({
  /** The screen's title; the name of the Settings row and of the switch on top of the screen. */
  title: TextSchema,
  /** The Settings row's value while off, or while permission is denied or not asked yet. */
  off: TextSchema,
  /** The Settings row's value while more than one Word notification comes a day. */
  perDay: PluralSchema,
  /** «Скільки разів на день»: the card's title and its stepper's − and +. */
  count: z.strictObject({
    title: TextSchema,
    fewer: TextSchema,
    more: TextSchema,
  }),
  /** «Коли»: the card's title, its rows and the line that names every time of a day. */
  when: z.strictObject({
    title: TextSchema,
    /** The one row while one comes a day. */
    time: TextSchema,
    first: TextSchema,
    last: TextSchema,
    /** Every time of a day: `{times}` all but the last, joined with `, `, and `{last}`. */
    times: templateOf('times', 'last'),
  }),
  /** «У які дні»: the card's title, the day toggles and the line when the last day on is tapped. */
  days: z.strictObject({
    title: TextSchema,
    /** What a toggle shows. */
    short: WeekSchema,
    /** What VoiceOver reads for a toggle. */
    names: WeekSchema,
    keepOne: TextSchema,
  }),
  /** «Які слова»: the card's title, a chip per source, the line on the morning and the line when the last source on is tapped. */
  sources: z.strictObject({
    title: TextSchema,
    new: TextSchema,
    favorite: TextSchema,
    due: TextSchema,
    morning: TextSchema,
    keepOne: TextSchema,
  }),
  /** «Серія»: the card's title, the Reminder's switch with its line, by whether a Daily Goal is set, and its time row. */
  streak: z.strictObject({
    title: TextSchema,
    reminder: TextSchema,
    line: TextSchema,
    lineWithoutDailyGoal: TextSchema,
    time: TextSchema,
  }),
  /** The one-line hint when a picked time would put the first Word at or after the last or the Reminder. */
  orderHint: TextSchema,
  /** The label of the time picker. */
  pickerLabel: TextSchema,
  /** The button that keeps the picked time and closes the picker. */
  done: TextSchema,
  /** The button that closes the picker without a pick. */
  cancel: TextSchema,
  /** The switch for the notification sound. */
  sound: TextSchema,
  /** When iOS has denied permission. */
  denied: z.strictObject({
    /** The line above the times. */
    message: TextSchema,
    /** The row that opens the app's iOS settings. */
    openSettings: TextSchema,
  }),
});
