import { describe, expect, it } from 'vitest';

import type { Word } from '@slovo/contracts';

import { openComposition, type Composition, type FeedCard } from '../index';
import type { Feed } from './feed';
import { createMemoryContentPort } from '../testing';
import { fakeClock, randomOf, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

const words: readonly Word[] = Array.from({ length: 20 }, (_, index) =>
  word(`w_${String(index).padStart(2, '0')}`),
);

/** 09:00 in Kyiv on the local day `date` (`YYYY-MM-DD`). */
const morningOf = (date: string) => `${date}T09:00:00+03:00`;

/** The Core composition of one app run on the day, over the records, so the user state survives between runs. */
async function run({
  records,
  on,
  firstWeek = true,
  statistics = false,
}: {
  records: Map<string, string>;
  on: string;
  firstWeek?: boolean;
  statistics?: boolean;
}): Promise<Composition & { advance: (ms: number) => void }> {
  const { clock, advance } = fakeClock(morningOf(on));
  const app = await openComposition({
    content: createMemoryContentPort({ words }),
    edition: testEdition({
      isFeatureEnabled: (feature) =>
        (feature === 'firstWeek' && firstWeek) || (feature === 'statistics' && statistics),
      userSettingDefaults: {
        mix: { kinds: { correction: false, idiom: false, synonymRow: false, tip: false } },
      },
    }),
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock,
    random: randomOf(0.25),
  });
  return Object.assign(app, { advance });
}

/** The Feed's first `count` cards, asking for the next card until there are that many. */
async function firstCards(feed: Feed, count: number): Promise<readonly FeedCard[]> {
  while (feed.cards.length < count) {
    if ((await feed.next()) === undefined) break;
  }
  return feed.cards.slice(0, count);
}

/** The day of the first week the Feed's first cards show a first-week card of, if any. */
async function firstWeekDayOn(records: Map<string, string>, on: string, firstWeek = true) {
  const cards = await firstCards((await run({ records, on, firstWeek })).feed, 4);
  return cards.flatMap((card) =>
    card.kind === 'notice' && card.notice === 'firstWeek' ? [card.firstWeekDay] : [],
  )[0];
}

/** Records of a reader who finishes the onboarding on the local day `on`. */
async function newReader(on: string): Promise<Map<string, string>> {
  const records = new Map<string, string>();
  const app = await run({ records, on });
  await app.onboarding.finish();
  return records;
}

// Spec #832: one intro card a day on the first 7 Active Days after onboarding.
describe('The first week', () => {
  it('gives a new reader the card of day 1 on the second card of the day they finish the onboarding', async () => {
    const records = await newReader('2026-11-02');

    const cards = await firstCards((await run({ records, on: '2026-11-02' })).feed, 3);

    expect(cards[0]?.kind).toBe('word');
    expect(cards[1]).toMatchObject({ kind: 'notice', notice: 'firstWeek', firstWeekDay: 1 });
    expect(cards[2]?.kind).toBe('word');
  });

  it('counts its days in Active Days, so a missed calendar day eats no card', async () => {
    const records = await newReader('2026-11-02');

    // Opened on the 2nd, the 3rd and the 7th, then on the 8th to the 11th.
    const days = [];
    for (const on of ['03', '07', '08', '09', '10', '11', '12', '13']) {
      days.push(await firstWeekDayOn(records, `2026-11-${on}`));
    }

    expect(days).toEqual([2, 3, 4, 5, 6, 7, undefined, undefined]);
  });

  // Ticket #2752: the seventh card names the Streak itself, the route no longer reads it.
  it('names the Streak on the seventh card while statistics are on, and on no other card', async () => {
    const records = await newReader('2026-11-02');
    const cardOn = async (on: string, statistics: boolean) => {
      const app = await run({ records, on, statistics });
      const cards = await firstCards(app.feed, 4);
      return { app, card: cards.find((card) => card.kind === 'notice') };
    };

    for (const on of ['03', '04', '05', '06', '07']) {
      expect((await cardOn(`2026-11-${on}`, true)).card).toMatchObject({ streak: undefined });
    }
    const { app, card } = await cardOn('2026-11-08', true);

    expect(card).toMatchObject({ firstWeekDay: 7, streak: app.progress.state.streak });
    expect(app.progress.state.streak).toBe(7);
  });

  it('names no Streak on the seventh card while statistics are off', async () => {
    const records = await newReader('2026-11-02');
    for (const on of ['03', '04', '05', '06', '07']) await run({ records, on: `2026-11-${on}` });

    const cards = await firstCards((await run({ records, on: '2026-11-08' })).feed, 4);

    expect(cards.find((card) => card.kind === 'notice')).toMatchObject({
      firstWeekDay: 7,
      streak: undefined,
    });
  });

  it('never brings a closed card back, though the reader opens the app again that day', async () => {
    const records = await newReader('2026-11-02');
    const app = await run({ records, on: '2026-11-02' });
    await firstCards(app.feed, 3);

    await app.feed.show(0);
    await app.feed.show(1);
    app.advance(1000);
    await app.feed.show(2);

    expect(await firstWeekDayOn(records, '2026-11-02')).toBeUndefined();
    expect(await firstWeekDayOn(records, '2026-11-03')).toBe(2);
  });

  it('never brings a closed card back when the reader hides the Entry after it (QA 10.12)', async () => {
    const records = await newReader('2026-11-02');
    const app = await run({ records, on: '2026-11-02' });
    await firstCards(app.feed, 3);
    await app.feed.show(0);
    await app.feed.show(1);
    app.advance(1000);
    await app.feed.show(2);
    const onScreen = app.feed.cards[2]?.entryId;
    if (onScreen === undefined) throw new Error('No Entry on the third card.');

    await app.hide({ kind: 'entry', entryId: onScreen });
    await firstCards(app.feed, app.feed.position + 3);

    const after = app.feed.cards.slice(app.feed.position);
    expect(after.some((card) => card.kind === 'notice' && card.notice === 'firstWeek')).toBe(false);
  });

  it('gives an existing reader, who finished the onboarding before it, no card', async () => {
    const records = new Map<string, string>();
    await run({ records, on: '2026-10-20' });
    records.set('onboarding.finished', JSON.stringify(new Date(morningOf('2026-10-20'))));

    expect(await firstWeekDayOn(records, '2026-10-20')).toBeUndefined();
    expect(await firstWeekDayOn(records, '2026-10-21')).toBeUndefined();
  });

  it('gives no card while its Feature Switch is off, and goes on by Active Days once it is on', async () => {
    const records = await newReader('2026-11-02');

    expect(await firstWeekDayOn(records, '2026-11-02', false)).toBeUndefined();
    expect(await firstWeekDayOn(records, '2026-11-03', false)).toBeUndefined();
    expect(await firstWeekDayOn(records, '2026-11-04')).toBe(3);
  });
});
