import { describe, expect, it } from 'vitest';

import {
  createSettings,
  createAnalytics,
  createVisit,
  openComposition,
  type AnalyticsPort,
  type FeatureSwitch,
} from '../index';
import { createMemoryContentPort } from '../testing';
import { analyticsInto, fakeClock, settle, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

const content = createMemoryContentPort({
  words: [word('w_one', { rarity: 4 }), word('w_two', { rarity: 3 })],
});

const DAY = 24 * 60 * 60 * 1000;

/** Saturday 31 October 2026, in Kyiv; the ISO week runs Monday 26 October to Sunday 1 November. */
const SATURDAY = '2026-10-31T09:00:00.000Z';

/** The snapshots that reached the port, with their numbers. */
function fakePort() {
  const snapshots: unknown[] = [];
  const port: AnalyticsPort = {
    track: (event, properties) => {
      if (event === 'weeklySnapshot') snapshots.push(properties);
    },
    stop: () => undefined,
  };
  return { port, snapshots };
}

/** An app run over one user state that reopens like a restart, with the switches on. */
async function runWith(on: readonly FeatureSwitch[]) {
  const { port, snapshots } = fakePort();
  const edition = testEdition({ isFeatureEnabled: (feature) => on.includes(feature) });
  const userState = await openUserState({ port: createMemoryUserStatePort(new Map()) });
  const time = fakeClock(SATURDAY);
  const open = () =>
    openComposition({
      content,
      edition,
      userState,
      clock: time.clock,
      random: { next: () => 0.25 },
      analytics: analyticsInto(port),
      visit: createVisit(),
    });
  const settings = createSettings({
    userState,
    defaults: edition.userSettingDefaults,
    analytics: createAnalytics({ edition, userState, sink: analyticsInto(port) }),
  });
  return { app: await open(), open, settings, time, snapshots };
}

const ON = ['analytics', 'analyticsWeeklySnapshot'] as const;

// Ticket #2490: the weekly snapshot of a reader, five numbers once per ISO week.
describe('The weekly snapshot', () => {
  it('sends the five numbers on the first Visit of the week, and nothing else', async () => {
    const { app, snapshots } = await runWith(ON);
    await app.favorites.add('w_one');
    await app.favorites.add('w_two');
    await app.collections.create('Мої', 'w_one');

    await app.analytics.sessionStarted();
    await settle();

    expect(snapshots).toEqual([{ streak: 1, level: null, favorites: 2, collections: 1, known: 0 }]);
  });

  it('sends nothing more on a second Visit or after a restart in the same week', async () => {
    const { app, open, time, snapshots } = await runWith(ON);

    await app.analytics.sessionStarted();
    await app.analytics.sessionEnded();
    time.advance(DAY / 2);
    await app.analytics.sessionStarted();
    const restarted = await open();
    await restarted.analytics.sessionStarted();
    await settle();

    expect(snapshots).toHaveLength(1);
  });

  it('sends again on the first Visit of the next ISO week, by the injected clock', async () => {
    const { app, open, time, snapshots } = await runWith(ON);

    await app.analytics.sessionStarted();
    // Sunday evening in Kyiv: still the same ISO week.
    time.set('2026-11-01T20:00:00.000Z');
    await app.analytics.sessionStarted();
    // Monday 2 November, in Kyiv: a new ISO week.
    time.set('2026-11-01T22:30:00.000Z');
    const restarted = await open();
    await restarted.analytics.sessionStarted();
    await restarted.analytics.sessionStarted();
    await settle();

    expect(snapshots).toHaveLength(2);
  });

  it('sends nothing while its Feature Switch is off', async () => {
    const { app, snapshots } = await runWith(['analytics']);

    await app.analytics.sessionStarted();
    await settle();

    expect(snapshots).toEqual([]);
  });

  it('sends nothing while statistics are not shared, and no missed week later', async () => {
    const { app, open, settings, time, snapshots } = await runWith(ON);
    await settings.update({ shareCounters: false });

    await app.analytics.sessionStarted();
    time.advance(7 * DAY);
    await app.analytics.sessionStarted();
    await settle();
    expect(snapshots).toEqual([]);

    await settings.update({ shareCounters: true });
    const restarted = await open();
    await restarted.analytics.sessionStarted();
    await restarted.analytics.sessionStarted();
    await settle();

    expect(snapshots).toHaveLength(1);
  });

  it('sends the Level with Levels on', async () => {
    const { app, snapshots } = await runWith([...ON, 'xpLog', 'levels']);

    await app.analytics.sessionStarted();
    await settle();

    expect(snapshots).toEqual([{ streak: 0, level: 0, favorites: 0, collections: 0, known: 0 }]);
  });
});
