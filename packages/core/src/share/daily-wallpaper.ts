import type { Edition } from '../edition/edition';
import type { WordOfTheDay } from '../feed/word-of-the-day';
import type { AnyEntryCard, WordFeedCard } from '../feed/entry-feed-card';
import { dateKeyOf, localDateAfter, todayDate, type LocalDate } from '../local-date';
import type { Clock } from '../ports';
import type { Subject } from '../subject';

/** How many local days after today the daily wallpaper looks ahead. */
export const DAILY_WALLPAPER_DAYS_AHEAD = 7;

/** The Word of the Day of one local day, for the daily wallpaper. */
export interface DailyWallpaperDay {
  /** The local date, `yyyy-MM-dd`. */
  readonly date: string;
  readonly card: WordFeedCard;
}

/**
 * The daily wallpaper (glossary): the Words of the Day the Core knows for
 * today and the coming days, so the app writes them ahead for the App Intent
 * «Шпалери зі словом дня», which runs without the app.
 */
export interface DailyWallpaper {
  /**
   * Today's Word of the Day, once it is chosen, then the morning Word the
   * notification plan Reserved, with notifications off too, for each of the next
   * `DAILY_WALLPAPER_DAYS_AHEAD` days, in date order; a day the Core knows no
   * Word for is left out, and it never chooses one. Undefined while the
   * `dailyWallpaper` Feature Switch is off.
   */
  days(): Promise<readonly DailyWallpaperDay[] | undefined>;
  /** Calls `listener` each time the Words of the coming days may have changed, such as one Seen. Returns the call that stops it. */
  subscribe(listener: () => void): () => void;
}

export function createDailyWallpaper({
  edition,
  clock,
  wordOfTheDay,
  morningWordOf,
  planned,
  entryCard,
}: {
  edition: Pick<Edition, 'isFeatureEnabled'>;
  clock: Clock;
  wordOfTheDay: Pick<WordOfTheDay, 'chosen'>;
  /** The Word Reserved for a local day's morning, if any. */
  morningWordOf: (date: LocalDate) => Promise<string | undefined>;
  planned: Pick<Subject<void>, 'subscribe'>;
  entryCard: (entryId: string) => Promise<AnyEntryCard | undefined>;
}): DailyWallpaper {
  async function dayOf(date: LocalDate, wordId: string | undefined) {
    if (wordId === undefined) return undefined;
    const card = await entryCard(wordId);
    return card?.kind === 'word' ? { date: dateKeyOf(date), card } : undefined;
  }

  return {
    async days() {
      if (!edition.isFeatureEnabled('dailyWallpaper')) return undefined;
      const today = todayDate(clock);
      const ahead = Array.from({ length: DAILY_WALLPAPER_DAYS_AHEAD }, (_, index) =>
        localDateAfter(today, index + 1),
      );
      const days = await Promise.all([
        dayOf(today, wordOfTheDay.chosen()?.wordId),
        ...ahead.map(async (date) => dayOf(date, await morningWordOf(date))),
      ]);
      return days.filter((day) => day !== undefined);
    },
    subscribe: (listener) => planned.subscribe(listener),
  };
}
