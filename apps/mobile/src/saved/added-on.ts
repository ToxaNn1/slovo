import { localDayOf } from '@slovo/core';
import { dateParts, fill } from '@slovo/contracts';

import { deviceClock } from '../device/device-clock';
import { editionStrings } from '../edition/edition';

const { added } = editionStrings.favorites;

/**
 * The day on a Saved row's chip (board 09): «сьогодні», «вчора» or the short
 * date in digits, as a chip has little room, of when the Entry was added or Seen, by the device's clock, and
 * whether it is today, which the chip marks.
 */
export function dayChip(at: Date): { readonly label: string; readonly today: boolean } {
  const { date, daysAgo } = localDayOf(at, deviceClock);
  if (daysAgo <= 0) return { label: added.today, today: true };
  if (daysAgo === 1) return { label: added.yesterday, today: false };
  const thisYear = localDayOf(deviceClock.now(), deviceClock).date.year;
  const label = fill(
    date.year === thisYear ? added.date : added.dateInYear,
    dateParts(editionStrings.dates, date, 'tight'),
  );
  return { label, today: false };
}
