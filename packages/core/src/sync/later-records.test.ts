import { describe, expect, it } from 'vitest';

import {
  createMemorySessionStore,
  openAccount,
  openComposition,
  openSync,
  type FeatureSwitch,
} from '../index';
import { signInByCode } from '../fakes/fake-backend';
import {
  createFakeAppleSignInSheet,
  createFakeBackend,
  createFakeGoogleSignInSheet,
  createMemoryContentPort,
} from '../testing';
import {
  fakeClock,
  randomOf,
  seededRandom,
  settle,
  testEdition,
  testSchedule,
  word,
} from '../test-support';
import { trackChanges } from '../user-state/tracked-user-state';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';

// ADR 0244: an app that does not know a record kind or a key (App Store 1.0.1
// beside this build, or this build beside a later one) keeps it as it came,
// pushes nothing of it back and never folds or deletes it. The code below is
// the code of 1.0.1 for the user state, the XP log's schema and fold and the
// pull, so a record unknown here stands for the new records there.

const EMAIL = 'anna@mail.com';
const ON: readonly FeatureSwitch[] = ['xpLog', 'dailyGoal'];

/** A record of a kind this app's XP log schema does not know, as a later app writes it. */
const LATER_XP = JSON.stringify({
  kind: 'from-a-later-app',
  date: '2026-09-01',
  at: '2026-09-01T07:00:00.000Z',
  goal: 50,
});
const LATER_SETTING = 'settings.fromALaterApp';

/** One device of the Account: its records, a tracked user state and Sync. */
async function device(server: ReturnType<typeof createFakeBackend>, date: string) {
  const time = fakeClock(`${date}T09:00:00+03:00`);
  const records = new Map<string, string>();
  const timers = testSchedule(time);
  const userState = trackChanges({
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock: time.clock,
  });
  await userState.write(userStateRecords.installed.change(true));
  const account = await openAccount({
    backend: server.backend,
    edition: { id: 'uk', isFeatureEnabled: () => false },
    googleSheet: createFakeGoogleSignInSheet(),
    appleSheet: createFakeAppleSignInSheet(),
    userState,
    sessions: createMemorySessionStore(await signInByCode(server, EMAIL)),
    clock: time.clock,
    schedule: timers.schedule,
    random: randomOf(0.5),
  });
  const sync = await openSync({
    userState,
    backend: server.backend,
    account,
    edition: { id: 'uk', isFeatureEnabled: () => true },
    clock: time.clock,
    schedule: timers.schedule,
    random: randomOf(0.5),
  });
  return {
    records,
    userState,
    time,
    async syncNow() {
      sync.foreground();
      await timers.advance(0);
    },
    /** Opens the Core composition over the tracked user state, which folds the XP log's old days. */
    async open() {
      const app = await openComposition({
        content: createMemoryContentPort({ words: [word('w_one')] }),
        edition: testEdition({ isFeatureEnabled: (feature) => ON.includes(feature) }),
        userState,
        clock: time.clock,
        random: seededRandom(3),
      });
      await settle();
      return app;
    },
  };
}

describe('records an app does not know', () => {
  it('are kept as they came on a pull, read as nothing, never folded, deleted or pushed back', async () => {
    const server = createFakeBackend({ clock: fakeClock('2026-10-14T09:00:00+03:00').clock });
    const later = await device(server, '2026-10-14');
    const known = JSON.stringify({
      kind: 'xp',
      date: '2026-09-01',
      at: '2026-09-01T07:00:00.000Z',
      source: 'game-round',
      amount: 3,
    });
    await later.userState.write(
      new Map([
        ['xp.later-kind', LATER_XP],
        ['xp.known', known],
        [LATER_SETTING, 'true'],
      ]),
    );
    // This app declares no such key, so its write left no change to push: a later app's would.
    await later.userState.write(
      userStateRecords.syncPending
        .record(LATER_SETTING)
        .change({ changedAt: '2026-10-14T06:00:00.000Z', value: 'true' }),
    );
    await later.syncNow();
    const onServer = [...server.sync.recordsOf(EMAIL)];

    const older = await device(server, '2026-10-14');
    await older.syncNow();
    expect(older.records.get('xp.later-kind')).toBe(LATER_XP);
    expect(older.records.get(LATER_SETTING)).toBe('true');

    // Over 30 days past, the known record folds into an XP day; the unknown one stays as it is.
    const app = await older.open();
    expect(app.xpLog.state.total).toBe(3);
    expect(older.records.has('xp.known')).toBe(false);
    expect(older.records.get('xp.later-kind')).toBe(LATER_XP);

    await older.syncNow();
    const after = server.sync.recordsOf(EMAIL);
    for (const [key, kept] of onServer) {
      if (key === 'xp.known') continue;
      expect(after.get(key)).toEqual(kept);
    }
    expect(after.get('xp.later-kind')?.value).toEqual(JSON.parse(LATER_XP));
  });

  it('leave every other record of the XP log read: the log opens with them beside it', async () => {
    const server = createFakeBackend({ clock: fakeClock('2026-10-14T09:00:00+03:00').clock });
    const one = await device(server, '2026-10-14');
    await one.userState.write(
      new Map([
        ['xp.later-kind', LATER_XP.replace('2026-09-01', '2026-10-14')],
        [
          'xp.today',
          JSON.stringify({
            kind: 'xp',
            date: '2026-10-14',
            at: '2026-10-14T06:00:00.000Z',
            source: 'game-round',
            amount: 5,
          }),
        ],
      ]),
    );
    const app = await one.open();

    expect(app.xpLog.state).toMatchObject({ total: 5, today: 5 });
    expect(app.progress.state.streak).toBe(1);
  });
});
