import type { Clock } from '@slovo/core';
import type { LockScreenTexts } from '@slovo/ui';

/** The day and the time a phone's lock screen shows now, in the Edition's language: «неділя, 27 грудня», «20:30». */
export function lockScreenTexts(clock: Clock, locale: string): LockScreenTexts {
  const now = clock.now();
  const timeZone = clock.timeZone();
  const text = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(now);
  return {
    date: text({ weekday: 'long', day: 'numeric', month: 'long' }),
    time: text({ hour: '2-digit', minute: '2-digit' }),
  };
}
