import { randomInt } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { signedInAdmin, testApp, testEditions } from '../test-support';

/** An Edition id no other test uses, since the tests share a database. */
const newEditionId = () => `ob${randomInt(2 ** 40).toString(36)}`;
const PERIOD = { from: '2026-11-01', to: '2026-11-07' };

/** A backend serving two Editions of their own, and an Адмін signed in to it. */
async function analyticsBackend() {
  const ids = [newEditionId(), newEditionId()] as const;
  const app = testApp({ editions: testEditions(ids).read() });
  await signedInAdmin(app, 'owner');
  const { client } = await signedInAdmin(app, 'admin');
  return { app, client, ids };
}

describe('«Онбординг і налаштування» from PostHog', () => {
  it('answers the readers at each onboarding step in the order of the steps, the share lost at each and the share who skipped', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('onboardingSteps', [
      { key: 'level', count: 60 },
      { key: 'welcome', count: 100 },
      { key: 'rarityTest', count: 20 },
      { key: 'statisticsConsent', count: 80 },
      { key: 'why', count: 50 },
    ]);
    app.posthog.answer('onboardingFinished', [
      { key: 'false', count: 30 },
      { key: 'true', count: 10 },
    ]);

    const { funnel } = await client.admin.analyticsOnboardingChoices({
      editionId: ids[0],
      ...PERIOD,
    });

    expect(funnel).toEqual({
      steps: [
        { step: 'welcome', readers: 100, lostPercent: 20 },
        { step: 'statisticsConsent', readers: 80, lostPercent: 25 },
        { step: 'level', readers: 60, lostPercent: 17 },
        // The Rarity test is a side way from «level» to «why»: no one is lost on it.
        { step: 'rarityTest', readers: 20, lostPercent: null },
        { step: 'why', readers: 50, lostPercent: 20 },
      ],
      finished: 40,
      skippedPercent: 10,
    });
  });

  it('leaves off the line a step older app versions lack, so no one counts as lost before it', async () => {
    const { app, client, ids } = await analyticsBackend();
    // «Звідки» came in a later version: the readers of older ones go from «Навіщо» to «Ціль дня».
    app.posthog.answer('onboardingSteps', [
      { key: 'why', count: 40 },
      { key: 'source', count: 10 },
      { key: 'dailyGoal', count: 36 },
    ]);
    app.posthog.answer('onboardingFinished', [{ key: 'false', count: 30 }]);

    const { funnel } = await client.admin.analyticsOnboardingChoices({
      editionId: ids[0],
      ...PERIOD,
    });

    expect(funnel?.steps).toEqual([
      { step: 'why', readers: 40, lostPercent: 10 },
      { step: 'source', readers: 10, lostPercent: null },
      { step: 'dailyGoal', readers: 36, lostPercent: 17 },
    ]);
  });

  it('answers each of the seven settings in the order of the app with its values, the most chosen first', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('settingChoices', [
      { key: 'narratorVoice ostap', count: 1 },
      { key: 'narratorVoice taras', count: 3 },
      { key: 'narratorVoice marta', count: 1 },
      { key: 'theme dark', count: 7 },
      { key: 'reduceMotion true', count: 4 },
      { key: 'sounds false', count: 2 },
    ]);

    const { settings } = await client.admin.analyticsOnboardingChoices({
      editionId: ids[0],
      ...PERIOD,
    });

    expect(settings).toEqual([
      { setting: 'theme', values: [{ key: 'dark', count: 7 }] },
      { setting: 'textSize', values: [] },
      {
        setting: 'narratorVoice',
        values: [
          { key: 'taras', count: 3 },
          { key: 'marta', count: 1 },
          { key: 'ostap', count: 1 },
        ],
      },
      { setting: 'noCounters', values: [] },
      { setting: 'selfCheck', values: [] },
      { setting: 'vibration', values: [] },
      { setting: 'sounds', values: [{ key: 'false', count: 2 }] },
    ]);
  });

  it('answers every score from 0 to 10 and the NPS', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('npsScores', [
      { key: '10', count: 5 },
      { key: '9', count: 1 },
      { key: '7', count: 2 },
      { key: '3', count: 2 },
    ]);

    const { nps } = await client.admin.analyticsOnboardingChoices({ editionId: ids[0], ...PERIOD });

    expect(nps).toEqual({
      scores: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((score) => ({
        key: String(score),
        count: { 3: 2, 7: 2, 9: 1, 10: 5 }[score] ?? 0,
      })),
      answers: 10,
      // 6 promoters and 2 detractors of 10.
      score: 40,
    });
  });

  it('answers the hours readers chose for the Word and the Reminder notifications, the earliest hour first', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('notificationHours', [
      { key: 'reminder 21', count: 4 },
      { key: 'word 7', count: 6 },
      { key: 'reminder 7', count: 1 },
      { key: 'word 10', count: 2 },
    ]);

    const { notificationHours } = await client.admin.analyticsOnboardingChoices({
      editionId: ids[0],
      ...PERIOD,
    });

    expect(notificationHours).toEqual([
      { hour: 7, word: 6, reminder: 1 },
      { hour: 10, word: 2, reminder: 0 },
      { hour: 21, word: 0, reminder: 4 },
    ]);
  });

  it('answers no funnel and no NPS while their events never came, never a 0', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.answer('onboardingFinished', [{ key: 'true', count: 3 }]);

    const answer = await client.admin.analyticsOnboardingChoices({
      editionId: ids[0],
      ...PERIOD,
    });

    expect(answer.funnel).toBeNull();
    expect(answer.nps).toBeNull();
    expect(answer.notificationHours).toEqual([]);
    expect(answer.settings.every(({ values }) => values.length === 0)).toBe(true);
    expect(answer.fetchedAt).toBe(new Date().toISOString());
  });

  it('reads the Edition and the period of the filters, and every Edition served for `all`', async () => {
    const { app, client, ids } = await analyticsBackend();

    await client.admin.analyticsOnboardingChoices({ editionId: ids[1], ...PERIOD });
    const one = app.posthog.asked.slice(-5);
    await client.admin.analyticsOnboardingChoices({ editionId: 'all', ...PERIOD });
    const all = app.posthog.asked.slice(-5);

    expect(one.map(({ kind }) => kind).sort()).toEqual([
      'notificationHours',
      'npsScores',
      'onboardingFinished',
      'onboardingSteps',
      'settingChoices',
    ]);
    for (const query of one) expect(query).toMatchObject({ editionIds: [ids[1]], period: PERIOD });
    for (const query of all) {
      expect(query).toMatchObject({ period: PERIOD });
      expect(query.editionIds).toEqual(expect.arrayContaining([...ids]));
    }
  });

  it('answers «PostHog недоступний» while PostHog can not answer', async () => {
    const { app, client, ids } = await analyticsBackend();
    app.posthog.down(true);

    await expect(
      client.admin.analyticsOnboardingChoices({ editionId: ids[0], ...PERIOD }),
    ).rejects.toMatchObject({ code: 'ANALYTICS_UNAVAILABLE', status: 503 });
  });

  it('answers 404 for an Edition the backend does not serve', async () => {
    const { client } = await analyticsBackend();

    await expect(
      client.admin.analyticsOnboardingChoices({ editionId: 'nope', ...PERIOD }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
