import { describe, expect, it } from 'vitest';

import { openComposition, type FeatureSwitch } from '../index';
import { type XpRecord } from '../progress/records';
import { createMemoryContentPort } from '../testing';
import { fakeClock, seededRandom, settle, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';

// Office card seo-004: the system request for an App Store rating, after a
// solved Daily Crossword or on the fifth Active Day in a row; never on the
// day of the first launch, never after an error, at most once in 120 days.

const content = createMemoryContentPort({
  categories: [{ id: 'test', displayName: 'Test', description: 'Test.', tone: 'loud' }],
  words: Array.from({ length: 20 }, (_, index) => word(`w_${String(index)}`)),
});
const ALL_ON: readonly FeatureSwitch[] = ['game', 'xpLog', 'storeReview'];
const TODAY = '2026-10-14';
const DAY = 24 * 60 * 60 * 1000;

const at = (date: string) => new Date(`${date}T08:00:00+03:00`).toISOString();
const xp = (date: string): XpRecord => ({
  kind: 'xp',
  date,
  at: at(date),
  source: 'game-round',
  amount: 5, // an Active Day takes 5 XP
});
/** The local dates of the `count` days ending `daysBack` days before today. */
const daysInARow = (count: number, daysBack = 0) =>
  Array.from({ length: count }, (_, index) =>
    new Date(Date.parse(`${TODAY}T12:00:00Z`) - (daysBack + index) * DAY)
      .toISOString()
      .slice(0, 10),
  );

async function run({
  onboardingFinished = '2026-10-01',
  activeDays = [],
  off = [],
}: {
  /** The local date the onboarding was finished on; none, never. */
  onboardingFinished?: string | null;
  activeDays?: readonly string[];
  off?: readonly FeatureSwitch[];
} = {}) {
  const records = new Map<string, string>();
  const seeded = await openUserState({ port: createMemoryUserStatePort(records) });
  if (onboardingFinished !== null) {
    await seeded.write(userStateRecords.onboardingFinished.change(at(onboardingFinished)));
  }
  for (const [index, date] of activeDays.entries()) {
    await seeded.write(userStateRecords.xpLog.record(`seeded-${String(index)}`).change(xp(date)));
  }
  const time = fakeClock(`${TODAY}T09:00:00+03:00`);
  const app = await openComposition({
    content,
    edition: testEdition({
      isFeatureEnabled: (feature) => ALL_ON.includes(feature) && !off.includes(feature),
    }),
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock: time.clock,
    random: seededRandom(7),
  });
  await settle();
  return { storeReview: app.storeReview, time };
}

const noError = { errorMet: false };

describe('the App Store rating request', () => {
  it('asks after a solved Daily Crossword, then not again the same day', async () => {
    const { storeReview } = await run();

    expect(await storeReview.ask('crosswordSolved', noError)).toBe(true);
    expect(await storeReview.ask('crosswordSolved', noError)).toBe(false);
  });

  it('never asks on the day of the first launch, nor before the onboarding is finished', async () => {
    expect(
      await (await run({ onboardingFinished: TODAY })).storeReview.ask('crosswordSolved', noError),
    ).toBe(false);
    expect(
      await (await run({ onboardingFinished: null })).storeReview.ask('crosswordSolved', noError),
    ).toBe(false);
  });

  it('never asks after an error, and an error does not use up the ask', async () => {
    const { storeReview } = await run();

    expect(await storeReview.ask('crosswordSolved', { errorMet: true })).toBe(false);
    expect(await storeReview.ask('crosswordSolved', noError)).toBe(true);
  });

  it('asks at most once in 120 days', async () => {
    const { storeReview, time } = await run();
    expect(await storeReview.ask('crosswordSolved', noError)).toBe(true);

    time.advance(119 * DAY);
    expect(await storeReview.ask('crosswordSolved', noError)).toBe(false);
    time.advance(DAY);
    expect(await storeReview.ask('crosswordSolved', noError)).toBe(true);
  });

  it('keeps the last ask on the device across an app run', async () => {
    const records = new Map<string, string>();
    const open = async () => {
      const userState = await openUserState({ port: createMemoryUserStatePort(records) });
      await userState.write(userStateRecords.onboardingFinished.change(at('2026-10-01')));
      return openComposition({
        content,
        edition: testEdition({ isFeatureEnabled: (feature) => ALL_ON.includes(feature) }),
        userState,
        clock: fakeClock(`${TODAY}T09:00:00+03:00`).clock,
        random: seededRandom(7),
      });
    };

    expect(await (await open()).storeReview.ask('crosswordSolved', noError)).toBe(true);
    expect(await (await open()).storeReview.ask('crosswordSolved', noError)).toBe(false);
  });

  it('asks on the fifth Active Day in a row once today is kept', async () => {
    const { storeReview } = await run({ activeDays: daysInARow(5) });

    expect(await storeReview.ask('fifthStreakDay', noError)).toBe(true);
  });

  it('does not ask on another day of the Streak, nor before today is kept', async () => {
    for (const activeDays of [daysInARow(4), daysInARow(6), daysInARow(5, 1)]) {
      const { storeReview } = await run({ activeDays });
      expect(await storeReview.ask('fifthStreakDay', noError)).toBe(false);
    }
  });

  it('never asks with the storeReview Feature Switch off', async () => {
    const { storeReview } = await run({ activeDays: daysInARow(5), off: ['storeReview'] });

    expect(await storeReview.ask('crosswordSolved', noError)).toBe(false);
    expect(await storeReview.ask('fifthStreakDay', noError)).toBe(false);
  });
});
