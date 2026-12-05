import { describe, expect, it } from 'vitest';

import type { Word } from '@slovo/contracts';
import { createApiClient } from '@slovo/contracts/api';
import { answeringWith } from '@slovo/contracts/api/test-support';

import { openComposition, type FeedCard } from '../index';
import type { Feed } from './feed';
import { createFakeBackend, type FakeBackend, createMemoryContentPort } from '../testing';
import { fakeClock, randomOf, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

const words: readonly Word[] = [
  ...Array.from({ length: 20 }, (_, index) => word(`w_${String(index).padStart(2, '0')}`)),
  word('w_retired', { retired: true }),
];

const lastWednesday = '2026-10-21T09:00:00+03:00';
const monday = '2026-10-26T09:00:00+03:00';
const mondayPastMidnight = '2026-10-26T00:30:00+02:00';
const mondayEvening = '2026-10-26T21:00:00+03:00';
const tuesday = '2026-10-27T09:00:00+03:00';

const ON = ['weeklyRecap', 'communityCounters', 'communityWord'];

/** The Core composition of one app run at `at`, over the records, so the user state survives between runs. */
async function run({
  records,
  at,
  api,
  features = ON,
  zone = 'Europe/Kyiv',
}: {
  records: Map<string, string>;
  at: string;
  /** The reader's time zone. */
  zone?: string;
  api?: FakeBackend;
  features?: readonly string[];
}) {
  const { clock, advance } = fakeClock(at, zone);
  const app = await openComposition({
    content: createMemoryContentPort({ words }),
    edition: testEdition({
      isFeatureEnabled: (feature) => features.includes(feature),
      userSettingDefaults: {
        mix: { kinds: { correction: false, idiom: false, synonymRow: false, tip: false } },
      },
    }),
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock,
    random: randomOf(0.25),
    ...(api === undefined ? {} : { backend: api.backend }),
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

/** What each card shows: its Entry's id, or the Feed Notice. */
const shownBy = (cards: readonly FeedCard[]) =>
  cards.map((card) => (card.kind === 'notice' ? card.notice : card.entryId));

/** Records with an Active Day in the week before `monday`, so it has a Weekly Recap. */
async function withLastWeek(): Promise<Map<string, string>> {
  const records = new Map<string, string>();
  await run({ records, at: lastWednesday });
  return records;
}

/** A Community Word API that answers `w_07` with 12 adds. */
function apiOfWord(entryId = 'w_07') {
  const api = createFakeBackend();
  api.counters.answerCommunityWord({ entryId, adds: 12 });
  return api;
}

// Spec #886: the Community Word, a Feed Notice on a local Monday.
describe('The Community Word', () => {
  it('shows on a local Monday right after the Weekly Recap, with its Entry row and its adds', async () => {
    const app = await run({ records: await withLastWeek(), at: monday, api: apiOfWord() });

    const cards = await firstCards(app.feed, 4);

    expect(shownBy(cards.slice(1, 3))).toEqual(['weeklyRecap', 'communityWord']);
    expect(cards[2]).toMatchObject({
      kind: 'notice',
      notice: 'communityWord',
      adds: 12,
      row: await app.entryRow('w_07'),
    });
    expect(cards[2]).toMatchObject({ row: { kind: 'word', entryId: 'w_07' } });
    expect(cards[3]?.kind).toBe('word');
  });

  it('shows on a Monday without a Weekly Recap too', async () => {
    const app = await run({ records: new Map(), at: monday, api: apiOfWord() });

    const cards = await firstCards(app.feed, 3);

    expect(shownBy(cards)[1]).toBe('communityWord');
    expect(cards[2]?.kind).toBe('word');
  });

  it('is not there on a Tuesday, and the week is not even asked for', async () => {
    const api = apiOfWord();
    const app = await run({ records: await withLastWeek(), at: tuesday, api });

    const cards = await firstCards(app.feed, 4);

    expect(cards.some((card) => card.kind === 'notice')).toBe(false);
    expect(api.calls).toHaveLength(0);
  });

  it('is not there when nobody added anything', async () => {
    const app = await run({
      records: new Map(),
      at: monday,
      api: createFakeBackend(),
    });

    expect((await firstCards(app.feed, 4)).some((card) => card.kind === 'notice')).toBe(false);
  });

  it('is not there when its Entry is Hidden for the reader', async () => {
    const records = new Map<string, string>();
    const before = await run({ records, at: lastWednesday });
    await before.hide({ kind: 'entry', entryId: 'w_07' });

    const app = await run({ records, at: monday, api: apiOfWord() });

    const cards = await firstCards(app.feed, 4);
    expect(cards.some((card) => card.kind === 'notice' && card.notice === 'communityWord')).toBe(
      false,
    );
  });

  it('is not there when its Entry is Retired or not in the Language Pack', async () => {
    for (const entryId of ['w_retired', 'w_unknown']) {
      const app = await run({ records: new Map(), at: monday, api: apiOfWord(entryId) });

      expect((await firstCards(app.feed, 4)).some((card) => card.kind === 'notice')).toBe(false);
    }
  });

  it('is not there with the Feature Switch communityWord off, and the week is not asked for', async () => {
    const api = apiOfWord();
    const app = await run({
      records: new Map(),
      at: monday,
      api,
      features: ['weeklyRecap', 'communityCounters'],
    });

    expect((await firstCards(app.feed, 4)).some((card) => card.kind === 'notice')).toBe(false);
    expect(api.calls).toHaveLength(0);
  });

  it('is not there with the Feature Switch communityCounters off, even with communityWord on, and the week is not asked for', async () => {
    const api = apiOfWord();
    const app = await run({
      records: new Map(),
      at: monday,
      api,
      features: ['weeklyRecap', 'communityWord'],
    });

    expect((await firstCards(app.feed, 4)).some((card) => card.kind === 'notice')).toBe(false);
    expect(api.calls).toHaveLength(0);
  });

  it('keeps nothing and shows nothing when the backend answers out of shape', async () => {
    const records = new Map<string, string>();
    const api = createFakeBackend();
    // The client checks no answer, so a backend bug reaches the Core as it is.
    const backend = createApiClient({
      url: 'http://backend.test',
      fetch: answeringWith(200, '{ "communityWord": { "entryId": 42 } }'),
    });
    const app = await run({ records, at: monday, api: { ...api, backend } });

    expect((await firstCards(app.feed, 4)).some((card) => card.kind === 'notice')).toBe(false);
    expect([...records.keys()].filter((key) => key.startsWith('feed.communityWord'))).toEqual([]);
  });

  it('is gone for the day once swiped past', async () => {
    const records = new Map<string, string>();
    const api = apiOfWord();
    const app = await run({ records, at: monday, api });
    expect(shownBy(await firstCards(app.feed, 3))[1]).toBe('communityWord');

    await app.feed.show(0);
    await app.feed.show(1);
    app.advance(1000);
    await app.feed.show(2);

    const later = await run({ records, at: mondayEvening, api });
    expect((await firstCards(later.feed, 4)).some((card) => card.kind === 'notice')).toBe(false);
  });

  it('reads the week once a day, however often the app opens that day', async () => {
    const records = new Map<string, string>();
    const api = apiOfWord();
    await firstCards((await run({ records, at: monday, api })).feed, 3);

    const later = await firstCards((await run({ records, at: mondayEvening, api })).feed, 3);

    expect(shownBy(later)[1]).toBe('communityWord');
    expect(api.calls).toHaveLength(1);
  });

  // Audit 1.9: a week that could not be read is not asked for again in the app run, so no later card waits for the backend.
  it('asks once in an app run when the week could not be read, and again on the next run', async () => {
    const records = new Map<string, string>();
    const api = apiOfWord();
    api.failNext('offline');
    const app = await run({ records, at: monday, api });

    const cards = await firstCards(app.feed, 4);

    expect(cards.map((card) => card.kind)).toEqual(['word', 'word', 'word', 'word']);
    expect(api.calls).toHaveLength(1);

    const later = await firstCards((await run({ records, at: mondayEvening, api })).feed, 3);

    expect(shownBy(later)[1]).toBe('communityWord');
    expect(api.calls).toHaveLength(2);
  });

  it('asks once in an app run when the backend answers out of shape', async () => {
    const api = createFakeBackend();
    api.counters.answerCommunityWord({ entryId: 'w_07', adds: -1 });
    const app = await run({ records: new Map(), at: monday, api });

    await firstCards(app.feed, 4);

    expect(api.calls).toHaveLength(1);
  });

  it('does not show on a local Sunday west of UTC whose UTC date is already Monday, and shows once the local Monday starts', async () => {
    const records = new Map<string, string>();
    const api = apiOfWord();

    const sunday = await run({
      records,
      at: '2026-10-25T21:00:00-04:00',
      api,
      zone: 'America/New_York',
    });
    const onSunday = await firstCards(sunday.feed, 3);
    const callsOnSunday = api.calls.length;
    const mondayRun = await run({
      records,
      at: '2026-10-26T00:30:00-04:00',
      api,
      zone: 'America/New_York',
    });
    const onMonday = await firstCards(mondayRun.feed, 3);
    // Sunday was an Active Day, so the Weekly Recap comes first.

    expect(shownBy(onSunday)).not.toContain('communityWord');
    expect(callsOnSunday).toBe(0);
    expect(shownBy(onMonday.slice(1))).toEqual(['weeklyRecap', 'communityWord']);
  });

  it('waits for the backend’s UTC week to end, as just past a local midnight east of UTC, and asks on a later run that day', async () => {
    const records = new Map<string, string>();
    const api = apiOfWord();

    const early = await firstCards((await run({ records, at: mondayPastMidnight, api })).feed, 3);
    const later = await firstCards((await run({ records, at: monday, api })).feed, 3);

    expect(shownBy(early)).not.toContain('communityWord');
    expect(shownBy(later)[1]).toBe('communityWord');
    expect(api.calls).toHaveLength(1);
  });
});
