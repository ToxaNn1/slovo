import { NotificationTimesSchema, TimeOfDaySchema } from '@slovo/contracts';
import { z } from 'zod';

import { declareRecord, declareRecords, LocalDateKeySchema } from '../user-state/user-state-record';

/** The most Word notifications a day: with the Reminder and the farewell, 64 pending notifications still reach 5 days ahead. */
export const WORD_NOTIFICATIONS_A_DAY_AT_MOST = 10;

/** The schedule of the notifications as Settings › Сповіщення sets it (ADR 0243). */
export const NotificationScheduleSchema = z.strictObject({
  /** How many Word notifications a day, «Скільки разів на день». */
  count: z.number().int().min(1).max(WORD_NOTIFICATIONS_A_DAY_AT_MOST),
  /** The first Word time of a day, «Перше». */
  first: TimeOfDaySchema,
  /** The last Word time of a day, «Останнє», taken while more than one come. */
  last: TimeOfDaySchema,
  /** The days of the week the Word notifications come on, Monday 1 to Sunday 7. */
  days: z.array(z.literal([1, 2, 3, 4, 5, 6, 7])).min(1),
  /** Where their Words come from. */
  sources: z.array(z.enum(['new', 'favorite', 'due'])).min(1),
  /** The evening Reminder «Нагадати про серію»: whether it comes, and its time, kept while it is off. */
  reminder: z.strictObject({ on: z.boolean(), time: TimeOfDaySchema }),
});

/** The records of the notifications. */
export const notificationRecords = {
  /**
   * The schedule of the notifications (ADR 0243). Without the record, the
   * schedule of the stored Notification times: one Word a day at the first,
   * the Reminder at the last, as ADR 0200 reads them. Whether notifications
   * are on stays the times' record.
   */
  notificationSchedule: declareRecord('notifications.schedule', NotificationScheduleSchema, {
    sync: 'device-only',
  }),
  /**
   * The user's notification times, local times `HH:MM`. Without the record,
   * the Edition's default times; an empty list is a record of its own, so no
   * times never falls back to the defaults.
   */
  notificationTimes: declareRecord('notifications.times', NotificationTimesSchema, {
    sync: 'device-only',
  }),
  /**
   * The times the last switch off took away, so switching on brings them
   * back; without the record, switching on starts from the Edition's
   * default times. A new key needs no migration.
   */
  notificationKeptTimes: declareRecord('notifications.kept', NotificationTimesSchema, {
    sync: 'device-only',
  }),
  /** Whether notifications play their sound; without the record, they do. */
  notificationSound: declareRecord('notifications.sound', z.boolean(), { sync: 'device-only' }),
  /**
   * The planned notifications, one record per notification, by its local date
   * and local time joined with a `T` (`2026-10-14T09:00`): the id of its Word.
   * A Word with such a record is Reserved; Reserved is never stored on its own.
   */
  notificationPlan: declareRecords('notifications.plan.', z.string().min(1), {
    sync: 'device-only',
  }),
  /**
   * The title templates of the notifications, by their index in
   * the Edition's list: `last`, the template of the last notification that
   * came, and `planned`, each planned notification's, by the id of its plan
   * record. The plan reads them so no template comes twice in a row.
   */
  notificationTitles: declareRecord(
    'notifications.titles',
    z.strictObject({
      last: z.number().int().nonnegative().optional(),
      planned: z.record(z.string(), z.number().int().nonnegative()),
    }),
    { sync: 'device-only' },
  ),
  /**
   * How far the Feed has asked for permission to notify: the local
   * date `YYYY-MM-DD` the explainer was first offered, then the date of its
   * one re-ask; or `onboarding`, the reader answered «Коли нагадати?» on the
   * onboarding, so the Feed never asks. It stays on the device, like the
   * permission it asks for; a new key needs no migration, since without it
   * nothing was offered.
   */
  notificationAsk: declareRecord(
    'notifications.ask',
    z.discriminatedUnion('step', [
      z.object({ step: z.literal('onboarding') }),
      z.object({ step: z.literal('explainer'), date: LocalDateKeySchema }),
      z.object({ step: z.literal('reask'), date: LocalDateKeySchema }),
    ]),
    { sync: 'device-only' },
  ),
};
