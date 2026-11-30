import { describe, expect, it } from 'vitest';

import type { Category, FeatureSwitch } from '@slovo/contracts';

import { openComposition, type AnalyticsPort, type Composition, type FeedCard } from '../index';
import { createMemoryContentPort } from '../testing';
import type { UserState } from '../user-state/user-state';
import { fakeClock, randomOf, settle, testEdition, word, analyticsInto } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';

const categories: readonly Category[] = [
  { id: 'nature', displayName: 'Nature', description: 'Nature.', tone: 'loud' },
  { id: 'people', displayName: 'People', description: 'People.', tone: 'loud' },
  { id: 'things', displayName: 'Things', description: 'Things.', tone: 'loud' },
];

const content = createMemoryContentPort({
  categories,
  words: categories.flatMap(({ id: categoryId }) =>
    Array.from({ length: 6 }, (_, index) =>
      word(`w_${categoryId}_${String(index)}`, { categoryId }),
    ),
  ),
});

/** 09:00 in Kyiv on the local day `date` (`YYYY-MM-DD`). */
const morningOf = (date: string) => `${date}T09:00:00+03:00`;

/** Every Feature Switch on but those in `off`. */
const switchesBut =
  (off: readonly FeatureSwitch[]) =>
  (feature: FeatureSwitch): boolean =>
    !off.includes(feature);

/** The Core composition of one app run on the day `on`, over the records, so the user state survives between runs. */
async function run({
  records,
  on,
  off = [],
  events = [],
  tracked = ['laterQuestionAnswered'],
}: {
  records: Map<string, string>;
  on: string;
  off?: readonly FeatureSwitch[];
  events?: unknown[][];
  /** The events kept in `events`. */
  tracked?: readonly string[];
}): Promise<Composition & { userState: UserState }> {
  const userState = await openUserState({ port: createMemoryUserStatePort(records) });
  const analytics: AnalyticsPort = {
    track: (event, properties) => {
      if (tracked.includes(event)) events.push([event, properties]);
    },
    stop: () => undefined,
  };
  const app = await openComposition({
    content,
    edition: testEdition({
      isFeatureEnabled: switchesBut(['firstWeek', 'weeklyRecap', 'enoughForToday', ...off]),
    }),
    userState,
    clock: fakeClock(morningOf(on)).clock,
    random: randomOf(0.25),
    analytics: analyticsInto(analytics),
  });
  return Object.assign(app, { userState });
}

/** The later questions among the Feed's first `count` cards of the run. */
async function laterQuestionsIn(app: Composition, count = 8): Promise<readonly string[]> {
  const cards: FeedCard[] = [];
  while (app.feed.cards.length < count) {
    if ((await app.feed.next()) === undefined) break;
  }
  cards.push(...app.feed.cards);
  return cards.flatMap((card) =>
    card.kind === 'notice' && card.notice !== 'levelMilestone' ? [card.notice] : [],
  );
}

/** Records of a reader who finished the onboarding before it asked a Daily Goal. */
async function existingReader(): Promise<Map<string, string>> {
  const records = new Map<string, string>();
  const userState = await openUserState({ port: createMemoryUserStatePort(records) });
  await userState.write(userStateRecords.onboardingFinished.change('2026-01-10T09:00:00.000Z'));
  return records;
}

/** Records of a reader who finishes today's onboarding on the local day `on`. */
async function newReader(on: string): Promise<Map<string, string>> {
  const records = new Map<string, string>();
  await (await run({ records, on })).onboarding.finish();
  return records;
}

// Ticket #1380: the later questions come through Feed Notices, one a local day, each once.
describe('The later questions', () => {
  it('gives an existing reader the Daily Goal choice once, with no goal until they choose', async () => {
    const records = await existingReader();

    const first = await run({ records, on: '2026-11-02' });

    expect(await laterQuestionsIn(first)).toEqual(['wordGoalChoice']);
    expect(first.xpLog.state.dailyGoal).toBeNull();
    await first.questionnaire.chooseDailyGoal(25);
    expect(first.xpLog.state.dailyGoal?.goal).toBe(25);

    const sameDay = await run({ records, on: '2026-11-02' });
    expect(await laterQuestionsIn(sameDay)).toEqual([]);
    const nextDay = await run({ records, on: '2026-11-03' });
    expect(await laterQuestionsIn(nextDay)).toEqual(['interests']);
  });

  it('skips the Daily Goal choice once the reader chose a Daily Goal in Settings, «Без цілі» included', async () => {
    for (const goal of [10, null] as const) {
      const records = await existingReader();
      const settings = await run({ records, on: '2026-11-01' });
      await settings.xpLog.setDailyGoal(goal);

      const app = await run({ records, on: '2026-11-02' });

      expect(await laterQuestionsIn(app)).toEqual(['interests']);
      expect(app.xpLog.state.dailyGoal?.goal ?? null).toBe(goal);
    }
  });

  it('takes the Daily Goal choice away the day it is offered once the reader chooses a goal in Settings', async () => {
    const records = await existingReader();
    const first = await run({ records, on: '2026-11-02' });
    expect(await laterQuestionsIn(first)).toEqual(['wordGoalChoice']);

    await first.xpLog.setDailyGoal(10);

    const sameDay = await run({ records, on: '2026-11-02' });
    expect(await laterQuestionsIn(sameDay)).toEqual([]);
    const nextDay = await run({ records, on: '2026-11-03' });
    expect(await laterQuestionsIn(nextDay)).toEqual(['interests']);
  });

  it('offers the Daily Goal in Words to a reader who answered the old Daily Goal in XP', async () => {
    const records = await existingReader();
    records.set(
      'questionnaire.later',
      JSON.stringify({ asked: ['dailyGoalChoice', 'interests'], date: '2026-10-20' }),
    );
    records.set(
      'xp.old',
      JSON.stringify({
        kind: 'daily-goal',
        date: '2026-10-10',
        at: '2026-10-10T05:00:00.000Z',
        goal: 20,
      }),
    );

    const app = await run({ records, on: '2026-11-02' });

    expect(await laterQuestionsIn(app)).toEqual(['wordGoalChoice']);
    expect(app.xpLog.state.dailyGoal).toBeNull();
    const nextDay = await run({ records, on: '2026-11-03' });
    expect(await laterQuestionsIn(nextDay)).toEqual(['selfRating']);
  });

  it('asks each question once, one a local day, in order, even one swiped past', async () => {
    const records = await existingReader();

    const asked = [];
    for (const on of ['02', '03', '04', '05', '06', '07']) {
      const app = await run({ records, on: `2026-11-${on}` });
      asked.push(await laterQuestionsIn(app));
      if (on === '04') await app.questionnaire.answer('selfRating', 'many');
    }

    expect(asked).toEqual([
      ['wordGoalChoice'],
      ['interests'],
      ['selfRating'],
      ['rarityTest'],
      ['mixReview'],
      [],
    ]);
  });

  it('keeps an unanswered question its day, so a second run that day still shows it', async () => {
    const records = await existingReader();

    await laterQuestionsIn(await run({ records, on: '2026-11-02' }));

    expect(await laterQuestionsIn(await run({ records, on: '2026-11-02' }))).toEqual([
      'wordGoalChoice',
    ]);
  });

  it('asks a new reader nothing on the onboarding day and no Daily Goal after', async () => {
    const records = await newReader('2026-11-02');

    expect(await laterQuestionsIn(await run({ records, on: '2026-11-02' }))).toEqual([]);
    expect(await laterQuestionsIn(await run({ records, on: '2026-11-03' }))).toEqual(['interests']);
  });

  it('hides the Categories the reader leaves out of their interests', async () => {
    const records = await newReader('2026-11-01');
    const app = await run({ records, on: '2026-11-02' });

    await app.questionnaire.chooseInterests(['people']);

    expect(app.mix.state.categoryIds).toEqual(['people']);
    expect(app.mix.state.hiddenCategories.map(({ id }) => id)).toEqual(['nature', 'things']);
  });

  it('offers no Rarity Test when the self-rating says not to', async () => {
    const records = await newReader('2026-10-31');
    await laterQuestionsIn(await run({ records, on: '2026-11-01' }));
    const app = await run({ records, on: '2026-11-02' });
    expect(await laterQuestionsIn(app)).toEqual(['selfRating']);

    await app.questionnaire.answer('selfRating', 'few');

    expect(await laterQuestionsIn(await run({ records, on: '2026-11-03' }))).toEqual(['mixReview']);
  });

  it('leaves the Rarity Range as it is on a self-rating', async () => {
    const records = await newReader('2026-11-01');
    const app = await run({ records, on: '2026-11-02' });
    await app.rarityRange.set({ from: 1, to: 2 });

    expect(await app.questionnaire.answer('selfRating', 'many')).toBe(true);
    await app.questionnaire.answer('selfRating', 'few');

    expect(app.rarityRange.state).toEqual({ from: 1, to: 2 });
  });

  it('leaves the Rarity Range as it is on «Рівень» and has no «Не знаю» on its retake', async () => {
    const app = await run({ records: await existingReader(), on: '2026-11-02' });
    await app.rarityRange.set({ from: 2, to: 5 });
    expect(app.questionnaire.options.level.map(({ id }) => id)).toEqual(['starting', 'good']);

    expect(await app.questionnaire.answer('level', 'dont-know')).toBe(false);
    expect(await app.questionnaire.answer('level', 'starting')).toBe(true);

    expect(app.rarityRange.state).toEqual({ from: 2, to: 5 });
  });

  it('keeps the last answer to each question, from the onboarding and the retake, for the retake to start from', async () => {
    const records = new Map<string, string>();
    const first = await run({ records, on: '2026-11-01' });
    expect(await first.questionnaire.answers()).toEqual({});
    while (first.onboarding.state.status === 'open' && first.onboarding.state.step.kind !== 'level')
      await first.onboarding.next();
    await first.onboarding.answer('good');
    await first.questionnaire.answer('why', 'play');
    await first.questionnaire.answer('selfRating', 'many');
    await first.questionnaire.answer('why', 'unknown');

    const later = await run({ records, on: '2026-11-02' });
    expect(await later.questionnaire.answers()).toEqual({
      level: 'good',
      why: 'play',
      selfRating: 'many',
    });
  });

  it('asks no self-rating while the Rarity Test is off', async () => {
    const records = await existingReader();

    const asked = [];
    for (const on of ['02', '03', '04']) {
      asked.push(
        await laterQuestionsIn(await run({ records, on: `2026-11-${on}`, off: ['rarityTest'] })),
      );
    }

    expect(asked).toEqual([['wordGoalChoice'], ['interests'], ['mixReview']]);
  });

  it('skips a question whose feature is off', async () => {
    const records = await existingReader();

    const app = await run({ records, on: '2026-11-02', off: ['dailyGoal'] });

    expect(await laterQuestionsIn(app)).toEqual(['interests']);
  });

  it('asks nothing while the laterQuestions Feature Switch is off', async () => {
    const records = await existingReader();

    expect(
      await laterQuestionsIn(await run({ records, on: '2026-11-02', off: ['laterQuestions'] })),
    ).toEqual([]);
  });

  it('puts a question off with «Пізніше» until the next question day', async () => {
    const records = await existingReader();
    const app = await run({ records, on: '2026-11-02' });
    await laterQuestionsIn(app);

    await app.questionnaire.later('wordGoalChoice');

    expect(app.xpLog.state.dailyGoal).toBeNull();
    expect(await laterQuestionsIn(await run({ records, on: '2026-11-02' }))).toEqual([]);
  });

  it('skips the interests while their feature is off, and still asks the rest', async () => {
    const records = await existingReader();

    const asked = [];
    for (const on of ['02', '03', '04']) {
      const app = await run({ records, on: `2026-11-${on}`, off: ['interestsQuestion'] });
      asked.push(await laterQuestionsIn(app));
      if (on === '03') await app.questionnaire.answer('selfRating', 'few');
    }

    expect(asked).toEqual([['wordGoalChoice'], ['selfRating'], ['mixReview']]);
  });

  it('offers no Rarity Test the self-rating asked for once the Rarity Test is off', async () => {
    const records = await existingReader();
    for (const on of ['02', '03'])
      await laterQuestionsIn(await run({ records, on: `2026-11-${on}` }));
    const app = await run({ records, on: '2026-11-04' });
    expect(await laterQuestionsIn(app)).toEqual(['selfRating']);
    await app.questionnaire.answer('selfRating', 'many');

    const off = await run({ records, on: '2026-11-05', off: ['rarityTest'] });

    expect(await laterQuestionsIn(off)).toEqual(['mixReview']);
  });

  it("drops the day's question when its feature goes off that day", async () => {
    const records = await existingReader();
    expect(await laterQuestionsIn(await run({ records, on: '2026-11-02' }))).toEqual([
      'wordGoalChoice',
    ]);

    const later = await run({ records, on: '2026-11-02', off: ['dailyGoal'] });

    expect(await laterQuestionsIn(later)).toEqual([]);
  });

  it('refuses a self-rating that is none of its options', async () => {
    const records = await existingReader();
    const app = await run({ records, on: '2026-11-02' });

    expect(await app.questionnaire.answer('selfRating', 'lots')).toBe(false);
    expect(await app.questionnaire.answers()).toEqual({});
  });

  it('offers the why and self-rating options by id and label alone', async () => {
    const app = await run({ records: await existingReader(), on: '2026-11-02' });

    expect(app.questionnaire.options.why).toEqual([
      { id: 'write-correctly', label: 'Write correctly' },
      { id: 'play', label: 'Play' },
    ]);
    expect(app.questionnaire.options.selfRating).toEqual([
      { id: 'few', label: 'Few' },
      { id: 'many', label: 'Many' },
    ]);
  });

  it('a why answer sets only the kind weights it names', async () => {
    const app = await run({ records: await existingReader(), on: '2026-11-02' });
    await app.mix.setKindWeight('tip', 'more');

    await app.questionnaire.answer('why', 'play');

    expect(app.mix.state.kindWeights).toEqual({
      correction: 'normal',
      idiom: 'more',
      synonymRow: 'more',
      tip: 'more',
    });
  });

  it('shows again a Category chosen among the interests after it was left out', async () => {
    const records = await newReader('2026-11-01');
    const app = await run({ records, on: '2026-11-02' });
    await app.questionnaire.chooseInterests(['people']);

    await app.questionnaire.chooseInterests(['nature', 'people']);

    expect(app.mix.state.categoryIds).toEqual(['nature', 'people']);
    expect(app.mix.state.hiddenCategories.map(({ id }) => id)).toEqual(['things']);
  });

  it('emits questionnaireAnswered for a level or why answer, and answers no later question with it', async () => {
    const events: unknown[][] = [];
    const tracked = ['questionnaireAnswered', 'laterQuestionAnswered'];
    const app = await run({ records: await existingReader(), on: '2026-11-02', events, tracked });

    await app.questionnaire.answer('level', 'good');
    await app.questionnaire.answer('why', 'play');
    await settle();

    expect(events).toEqual([
      ['questionnaireAnswered', { question: 'level', answer: 'good' }],
      ['questionnaireAnswered', { question: 'why', answer: 'play' }],
    ]);
  });

  it('emits laterQuestionAnswered for each answer, and none while sharing is off', async () => {
    const records = await existingReader();
    const events: unknown[][] = [];
    const app = await run({ records, on: '2026-11-02', events });

    await app.questionnaire.chooseDailyGoal(50);
    await app.questionnaire.chooseInterests(['nature', 'things']);
    await app.questionnaire.answer('selfRating', 'many');
    await app.questionnaire.open('rarityTest');
    await app.questionnaire.later('mixReview');
    await app.userState.write(userStateRecords.shareCounters.change(false));
    await app.questionnaire.open('mixReview');

    expect(events).toEqual([
      ['laterQuestionAnswered', { question: 'wordGoalChoice', answer: '50' }],
      ['laterQuestionAnswered', { question: 'interests', answer: 'nature,things' }],
      ['laterQuestionAnswered', { question: 'selfRating', answer: 'many' }],
      ['laterQuestionAnswered', { question: 'rarityTest', answer: 'open' }],
      ['laterQuestionAnswered', { question: 'mixReview', answer: 'later' }],
    ]);
  });
});
