/** A moment as the admin reads it: Ukrainian, in Kyiv time, date and minutes. */
export const formatMoment = (iso: string) =>
  new Date(iso).toLocaleString('uk-UA', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Kyiv',
  });

/** A day and its minutes in Kyiv time, «17 листопада, 19:40», for what happens this year. */
export function formatWhen(iso: string): string {
  const at = new Date(iso);
  const day = at.toLocaleDateString('uk-UA', {
    day: 'numeric',
    month: 'long',
    timeZone: 'Europe/Kyiv',
  });
  const time = at.toLocaleTimeString('uk-UA', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Kyiv',
  });
  return `${day}, ${time}`;
}

/** The Kyiv day `YYYY-MM-DD` of a moment. */
const kyivDay = (at: Date) => at.toLocaleDateString('sv-SE', { timeZone: 'Europe/Kyiv' });

/**
 * When a source's data was read, as «Останні дані за …» names it: `HH:mm` on
 * the Kyiv day of `now`, and the day too on another, so a read a day old does
 * not pass for a fresh one.
 */
export function formatReadTime(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  if (kyivDay(at) !== kyivDay(now)) return formatWhen(iso);
  return at.toLocaleTimeString('uk-UA', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Kyiv',
  });
}

/** A day `YYYY-MM-DD` as the admin reads a moment's day: «5 груд. 2026 р.». */
export const formatDay = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('uk-UA', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  });
