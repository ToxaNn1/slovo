import { dateParts, fill } from '@slovo/contracts';
import { parseLocalDate } from '@slovo/core';

import { editionStrings } from '../edition/edition';

/** A local date `YYYY-MM-DD` as the progress screens say it, as a progress Share Card's overline does: «20 жовтня». */
export function dayText(date: string): string {
  return fill(
    editionStrings.share.day,
    dateParts(editionStrings.dates, parseLocalDate(date), 'full'),
  );
}
