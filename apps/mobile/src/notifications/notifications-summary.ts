import { pluralCount, type EditionStrings } from '@slovo/contracts';
import type { NotificationsState } from '@slovo/core';

/**
 * The value of the «Сповіщення» row of Settings (board 11, screen 83): the
 * Word's and the Reminder's times in the order of the day, «09:00, 19:00»,
 * the Word's alone with no Reminder; with more than one Word a day their
 * count, «3 рази на день, 19:00» (ADR 0243); and «Вимкнено» while off or
 * while iOS doesn't allow notifications, denied or not asked yet, as nothing
 * comes then.
 */
export function notificationsSummary({
  notifications: { times, schedule, permission },
  strings,
  locale,
}: {
  notifications: NotificationsState;
  strings: EditionStrings['notifications'];
  /** The Edition's locale, which picks the plural form. */
  locale: string;
}): string {
  if (permission !== 'allowed' || times.kind === 'off') return strings.off;
  const words =
    schedule.times.length > 1
      ? pluralCount(locale)(strings.perDay, schedule.times.length)
      : times.word;
  return times.reminder === undefined ? words : `${words}, ${times.reminder}`;
}
