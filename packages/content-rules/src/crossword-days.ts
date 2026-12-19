import type { CrosswordDay, Entry } from '@slovo/contracts';

import type { Authored, Refusal } from './refusal';

/** What the errors of an Edition's crossword days name as their file: they come in its snapshot. */
export const CROSSWORD_DAYS_FILE = 'snapshot:crosswordDays';

/**
 * How many days apart a word may come back in the Daily Crossword, at the
 * least: a margin under the 24 days with which the UA Edition's
 * 3–5-letter words just fill the 400 days ahead.
 */
export const CROSSWORD_REPEAT_DAYS = 20;

/** The date `days` after `date`, both `YYYY-MM-DD`. */
export function dateAfter(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * What the crossword rules refuse in an Edition's crossword days: a gap
 * between days and a word that comes back within 20 days. That a published
 * day never changes is the content write API's rule (`checkCrosswordDay`).
 */
export function checkCrosswordDays(days: readonly CrosswordDay[] | undefined): Refusal[] {
  return ruleErrors(days ?? []);
}

/**
 * The words of crossword days that no Word or Correction of the Edition
 * stands behind. A Retired one still does: a day on or before today stays as
 * it was made. That no day to come holds a Retired one is the content write
 * API's rule (`checkCrosswordDay`, `retiredInDaysToCome`).
 */
export function unknownCrosswordEntries(
  days: readonly CrosswordDay[],
  entries: readonly Authored<Entry>[],
): Refusal[] {
  const ids = new Set(entries.map(({ entry }) => entry.id));
  return days.flatMap(({ words }, day) =>
    words.flatMap(({ entryId }, word) =>
      unknownEntry(
        ids,
        entryId,
        CROSSWORD_DAYS_FILE,
        `${String(day)}.words.${String(word)}.entryId`,
      ),
    ),
  );
}

/**
 * The dates of the Crossword days after `today` that hold the Entry, in
 * date order: a retire of it would leave a Retired word in each of them.
 * The days on or before `today` are published and stay as they were made.
 */
export function retiredInDaysToCome(
  days: readonly CrosswordDay[],
  entryId: string,
  today: string,
): string[] {
  return days
    .filter(({ date, words }) => date > today && words.some((word) => word.entryId === entryId))
    .map(({ date }) => date)
    .sort();
}

/** The refusal of a crossword word whose Entry is not among the ids, none when it is. */
function unknownEntry(
  ids: ReadonlySet<string>,
  entryId: string,
  file: string,
  field: string,
): Refusal[] {
  return ids.has(entryId)
    ? []
    : [
        {
          rule: 'crossword-day-entry',
          file,
          field,
          message: `No Word or Correction ${entryId} in the Edition`,
        },
      ];
}

/** A gap between days, and a word that comes back within 20 days, each on its own. */
function ruleErrors(days: readonly CrosswordDay[]): Refusal[] {
  return days.flatMap((day, i): Refusal[] => {
    const before = days[i - 1];
    const gap: Refusal[] =
      before !== undefined && day.date !== dateAfter(before.date, 1)
        ? [
            {
              rule: 'crossword-days-gap' as const,
              file: CROSSWORD_DAYS_FILE,
              field: `${String(i)}.date`,
              message: `Expected ${dateAfter(before.date, 1)}, the day after the one before: the days run without a gap`,
            },
          ]
        : [];
    const since = dateAfter(day.date, 1 - CROSSWORD_REPEAT_DAYS);
    // The days run in date order, one a day, so the repeat window holds at most the days just before.
    const recent = days
      .slice(Math.max(0, i - CROSSWORD_REPEAT_DAYS), i)
      .filter((other) => other.date >= since);
    const repeats = day.words.flatMap(({ entryId }, word) => {
      const earlier = recent.find(({ words }) => words.some((other) => other.entryId === entryId));
      return earlier === undefined
        ? []
        : [
            {
              rule: 'crossword-days-repeat' as const,
              file: CROSSWORD_DAYS_FILE,
              field: `${String(i)}.words.${String(word)}.entryId`,
              message: `${entryId} is also in the day of ${earlier.date}: a word comes back only ${String(CROSSWORD_REPEAT_DAYS)} days or more later`,
            },
          ];
    });
    return [...gap, ...repeats];
  });
}

/**
 * What the rules refuse in one Crossword day saved among the days: a day on
 * or before `today` is published and never changes, a day stands
 * next to its neighbours without a gap, a word comes back only 20 days or
 * more from another day of it, and every word is a live Word or Correction of
 * the Edition. Each refusal is located at `file`, by the field within the day.
 */
export function checkCrosswordDay(
  days: readonly CrosswordDay[],
  day: CrosswordDay,
  entries: readonly Authored<Entry>[],
  { file, today }: { file: string; today: string },
): Refusal[] {
  if (day.date <= today) {
    return [
      {
        rule: 'crossword-days-immutable',
        file,
        field: 'date',
        message: `The day of ${day.date} is published: a day on or before today never changes`,
      },
    ];
  }
  const others = days.filter((other) => other.date !== day.date);
  const before = others.filter((other) => other.date < day.date).at(-1);
  const after = others.find((other) => other.date > day.date);
  const gaps: Refusal[] = [
    ...(before !== undefined && dateAfter(before.date, 1) !== day.date
      ? [`Expected ${dateAfter(before.date, 1)}, the day after the one before`]
      : []),
    ...(after !== undefined && dateAfter(day.date, 1) !== after.date
      ? [`Expected ${dateAfter(after.date, -1)}, the day before the one after`]
      : []),
  ].map((message) => ({
    rule: 'crossword-days-gap' as const,
    file,
    field: 'date',
    message: `${message}: the days run without a gap`,
  }));
  const ids = new Set(entries.map(({ entry }) => entry.id));
  const retired = new Set(
    entries.filter(({ entry }) => entry.retired).map(({ entry }) => entry.id),
  );
  const words = day.words.flatMap(({ entryId }, word): Refusal[] => {
    const field = `words.${String(word)}.entryId`;
    const unknown = unknownEntry(ids, entryId, file, field);
    if (unknown.length > 0) return unknown;
    if (retired.has(entryId)) {
      return [
        {
          rule: 'crossword-day-retired',
          file,
          field,
          message: `${entryId} is Retired: a day to come holds no Retired Word or Correction`,
        },
      ];
    }
    const near = others.find(
      (other) =>
        other.date > dateAfter(day.date, -CROSSWORD_REPEAT_DAYS) &&
        other.date < dateAfter(day.date, CROSSWORD_REPEAT_DAYS) &&
        other.words.some((each) => each.entryId === entryId),
    );
    return near === undefined
      ? []
      : [
          {
            rule: 'crossword-days-repeat',
            file,
            field,
            message: `${entryId} is also in the day of ${near.date}: a word comes back only ${String(CROSSWORD_REPEAT_DAYS)} days or more apart`,
          },
        ];
  });
  return [...gaps, ...words];
}
