import { describe, expect, it } from 'vitest';

import {
  createSettings,
  openComposition,
  openCounterSending,
  type Composition,
  type FeatureSwitch,
} from '../index';
import { SEEN_DWELL_MS } from '../feed/feed';
import { createFakeBackend, createMemoryContentPort } from '../testing';
import { fakeClock, optionsOf, randomOf, testEdition, testSchedule, word } from '../test-support';
import type { Round } from '../game/game';
import { renderStress } from '../entries/stress';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';

/** Long enough for every wait between the tries of one request. */
const ALL_TRIES = 10_000;

const ids = Array.from({ length: 20 }, (_, index) => `w_${String(index).padStart(3, '0')}`);
const words = ids.map((id) => word(id));
const content = createMemoryContentPort({ words });

/** History records of every Word, so the Game has Words to ask about. */
function historyOfAll(): Map<string, string> {
  return new Map(
    ids.flatMap((id, index) => [
      ...userStateRecords.history.record(id).change({
        seenAt: new Date(Date.UTC(2026, 9, 1, 9, index)).toISOString(),
        wordOfTheDay: false,
      }),
    ]) as [string, string][],
  );
}

/** Waits until the Game has planned its offers. */
async function planned(app: Composition): Promise<void> {
  const planning = () => app.game.state.modes.some((offer) => 'planning' in offer);
  if (!planning()) return;
  await new Promise<void>((resolve) => {
    const stop = app.game.subscribe(() => {
      if (planning()) return;
      stop();
      resolve();
    });
  });
}

/**
 * A device of the Edition `test`: the Core composition, the settings and the
 * sending of the Community Counters over one user state and a fake backend,
 * every Feature Switch on unless the test turns one off.
 */
async function device({ played = false }: { played?: boolean } = {}) {
  const time = fakeClock('2026-10-28T09:00:00.000Z');
  const timers = testSchedule(time);
  const api = createFakeBackend();
  const switchedOff = new Set<FeatureSwitch>();
  const edition = testEdition({
    isFeatureEnabled: (feature) => !switchedOff.has(feature),
    userSettingDefaults: {
      mix: { kinds: { correction: false, idiom: false, synonymRow: false, tip: false } },
    },
  });
  const userState = await openUserState({
    port: createMemoryUserStatePort(played ? historyOfAll() : new Map<string, string>()),
  });
  const app = await openComposition({
    content,
    edition,
    userState,
    clock: time.clock,
    random: randomOf(0.25),
  });
  const settings = createSettings({
    userState,
    defaults: { theme: 'system', textSize: 'system', vibration: true, narratorVoice: 'anna' },
  });
  const sending = openCounterSending({
    edition,
    backend: api.backend,
    userState,
    clock: time.clock,
    schedule: timers.schedule,
    random: randomOf(0.5),
  });
  return {
    app,
    api,
    settings,
    switchedOff,
    time,
    /** The app comes to the foreground and every try of what it sends runs. */
    async foreground() {
      sending.foreground();
      await timers.advance(ALL_TRIES);
    },
    /** Every event the backend counted, in order. */
    sent: () => api.counters.sent.flat(),
  };
}

/** The Word a Round of «Вгадай слово» asks about. */
function askedOf(round: Round) {
  const asked = words.find((w) => w.primaryDefinition === round.prompt);
  if (asked === undefined) throw new Error(`No Word has the Definition «${round.prompt}»`);
  return asked;
}

/** Answers the current Round of «Вгадай слово» right or wrong; answers the Word it asked about. */
async function answer(app: Composition, right: boolean): Promise<string> {
  const game = app.game.state.current;
  if (game === undefined) throw new Error('No Game in play');
  const { round } = game;
  const asked = askedOf(round);
  if (round.form === 'typed') {
    await app.game.answer({ form: 'typed', text: right ? asked.lemma : 'no such word' });
  } else {
    const options = optionsOf(round);
    const rightOption = options.findIndex(({ text }) => text === renderStress(asked));
    await app.game.answer({
      form: 'pick',
      option: right ? rightOption : (rightOption + 1) % options.length,
    });
  }
  return asked.id;
}

/** Shows the Feed's first card long enough for it to be Seen; answers its Entry. */
async function seeFirstCard(phone: Awaited<ReturnType<typeof device>>): Promise<string> {
  const entryId = phone.app.feed.cards[0]?.entryId;
  if (entryId === undefined) throw new Error('No Entry card in the Feed');
  await phone.app.feed.show(0);
  phone.time.advance(SEEN_DWELL_MS);
  await phone.app.feed.show(undefined);
  return entryId;
}

const noUse = { known: 0, unknown: 0, saved: 0 };

describe('Community Counters of use', () => {
  it('counts a Feed card seen as seen of its Entry', async () => {
    const phone = await device();
    const seen = await seeFirstCard(phone);

    await phone.foreground();

    expect(phone.sent()).toEqual([{ entryId: seen, ...noUse, seen: 1 }]);
  });

  it('counts a pronunciation play as listened, summed in one event of the batch', async () => {
    const phone = await device();
    await phone.app.analytics.pronunciationPlayed('w_003');
    await phone.app.analytics.pronunciationPlayed('w_003');
    await phone.app.analytics.pronunciationPlayed('w_004');

    await phone.foreground();

    expect(phone.api.counters.sent).toEqual([
      [
        { entryId: 'w_003', ...noUse, listened: 2 },
        { entryId: 'w_004', ...noUse, listened: 1 },
      ],
    ]);
  });

  it('counts an Entry Share Card sent as shared, and no other Share Card', async () => {
    const phone = await device();
    await phone.app.analytics.shareCardShared('entry', 'w_005');
    await phone.app.analytics.shareCardShared('streak');

    await phone.foreground();

    expect(phone.sent()).toEqual([{ entryId: 'w_005', ...noUse, shared: 1 }]);
  });

  it('counts a Game answer right or wrong of the Entry it names', async () => {
    const phone = await device({ played: true });
    await planned(phone.app);
    await phone.app.game.start('guess-word');
    const right = await answer(phone.app, true);
    await phone.app.game.next();
    const wrong = await answer(phone.app, false);

    await phone.foreground();

    const uses = phone
      .sent()
      .map(({ entryId, gameRight, gameWrong }) => ({ entryId, gameRight, gameWrong }));
    expect(uses).toContainEqual({ entryId: right, gameRight: 1, gameWrong: undefined });
    expect(uses).toContainEqual({ entryId: wrong, gameRight: undefined, gameWrong: 1 });
  });

  it('sends a mark and the uses of one Entry as one event', async () => {
    const phone = await device();
    await phone.app.knowledge.tap('w_006', 'known');
    await phone.app.analytics.pronunciationPlayed('w_006');
    await phone.app.analytics.shareCardShared('entry', 'w_006');

    await phone.foreground();

    expect(phone.api.counters.sent).toEqual([
      [{ entryId: 'w_006', known: 1, unknown: 0, saved: 0, listened: 1, shared: 1 }],
    ]);
  });

  it('sends nothing, then or later, of what happened while statistics were not shared', async () => {
    const phone = await device();
    await phone.settings.update({ shareCounters: false });
    await phone.app.analytics.pronunciationPlayed('w_007');
    await phone.app.analytics.shareCardShared('entry', 'w_007');
    await phone.foreground();
    await phone.settings.update({ shareCounters: true });

    await phone.foreground();

    expect(phone.api.counters.sent).toEqual([]);
  });

  it('forgets the uses waiting to be sent when sharing turns off', async () => {
    const phone = await device();
    await phone.app.analytics.pronunciationPlayed('w_008');
    await phone.settings.update({ shareCounters: false });
    await phone.settings.update({ shareCounters: true });

    await phone.foreground();

    expect(phone.api.counters.sent).toEqual([]);
  });

  it('sends nothing, then or later, of what happened while the switch was off', async () => {
    const phone = await device();
    phone.switchedOff.add('communityCounters');
    await phone.app.analytics.pronunciationPlayed('w_009');
    await seeFirstCard(phone);
    await phone.foreground();
    phone.switchedOff.delete('communityCounters');

    await phone.foreground();

    expect(phone.api.counters.sent).toEqual([]);
  });

  it('sends at most 1000 of one use in an event, the rest in the next', async () => {
    const phone = await device();
    for (let play = 0; play < 1001; play += 1) {
      await phone.app.analytics.pronunciationPlayed('w_010');
    }

    await phone.foreground();

    expect(phone.api.counters.sent).toEqual([
      [{ entryId: 'w_010', ...noUse, listened: 1000 }],
      [{ entryId: 'w_010', ...noUse, listened: 1 }],
    ]);
  });

  it('sends no reader, Session or Install id with the uses', async () => {
    const phone = await device();
    await phone.app.analytics.pronunciationPlayed('w_011');

    await phone.foreground();

    expect(phone.api.calls).toEqual(['counters.send']);
    expect(Object.keys(phone.sent()[0] ?? {}).sort()).toEqual(
      ['entryId', 'known', 'listened', 'saved', 'unknown'].sort(),
    );
  });
});
