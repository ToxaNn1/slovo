import { randomInt } from 'node:crypto';

import { pickChoiceKey, pickModeKey, pickOptionKey } from '@slovo/server-core';
import { describe, expect, it } from 'vitest';

import { signedInAdmin, testApp, testEditions } from '../test-support';

/** An Edition id no other test uses, since the tests share a database. */
const newEditionId = () => `pc${randomInt(2 ** 40).toString(36)}`;
const PERIOD = { from: '2026-12-01', to: '2026-12-07' };

/** A backend serving an Edition with the UA seed content imported, and an Адмін signed in to it. */
async function pickBackend() {
  const editionId = newEditionId();
  const folder = testEditions([editionId]);
  const { editionDir, snapshot } = folder.content(editionId);
  const app = testApp({ editions: folder.read() });
  const imported = await app.importSnapshot(editionId, editionDir, snapshot);
  if (!imported.ok) throw new Error(`${editionId} did not import`);
  await signedInAdmin(app, 'owner');
  const { client } = await signedInAdmin(app, 'admin');
  return { app, client, editionId };
}

/** The rows of the reads of `pickAnswered` for one Round: its options' shows and its picks. */
function roundRows(
  round: { editionId: string; mode: string; entryId: string },
  shows: Readonly<Record<string, number>>,
  picks: readonly { chosen: string; right: boolean; count: number }[],
) {
  return {
    shows: Object.entries(shows).map(([option, count]) => ({
      key: pickOptionKey.encode({ ...round, option }),
      count,
    })),
    choices: picks.map(({ chosen, right, count }) => ({
      key: pickChoiceKey.encode({ ...round, right, chosen }),
      count,
    })),
  };
}

describe('«Вибір відповіді» from `pickAnswered`', () => {
  it('totals each mode’s Rounds and names a Distractor likely right from the live content', async () => {
    const { app, client, editionId } = await pickBackend();
    // «кракелюр» asked, «обруч» picked more often than the right answer in 22 shows.
    const { shows, choices } = roundRows(
      { editionId, mode: 'guess-word', entryId: 'w_00g2ap' },
      { w_00g2ap: 22, w_009orq: 22, w_00hblo: 22 },
      [
        { chosen: 'w_00g2ap', right: true, count: 10 },
        { chosen: 'w_009orq', right: false, count: 12 },
      ],
    );
    app.posthog.answer('pickOptionShows', shows);
    app.posthog.answer('pickChoices', choices);
    app.posthog.answer('pickRounds', [
      { key: pickModeKey.encode({ mode: 'guess-word', right: true }), count: 10 },
      { key: pickModeKey.encode({ mode: 'guess-word', right: false }), count: 12 },
    ]);

    const answer = await client.admin.analyticsPickChoices({ editionId, ...PERIOD });

    expect(answer.modes).toEqual([{ mode: 'guess-word', rounds: 22, rightPercent: 45 }]);
    expect(answer.likelyRight).toEqual([
      {
        editionId,
        mode: 'guess-word',
        entryId: 'w_00g2ap',
        entryKind: 'word',
        entryLabel: 'кракелюр',
        option: 'w_009orq',
        // A Word's option names its Lemma and the Definition the meaning Rounds show of it.
        optionText: 'обруч — Зігнута кільцем металева, деревʼяна і т. ін. смуга; о́бід (у 1 знач.).',
        rounds: 22,
        shows: 22,
        picks: 12,
        rightPicks: 10,
      },
    ]);
    expect(answer.notWorking).toEqual([]);
    expect(answer.fetchedAt).toBe(new Date().toISOString());
  });

  it('names an own Distractor and leaves unnamed an Entry no longer live, in the not working list', async () => {
    const { app, client, editionId } = await pickBackend();
    const tip = roundRows(
      { editionId, mode: 'guess-word', entryId: 't_18wszq' },
      { t_18wszq: 60, 'own-1': 60, 'own-2': 60, 'own-3': 60 },
      [
        { chosen: 't_18wszq', right: true, count: 40 },
        { chosen: 'own-1', right: false, count: 2 },
        { chosen: 'own-2', right: false, count: 9 },
        { chosen: 'own-3', right: false, count: 9 },
      ],
    );
    const origin = roundRows(
      { editionId, mode: 'origin', entryId: 'w_00g2ap' },
      { fr: 55, la: 55 },
      [
        { chosen: 'fr', right: true, count: 40 },
        { chosen: 'la', right: false, count: 15 },
      ],
    );
    const gone = roundRows(
      { editionId, mode: 'guess-word', entryId: 'w_gone00' },
      { w_gone00: 50, w_gone01: 50 },
      [{ chosen: 'w_gone00', right: true, count: 50 }],
    );
    app.posthog.answer('pickOptionShows', [...tip.shows, ...origin.shows, ...gone.shows]);
    app.posthog.answer('pickChoices', [...tip.choices, ...origin.choices, ...gone.choices]);

    const { notWorking } = await client.admin.analyticsPickChoices({ editionId, ...PERIOD });

    expect(
      notWorking.map(({ entryId, entryKind, entryLabel, option, optionText, shows, picks }) => ({
        entryId,
        entryKind,
        entryLabel,
        option,
        optionText,
        shows,
        picks,
      })),
    ).toEqual([
      {
        entryId: 't_18wszq',
        entryKind: 'tip',
        entryLabel: 'Два, три, чотири студенти',
        option: 'own-1',
        optionText: 'чотири олівця',
        shows: 60,
        picks: 2,
      },
      {
        entryId: 'w_gone00',
        entryKind: null,
        entryLabel: null,
        option: 'w_gone01',
        optionText: null,
        shows: 50,
        picks: 0,
      },
    ]);
  });

  it('leaves unnamed an option whose key is of no Entry’s shape', async () => {
    const { app, client, editionId } = await pickBackend();
    const { shows, choices } = roundRows(
      { editionId, mode: 'guess-word', entryId: 't_18wszq' },
      { '\u0000': 60, __proto__x: 55 },
      [{ chosen: 't_18wszq', right: true, count: 60 }],
    );
    app.posthog.answer('pickOptionShows', shows);
    app.posthog.answer('pickChoices', choices);

    const { notWorking } = await client.admin.analyticsPickChoices({ editionId, ...PERIOD });

    expect(notWorking).toMatchObject([
      { entryKind: 'tip', option: '\u0000', optionText: null },
      { entryKind: 'tip', option: '__proto__x', optionText: null },
    ]);
  });

  it('names an origin language by the Edition’s name for it', async () => {
    const { app, client, editionId } = await pickBackend();
    const origin = roundRows(
      { editionId, mode: 'origin', entryId: 'w_00g2ap' },
      { fr: 60, la: 60 },
      [
        { chosen: 'fr', right: true, count: 59 },
        { chosen: 'la', right: false, count: 1 },
      ],
    );
    app.posthog.answer('pickOptionShows', origin.shows);
    app.posthog.answer('pickChoices', origin.choices);

    const { notWorking } = await client.admin.analyticsPickChoices({ editionId, ...PERIOD });

    expect(notWorking.map(({ option, optionText }) => ({ option, optionText }))).toEqual([
      { option: 'la', optionText: 'латинська' },
    ]);
  });

  it('reads the Edition and the period of the filters', async () => {
    const { app, client, editionId } = await pickBackend();

    await client.admin.analyticsPickChoices({ editionId, ...PERIOD });
    const asked = app.posthog.asked.slice(-3);

    expect(asked.map(({ kind }) => kind).sort()).toEqual([
      'pickChoices',
      'pickOptionShows',
      'pickRounds',
    ]);
    for (const query of asked)
      expect(query).toMatchObject({ editionIds: [editionId], period: PERIOD });
  });

  it('answers «PostHog недоступний» while PostHog can not answer', async () => {
    const { app, client, editionId } = await pickBackend();
    app.posthog.down(true);

    await expect(client.admin.analyticsPickChoices({ editionId, ...PERIOD })).rejects.toMatchObject(
      { code: 'ANALYTICS_UNAVAILABLE', status: 503 },
    );
  });
});
