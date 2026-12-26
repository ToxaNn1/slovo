import { describe, expect, it } from 'vitest';

import type { AnyEntryCard, WordFeedCard } from '../feed/entry-feed-card';
import { dateKeyOf, type LocalDate } from '../local-date';
import { createSubject } from '../subject';
import { fakeClock } from '../test-support';
import { createDailyWallpaper } from './daily-wallpaper';

/** A Word's card; the daily wallpaper hands it on as it is. */
const wordCard = (entryId: string): WordFeedCard => ({
  kind: 'word',
  entryId,
  model: {} as WordFeedCard['model'],
});

const cards = new Map<string, AnyEntryCard>([
  ['today', wordCard('today')],
  ['w2', wordCard('w2')],
  ['w4', wordCard('w4')],
  ['c1', { kind: 'correction', entryId: 'c1', model: {} as never }],
]);

function dailyWallpaper({
  on = true,
  chosen = 'today',
  mornings = {},
}: {
  on?: boolean;
  /** Today's Word of the Day, or null before it is chosen. */
  chosen?: string | null;
  mornings?: Record<string, string>;
} = {}) {
  // 25 December 2026, 21:00 in Kyiv.
  const { clock } = fakeClock('2026-12-25T19:00:00Z');
  return createDailyWallpaper({
    edition: { isFeatureEnabled: (feature) => on && feature === 'dailyWallpaper' },
    clock,
    wordOfTheDay: {
      chosen: () =>
        chosen === null ? undefined : { wordId: chosen, date: { year: 2026, month: 12, day: 25 } },
    },
    morningWordOf: (date: LocalDate) => Promise.resolve(mornings[dateKeyOf(date)]),
    planned: createSubject(),
    entryCard: (entryId) => Promise.resolve(cards.get(entryId)),
  });
}

describe('the daily wallpaper', () => {
  it("lists today's Word of the Day, then the Reserved morning Word of each coming day it knows", async () => {
    const days = await dailyWallpaper({
      mornings: { '2026-12-26': 'w2', '2026-12-28': 'w4', '2027-01-01': 'w2', '2027-01-02': 'w4' },
    }).days();

    expect(days?.map(({ date, card }) => [date, card.entryId])).toEqual([
      ['2026-12-25', 'today'],
      ['2026-12-26', 'w2'],
      ['2026-12-28', 'w4'],
      ['2027-01-01', 'w2'],
    ]);
  });

  it('chooses no Word for today and leaves out what is not a Word', async () => {
    const days = await dailyWallpaper({
      chosen: null,
      mornings: { '2026-12-26': 'c1', '2026-12-27': 'gone', '2026-12-29': 'w2' },
    }).days();

    expect(days?.map(({ date }) => date)).toEqual(['2026-12-29']);
  });

  it('is undefined while its Feature Switch is off', async () => {
    expect(await dailyWallpaper({ on: false }).days()).toBeUndefined();
  });
});
