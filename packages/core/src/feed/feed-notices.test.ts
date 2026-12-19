import { describe, expect, it, vi } from 'vitest';

import type { SynonymRow, Tip, Word } from '@slovo/contracts';

import {
  openComposition,
  type Composition,
  type FeedCard,
  type FeedNotice,
  type FeatureSwitch,
  type EntryRowModel,
  type WeeklyRecapModel,
  type WordCardModel,
} from '../index';
import type { Feed } from './feed';
import { type FeedNoticeContent, type FeedNotices } from './feed-notices';
import { dateKeyOf } from '../local-date';
import { totalFor } from '../progress/levels';
import { createMemoryContentPort } from '../testing';
import { correction, fakeClock, idiom, randomOf, settle, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState, type UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';

const words: readonly Word[] = Array.from({ length: 30 }, (_, index) =>
  word(`w_${String(index).padStart(2, '0')}`),
);

/** The card Yesterday shows: that of a Word, as the Feed Notices of these tests need no more. */
const yesterdaysWord: WordCardModel = {
  kind: 'word',
  wordId: 'w_00',
  lemma: '00',
  stressedVowels: [],
  partOfSpeech: 'noun',
  gender: undefined,
  primaryDefinition: 'The meaning of 00.',
  example: undefined,
  synonyms: [],
  antonyms: [],
  registers: [],
  region: undefined,
  history: undefined,
  categoryId: 'test',
  categoryName: undefined,
  details: undefined,
  linkedCorrections: [],
  synonymRow: undefined,
  sourceNames: [],
};

/** The numbers a Weekly Recap of these tests shows. */
const recap: WeeklyRecapModel = {
  firstDay: { year: 2026, month: 10, day: 19 },
  lastDay: { year: 2026, month: 10, day: 25 },
  seen: 1,
  saved: 0,
  streak: 1,
};

/** The row the Community Word of these tests shows: that of `w_00`. */
const communityRow: EntryRowModel = {
  kind: 'word',
  entryId: 'w_00',
  title: '00',
  secondLine: 'The meaning of 00.',
  labelKey: 'word',
  spoken: '00, The meaning of 00.',
  partOfSpeech: 'noun',
  gender: undefined,
  registers: [],
  rarity: 3,
};

const synonymRows: readonly SynonymRow[] = Array.from({ length: 3 }, (_, index) => ({
  kind: 'synonymRow',
  id: `r_${String(index)}`,
  dominant: { text: 'іти', stress: [2] },
  meaning: 'Рухатися пішки.',
  members: [
    { text: 'простувати', stress: [6] },
    { text: 'чимчикувати', stress: [6] },
  ],
  sources: [{ title: 'Test source' }],
  retired: false,
}));

const tips: readonly Tip[] = Array.from({ length: 3 }, (_, index) => ({
  kind: 'tip',
  id: `t_${String(index)}`,
  title: 'Котра година?',
  nonStandardForm: 'Скільки час?',
  standardForm: 'Котра година?',
  explanation: 'Про час питають «котра година».',
  sources: [{ title: 'Test source' }],
  gameQuestion: {
    prompt: 'Як запитати про час?',
    rightAnswer: 'Котра година?',
    wrongAnswers: ['Скільки час?', 'Скільки годин?', 'Який час?'],
  },
  retired: false,
}));

const dayOne = '2026-10-11T09:00:00+03:00';
const dayTwo = '2026-10-12T09:00:00+03:00';

/** A fake that gives the same Feed Notices every day, as the features that make them will. */
const fakeNotices = (notices: readonly FeedNotice[]): FeedNotices => ({
  forDay: () => Promise.resolve(notices.map(contentOf)),
});

/**
 * What the Feed Notice shows; a first-week card, that of day 1; Yesterday,
 * the card of `w_00`; the Community Word, the card of `w_00` with 3 adds;
 * «Ціль дня виконано!», a goal of 10 with `w_00`.
 */
const contentOf = (notice: FeedNotice): FeedNoticeContent => {
  if (notice === 'firstWeek') return { notice, firstWeekDay: 1, streak: undefined };
  if (notice === 'weeklyRecap') return { notice, recap, folded: false, yesterday: undefined };
  if (notice === 'yesterday')
    return { notice, word: yesterdaysWord, quiz: { meanings: ['a', 'b', 'c'], right: 0 } };
  if (notice === 'communityWord') return { notice, row: communityRow, adds: 3 };
  if (notice === 'levelMilestone') return { notice, milestone: 5, level: 5, name: 'Sprout' };
  if (notice === 'goalReached')
    return { notice, goal: 10, words: [{ entryId: 'w_00', lemma: '00' }], streak: undefined };
  return { notice };
};

/** The Core composition of one app run on the day, over the records, so the user state survives between runs. */
async function run({
  records,
  at,
  feedNotices,
  switches = ['knowledge', 'corrections', 'idioms', 'synonymRows', 'tips'],
}: {
  records: Map<string, string>;
  at: string;
  feedNotices?: FeedNotices;
  switches?: readonly FeatureSwitch[];
}): Promise<Composition & { advance: (ms: number) => void; userState: UserState }> {
  const { clock, advance } = fakeClock(at);
  const userState = await openUserState({ port: createMemoryUserStatePort(records) });
  const app = await openComposition({
    content: createMemoryContentPort({
      words,
      corrections: [0, 1, 2].map((index) => correction(`c_${String(index)}`)),
      idioms: [0, 1, 2].map((index) => idiom(`i_${String(index)}`)),
      synonymRows,
      tips,
    }),
    edition: testEdition({
      isFeatureEnabled: (feature) => switches.includes(feature),
    }),
    userState,
    clock,
    random: randomOf(0.25),
    ...(feedNotices === undefined ? {} : { feedNotices }),
  });
  return Object.assign(app, { advance, userState });
}

/** The Feed's first `count` cards, asking for the next card until there are that many. */
async function firstCards(feed: Feed, count: number): Promise<readonly FeedCard[]> {
  while (feed.cards.length < count) {
    if ((await feed.next()) === undefined) break;
  }
  return feed.cards.slice(0, count);
}

/** What each card shows: its Entry's id, or the Feed Notice. */
const shownBy = (cards: readonly FeedCard[]) =>
  cards.map((card) => (card.kind === 'notice' ? card.notice : card.entryId));

/** Records with a Word, a Correction, an Idiom, a Synonym Row and a Tip marked «Не знаю» on day one, so due on day two. */
async function withDueEntries(): Promise<Map<string, string>> {
  const records = new Map<string, string>();
  const app = await run({ records, at: dayOne });
  for (const id of ['w_20', 'c_2', 'i_2', 'r_2', 't_2']) await app.knowledge.tap(id, 'unknown');
  return records;
}

// Spec #832: Feed Notices take no turn and make nothing Seen.
describe('Feed Notices', () => {
  it('come from the second card and leave the turns of every kind and of Review where they were', async () => {
    const records = await withDueEntries();
    const without = await firstCards(
      (await run({ records: new Map(records), at: dayTwo })).feed,
      40,
    );
    const feedNotices = fakeNotices(['yesterday']);

    const cards = await firstCards(
      (await run({ records: new Map(records), at: dayTwo, feedNotices })).feed,
      41,
    );

    expect(cards[1]).toMatchObject({ kind: 'notice', notice: 'yesterday' });
    expect(cards.filter((card) => card.kind === 'notice')).toHaveLength(1);
    expect(shownBy(cards.filter((card) => card.kind !== 'notice'))).toEqual(shownBy(without));
    expect(cards.some((card) => 'review' in card && card.review === true)).toBe(true);
  });

  it('take a card each in the order Weekly Recap, Community Word, first-week card, then «Може, на сьогодні досить?», Yesterday on the Weekly Recap’s page', async () => {
    const feedNotices = fakeNotices([
      'enoughForToday',
      'yesterday',
      'firstWeek',
      'communityWord',
      'weeklyRecap',
    ]);

    const cards = await firstCards(
      (await run({ records: new Map(), at: dayOne, feedNotices })).feed,
      6,
    );

    expect(shownBy(cards.slice(1, 5))).toEqual([
      'weeklyRecap',
      'communityWord',
      'firstWeek',
      'enoughForToday',
    ]);
    expect(cards[1]).toMatchObject({ yesterday: { notice: 'yesterday' } });
    expect(cards[5]?.kind).toBe('word');
  });

  it('give the Word of the Day the first card and the three notices of the day cards 2, 3 and 4, and «Може, на сьогодні досить?» the card after the limit', async () => {
    const limit = 3;
    const opened: { history?: Composition['history'] } = {};
    const feedNotices: FeedNotices = {
      forDay: () =>
        Promise.resolve(
          (
            [
              'yesterday',
              'communityWord',
              'firstWeek',
              ...(new Set((opened.history?.list ?? []).map(({ entryId }) => entryId)).size >= limit
                ? (['enoughForToday'] as const)
                : []),
            ] as const
          ).map(contentOf),
        ),
    };
    const app = await run({ records: new Map(), at: dayOne, feedNotices });
    opened.history = app.history;
    // The card on screen once leaving the one before it made the limit's Entry Seen.
    let onScreenAtLimit: number | undefined;

    for (let position = 0; position < 12; position += 1) {
      await app.feed.show(position);
      if (onScreenAtLimit === undefined && app.history.list.length >= limit)
        onScreenAtLimit = position;
      app.advance(1000);
    }

    const cards = app.feed.cards;
    expect(cards[0]?.kind === 'word' && cards[0].wordOfTheDay !== undefined).toBe(true);
    expect(shownBy(cards.slice(1, 4))).toEqual(['communityWord', 'firstWeek', 'yesterday']);
    expect(onScreenAtLimit).toBeDefined();
    expect(
      cards.findIndex((card) => card.kind === 'notice' && card.notice === 'enoughForToday'),
    ).toBe((onScreenAtLimit ?? 0) + 1);
  });

  it('make nothing Seen, however long they stay on screen', async () => {
    const records = new Map<string, string>();
    const app = await run({ records, at: dayOne, feedNotices: fakeNotices(['yesterday']) });
    await firstCards(app.feed, 3);
    const before = new Map(records);

    await app.feed.show(1);
    app.advance(60_000);
    await app.feed.show(undefined);

    expect([...records.keys()].filter((key) => key.startsWith('feed.seen.'))).toEqual(
      [...before.keys()].filter((key) => key.startsWith('feed.seen.')),
    );
  });

  it('close for the local day once swiped past, and come again the next day', async () => {
    const records = new Map<string, string>();
    const feedNotices = fakeNotices(['firstWeek', 'yesterday']);
    const app = await run({ records, at: dayOne, feedNotices });
    await firstCards(app.feed, 3);

    await app.feed.show(0);
    await app.feed.show(1);
    app.advance(1000);
    await app.feed.show(2);

    const later = await firstCards((await run({ records, at: dayOne, feedNotices })).feed, 4);
    expect(shownBy(later).filter((shown) => !shown?.startsWith('w_'))).toEqual(['yesterday']);
    const tomorrow = await firstCards((await run({ records, at: dayTwo, feedNotices })).feed, 3);
    expect(shownBy(tomorrow.slice(1, 3))).toEqual(['firstWeek', 'yesterday']);
  });

  it('close each for the day, so two swiped past on one day both stay closed', async () => {
    const records = new Map<string, string>();
    const feedNotices = fakeNotices(['firstWeek', 'yesterday']);
    const app = await run({ records, at: dayOne, feedNotices });
    await firstCards(app.feed, 4);

    for (const position of [0, 1, 2, 3]) await app.feed.show(position);

    const later = await firstCards((await run({ records, at: dayOne, feedNotices })).feed, 4);
    expect(later.some((card) => card.kind === 'notice')).toBe(false);
  });

  it('leave a Yesterday that comes after a Weekly Recap shown alone to come on its own', async () => {
    let yesterdayDue = false;
    const feedNotices: FeedNotices = {
      forDay: () =>
        Promise.resolve(
          (yesterdayDue ? (['weeklyRecap', 'yesterday'] as const) : (['weeklyRecap'] as const)).map(
            contentOf,
          ),
        ),
    };
    const app = await run({ records: new Map(), at: dayOne, feedNotices });
    await firstCards(app.feed, 3);
    expect(shownBy(app.feed.cards)[1]).toBe('weeklyRecap');
    expect(app.feed.cards[2]?.kind).toBe('word');

    yesterdayDue = true;
    for (const position of [0, 1, 2]) await app.feed.show(position);

    expect(shownBy(app.feed.cards)).toContain('yesterday');
  });

  it('stay open when the app goes to the background on one', async () => {
    const records = new Map<string, string>();
    const feedNotices = fakeNotices(['yesterday']);
    const app = await run({ records, at: dayOne, feedNotices });
    await firstCards(app.feed, 2);

    await app.feed.show(1);
    await app.feed.show(undefined);

    const later = await firstCards((await run({ records, at: dayOne, feedNotices })).feed, 3);
    expect(later.some((card) => card.kind === 'notice')).toBe(true);
  });

  it('keep the next Entry ready behind a Feed Notice, so the next swipe never waits', async () => {
    const app = await run({
      records: new Map(),
      at: dayOne,
      feedNotices: fakeNotices(['yesterday']),
    });

    await app.feed.show(0);

    expect(app.feed.cards.map((card) => card.kind)).toEqual(['word', 'notice', 'word']);
  });
});

// The Feed asks for the Feed Notices of the day the composition turned to.
describe('The Feed Notices of a day', () => {
  it('are those of the day the composition turned to, not of the clock, until the app comes back', async () => {
    const asked: string[] = [];
    const feedNotices: FeedNotices = {
      forDay: (day) => {
        asked.push(dateKeyOf(day));
        return Promise.resolve([]);
      },
    };
    const app = await run({ records: new Map(), at: '2026-10-11T23:58:00+03:00', feedNotices });
    await firstCards(app.feed, 3);
    app.advance(5 * 60_000);
    await firstCards(app.feed, 5);

    expect(new Set(asked)).toEqual(new Set(['2026-10-11']));

    asked.length = 0;
    await app.resume();
    await firstCards(app.feed, app.feed.cards.length + 3);

    expect(new Set(asked)).toEqual(new Set(['2026-10-12']));
  });

  it('take one card each, those the Core makes in their order among those of other features', async () => {
    const records = new Map<string, string>();
    const open = async () => {
      const { clock } = fakeClock(dayOne);
      return openComposition({
        content: createMemoryContentPort({ words }),
        edition: testEdition({ isFeatureEnabled: (feature) => feature === 'firstWeek' }),
        userState: await openUserState({ port: createMemoryUserStatePort(records) }),
        clock,
        random: randomOf(0.25),
        feedNotices: fakeNotices(['yesterday', 'communityWord']),
      });
    };
    await (await open()).onboarding.finish();

    const cards = await firstCards((await open()).feed, 5);

    expect(shownBy(cards.slice(1, 4))).toEqual(['communityWord', 'firstWeek', 'yesterday']);
    expect(cards[4]?.kind).toBe('word');
  });
});

/** Adds `amount` XP from a Game Round on the local day `date` to the records. */
async function earn(records: Map<string, string>, date: string, amount: number) {
  const userState = await openUserState({ port: createMemoryUserStatePort(records) });
  await userState.write(
    userStateRecords.xpLog.record(`seeded-${date}`).change({
      kind: 'xp',
      date,
      at: new Date(`${date}T08:00:00+03:00`).toISOString(),
      source: 'game-round',
      amount,
    }),
  );
}

// ADR 0066: a level milestone, once closed, never comes back on this device.
describe('A closed level milestone', () => {
  const levelsOn: readonly FeatureSwitch[] = ['xpLog', 'levels'];

  /** One app run at 09:00 on the local day `date`, which swipes past the Feed Notices among its first cards. */
  async function swipePastNotices(
    records: Map<string, string>,
    date: string,
    feedNotices?: FeedNotices,
  ): Promise<readonly (string | undefined)[]> {
    const app = await run({
      records,
      at: `${date}T09:00:00+03:00`,
      switches: levelsOn,
      ...(feedNotices === undefined ? {} : { feedNotices }),
    });
    const cards = await firstCards(app.feed, 3);
    for (const position of [0, 1, 2]) await app.feed.show(position);
    return shownBy(cards);
  }

  const milestone = 'levelMilestone';

  it('stays closed when a higher one is closed after it', async () => {
    const records = new Map<string, string>();
    await earn(records, '2026-10-13', 306);
    expect(await swipePastNotices(records, '2026-10-13')).toContain(milestone);
    await earn(records, '2026-10-14', 500);
    expect(await swipePastNotices(records, '2026-10-14')).toContain(milestone);

    expect(await swipePastNotices(records, '2026-10-15')).not.toContain(milestone);
  });

  it('stays closed when another Feed Notice is closed after it', async () => {
    const records = new Map<string, string>();
    await earn(records, '2026-10-13', 306);
    expect(await swipePastNotices(records, '2026-10-13')).toContain(milestone);
    expect(await swipePastNotices(records, '2026-10-14', fakeNotices(['firstWeek']))).toContain(
      'firstWeek',
    );

    expect(await swipePastNotices(records, '2026-10-15')).not.toContain(milestone);
  });
});

// Owner decision 02.12: of the level milestones reached together, only the highest comes.
describe('Level milestones reached together', () => {
  const levelsOn: readonly FeatureSwitch[] = ['xpLog', 'levels'];

  /** One app run at 09:00 on the local day `date`, which swipes past its first cards: the level milestones it showed. */
  async function milestonesShown(records: Map<string, string>, date: string) {
    const app = await run({ records, at: `${date}T09:00:00+03:00`, switches: levelsOn });
    const cards = await firstCards(app.feed, 3);
    for (const position of [0, 1, 2]) await app.feed.show(position);
    return cards.flatMap((card) =>
      card.kind === 'notice' && card.notice === 'levelMilestone' ? [card.milestone] : [],
    );
  }

  it('shows only the highest, and the lower ones never come after it', async () => {
    const records = new Map<string, string>();
    await earn(records, '2026-10-13', 1_000_000);

    expect(await milestonesShown(records, '2026-10-13')).toEqual([20]);
    expect(await milestonesShown(records, '2026-10-14')).toEqual([]);
    expect(await milestonesShown(records, '2026-10-15')).toEqual([]);
  });

  // App pass 06.12, bug 4: a reader on Level 25 read «Рівень 20 — Словолюб» in the Feed.
  it("says the reader's Level and its name, not the milestone's, once the reader is past it", async () => {
    const records = new Map<string, string>();
    await earn(records, '2026-10-13', 1_000_000);
    const app = await run({ records, at: '2026-10-13T09:00:00+03:00', switches: levelsOn });
    const reader = app.xpLog.state.level;
    expect(reader?.level).toBeGreaterThan(20);

    const cards = await firstCards(app.feed, 3);

    expect(cards).toContainEqual(
      expect.objectContaining({
        notice: 'levelMilestone',
        milestone: 20,
        level: reader?.level,
        name: reader?.name,
      }),
    );
  });

  // Ticket #2752: the card keeps up with the reader's Level, the route no longer does.
  it("says the reader's Level as it rises after the card got ready", async () => {
    const records = new Map<string, string>();
    await earn(records, '2026-10-13', totalFor(testEdition().levels, 5));
    const app = await run({ records, at: '2026-10-13T09:00:00+03:00', switches: levelsOn });
    const cards = await firstCards(app.feed, 3);
    const at = cards.findIndex(
      (card) => card.kind === 'notice' && card.notice === 'levelMilestone',
    );
    expect(cards[at]).toMatchObject({ milestone: 5, level: 5 });
    await app.feed.show(at);

    for (let tries = 0; tries < 2000 && (app.xpLog.state.level?.level ?? 0) < 6; tries += 1) {
      const award = app.xpLog.award({ source: 'quick-question' });
      await app.userState.write(award.changes);
      award.commit();
    }
    expect(app.xpLog.state.level?.level).toBe(6);

    await vi.waitFor(() => {
      expect(app.feed.cards[at]).toMatchObject({
        notice: 'levelMilestone',
        milestone: 5,
        level: 6,
        name: app.xpLog.state.level?.name,
      });
    });
  });

  it('still shows each one when they are reached one by one', async () => {
    const records = new Map<string, string>();
    await earn(records, '2026-10-13', 306);
    expect(await milestonesShown(records, '2026-10-13')).toEqual([5]);
    await earn(records, '2026-10-14', 1_000_000);

    expect(await milestonesShown(records, '2026-10-14')).toEqual([20]);
    expect(await milestonesShown(records, '2026-10-15')).toEqual([]);
  });
});

// A Daily Goal chosen in Settings answers its question waiting in the Feed.
describe('A Feed Notice gone stale', () => {
  /** The app of a reader who finished the onboarding before it asked a Daily Goal, with the Daily Goal question in its Feed. */
  async function withGoalQuestion() {
    const records = new Map<string, string>();
    const userState = await openUserState({ port: createMemoryUserStatePort(records) });
    await userState.write(userStateRecords.onboardingFinished.change('2026-01-10T09:00:00.000Z'));
    const app = await run({
      records,
      at: dayOne,
      switches: ['laterQuestions', 'xpLog', 'dailyGoal'],
    });
    await firstCards(app.feed, 3);
    expect(shownBy(app.feed.cards)).toContain('wordGoalChoice');
    return app;
  }

  it('leaves the Feed it waits in, with no swipe, the moment the reader chooses a Daily Goal in Settings', async () => {
    const app = await withGoalQuestion();
    await app.feed.show(0);

    await app.xpLog.setDailyGoal(10);
    await settle();

    expect(shownBy(app.feed.cards)).not.toContain('wordGoalChoice');
    expect(app.feed.cards[0]?.kind).toBe('word');
  });

  it("stays on the reader's screen, which a swipe closes", async () => {
    const app = await withGoalQuestion();
    const onScreen = shownBy(app.feed.cards).indexOf('wordGoalChoice');
    await app.feed.show(onScreen);

    await app.xpLog.setDailyGoal(10);
    await settle();

    expect(shownBy(app.feed.cards)[app.feed.position]).toBe('wordGoalChoice');
  });
});
