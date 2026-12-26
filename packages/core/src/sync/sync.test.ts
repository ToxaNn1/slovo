import type { FeatureSwitch } from '@slovo/contracts';
import { describe, expect, it } from 'vitest';

import { createMemorySessionStore, openAccount, openSync } from '../index';
import { type RecordChange, type UserStateChanges } from '../ports';
import {
  createFakeAppleSignInSheet,
  createFakeBackend,
  createFakeGoogleSignInSheet,
} from '../testing';
import { SYNC_AFTER_WRITE_EVERY } from './sync';
import { switchedOn } from '../edition/edition';
import { gameRecords } from '../game/records';
import { fakeClock, randomOf, testSchedule } from '../test-support';
import { signInByCode, type FakeBackend } from '../fakes/fake-backend';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import { trackChanges } from '../user-state/tracked-user-state';
import { userStateRecords } from '../user-state-schema';

const { favorites, syncCursor, syncSyncedAt, theme } = userStateRecords;

const HOUR = 60 * 60_000;
/** When a Favorite another device kept was added. */
const FIRST_INSTANT = '2026-10-01T09:00:00.000Z';
/** The cursor the fake backend answers the first pull with. */
const CURSOR_AFTER_FIRST_PULL = 0;

/**
 * One device signed into an Account on a fake backend, with the Edition's
 * `account` and `sync` switches on, unless the test says otherwise.
 */
async function device({
  signedIn = true,
  off = [],
  left = [],
  refuses = () => false,
  email = 'anna@mail.com',
  kept,
}: {
  signedIn?: boolean;
  off?: FeatureSwitch[];
  /** Records an earlier run left on the device. */
  left?: [string, string][];
  /** Which writes the device's store refuses from the launch on. */
  refuses?: (changes: UserStateChanges) => boolean;
  /** The email of the Account the device is signed into. */
  email?: string;
  /** What a launch before left: its backend, and the user state as it stood then. */
  kept?: { server: FakeBackend; records: ReadonlyMap<string, string> };
} = {}) {
  const time = fakeClock('2026-10-18T09:00:00.000Z');
  const timers = testSchedule(time);
  const server = kept?.server ?? createFakeBackend({ clock: time.clock });
  /** Whether the backend can be reached by Sync; without it every Sync request gets no answer, and counts. */
  const network = { up: true, unanswered: 0 };
  const unanswered = (): Promise<never> => {
    network.unanswered += 1;
    return Promise.reject(new TypeError('Network request failed'));
  };
  const { push, pull } = server.backend.sync;
  /** The cursor each pull that reached the backend asked the records after. */
  const pulledAfter: (number | undefined)[] = [];
  const googleSheet = createFakeGoogleSignInSheet();
  const appleSheet = createFakeAppleSignInSheet();
  const records = new Map<string, string>([...(kept?.records ?? []), ...left]);
  /** Which writes the device's store refuses, none unless the test says, and what each waits for first. */
  const disk = {
    refuses,
    waits: (_changes: UserStateChanges): Promise<unknown> => Promise.resolve(),
  };
  const memory = createMemoryUserStatePort(records);
  const userState = trackChanges({
    userState: await openUserState({
      port: {
        ...memory,
        write: async (changes) => {
          await disk.waits(changes);
          if (disk.refuses(changes)) throw new Error('disk full');
          await memory.write(changes);
        },
      },
    }),
    clock: time.clock,
  });
  // This install has run before, so the Account keeps the Session it finds.
  await userState.write(userStateRecords.installed.change(true));
  const account = await openAccount({
    backend: server.backend,
    edition: { id: 'uk', isFeatureEnabled: () => false },
    googleSheet,
    appleSheet,
    userState,
    sessions: createMemorySessionStore(signedIn ? await signInByCode(server, email) : undefined),
    clock: time.clock,
    schedule: timers.schedule,
    random: randomOf(0.5),
  });
  const switchedOff = new Set<FeatureSwitch>(off);
  /** The errors Sync went on past. */
  const reported: unknown[] = [];
  const sync = await openSync({
    userState,
    backend: {
      sync: {
        push: (...request: Parameters<typeof push>) =>
          network.up ? push(...request) : unanswered(),
        pull: (...request: Parameters<typeof pull>) => {
          if (!network.up) return unanswered();
          pulledAfter.push(request[0].after);
          return pull(...request);
        },
      },
    },
    account,
    edition: { id: 'uk', isFeatureEnabled: switchedOn((feature) => !switchedOff.has(feature)) },
    clock: time.clock,
    schedule: timers.schedule,
    random: randomOf(0.5),
    reportError: (error) => reported.push(error),
  });
  let changes = 0;
  sync.onUserStateChange(() => {
    changes += 1;
  });
  return {
    sync,
    reported,
    server,
    account,
    accountApi: server,
    googleSheet,
    appleSheet,
    userState,
    records,
    time,
    advance: timers.advance,
    switchedOff,
    network,
    disk,
    pulledAfter,
    /** How many times Sync said a pull wrote something. */
    changes: () => changes,
    /** How many syncs reached the backend: each starts with a pull. */
    syncs: () => server.calls.filter((call) => call === 'sync.pull').length,
    /** How many pushes reached the backend. */
    pushes: () => server.calls.filter((call) => call === 'sync.push').length,
    /** Pushes the changes as another device of the Account would. */
    pushFromElsewhere: async (changes: RecordChange[]) => {
      const { token } = await signInByCode(server);
      return server.backend.sync.push({ editionId: 'uk', changes }, { context: { token } });
    },
    /** Writes a Favorite, as the reader adding one does. */
    addFavorite: (id: string) =>
      userState.write(favorites.record(id).change(time.clock.now().toISOString())),
  };
}

// Spec #378, "The Sync module (Core)": when it syncs.
describe('Sync syncs', () => {
  it('at launch', async () => {
    const { sync, server, addFavorite, advance } = await device();
    await addFavorite('w_one');

    sync.foreground();
    await advance(0);

    expect(server.calls.filter((call) => call.startsWith('sync.'))).toEqual([
      'sync.pull',
      'sync.push',
    ]);
    expect(server.sync.recordsOf('anna@mail.com').has('favorites.w_one')).toBe(true);
  });

  it('on each return to the foreground', async () => {
    const { sync, server, addFavorite, advance, syncs } = await device();
    sync.foreground();
    await advance(0);
    sync.background();
    await addFavorite('w_one');
    await advance(HOUR);
    expect(syncs()).toBe(1);

    sync.foreground();
    await advance(0);

    expect(syncs()).toBe(2);
    expect(server.sync.recordsOf('anna@mail.com').has('favorites.w_one')).toBe(true);
  });

  it('5 s after the first write not yet synced when the last sync is a minute old, once for a run of writes', async () => {
    const { sync, server, addFavorite, advance, syncs } = await device();
    sync.foreground();
    await advance(HOUR);

    await addFavorite('w_one');
    await advance(4_000);
    await addFavorite('w_two');
    await advance(999);
    expect(syncs()).toBe(1);
    await advance(1);

    expect(syncs()).toBe(2);
    expect([...server.sync.recordsOf('anna@mail.com').keys()]).toEqual([
      'favorites.w_one',
      'favorites.w_two',
    ]);
    await advance(HOUR);
    expect(syncs()).toBe(2);
  });

  it('after writes at most once a minute, however they follow each other', async () => {
    const { sync, server, addFavorite, advance, syncs } = await device();
    sync.foreground();
    await advance(0);

    // A write every 3 s for 2 minutes: the last one of each minute goes with the sync at its end.
    for (let second = 0; second < 120; second += 3) {
      await addFavorite(`w_${String(second)}`);
      await advance(2_999);
      expect(syncs()).toBe(second < 60 ? 1 : 2);
      await advance(1);
    }

    expect(syncs()).toBe(3);
    expect(server.sync.recordsOf('anna@mail.com').size).toBe(40);
  });

  it('after a write within a minute though the device clock was set back', async () => {
    const { sync, time, addFavorite, advance, syncs } = await device();
    sync.foreground();
    await advance(0);
    time.advance(-24 * HOUR);

    await addFavorite('w_one');
    await advance(SYNC_AFTER_WRITE_EVERY);

    expect(syncs()).toBe(2);
  });

  it('at once, with a push alone, when the app goes to the background with a write not yet synced, and once', async () => {
    const { sync, server, addFavorite, advance, syncs, pushes } = await device();
    sync.foreground();
    await advance(0);
    await addFavorite('w_one');

    sync.background();
    await advance(0);

    expect([syncs(), pushes()]).toEqual([1, 1]);
    expect(server.sync.recordsOf('anna@mail.com').has('favorites.w_one')).toBe(true);
    await advance(HOUR);
    expect([syncs(), pushes()]).toEqual([1, 1]);
  });

  it('a write made during a sync once that sync ends, when the app goes to the background meanwhile', async () => {
    const { sync, server, addFavorite, advance, syncs } = await device();
    const release = server.hold();
    sync.foreground();
    await advance(0);
    await addFavorite('w_one');
    sync.background();
    release();
    await advance(0);

    expect(syncs()).toBe(1);
    expect(server.sync.recordsOf('anna@mail.com').has('favorites.w_one')).toBe(true);
  });

  it('a `highest` record on the return, never with the push of the background, so a higher one of the Account stays', async () => {
    const { sync, server, userState, addFavorite, pushFromElsewhere, time, advance, pushes } =
      await device();
    const best = gameRecords.gameBest.record('mode');
    sync.foreground();
    await advance(0);
    await pushFromElsewhere([{ key: best.key, value: 12, changedAt: time.clock.now().getTime() }]);
    await advance(1_000);
    await userState.write(best.change(5));
    await addFavorite('w_one');
    const before = pushes();

    sync.background();
    await advance(0);

    const kept = server.sync.recordsOf('anna@mail.com');
    expect(pushes()).toBe(before + 1);
    expect(kept.has('favorites.w_one')).toBe(true);
    expect(kept.get(best.key)?.value).toBe(12);

    sync.foreground();
    await advance(0);
    expect(await userState.read(best)).toBe(12);
  });

  it('nothing on the way to the background when only a `highest` record waits', async () => {
    const { sync, server, userState, advance, pushes } = await device();
    const best = gameRecords.gameBest.record('mode');
    sync.foreground();
    await advance(0);
    await userState.write(best.change(5));

    sync.background();
    await advance(0);
    expect(pushes()).toBe(0);

    sync.foreground();
    await advance(0);
    expect(server.sync.recordsOf('anna@mail.com').get(best.key)?.value).toBe(5);
  });

  it('whole on the way to the background when no sync with the Account went through yet', async () => {
    const { sync, server, network, addFavorite, advance, syncs } = await device();
    network.up = false;
    sync.foreground();
    await advance(HOUR);
    network.up = true;
    await addFavorite('w_one');

    sync.background();
    await advance(0);

    expect(syncs()).toBe(1);
    expect(server.sync.recordsOf('anna@mail.com').has('favorites.w_one')).toBe(true);
  });

  it('keeps the time of the last whole sync through a push of the background', async () => {
    const { sync, addFavorite, advance } = await device();
    sync.foreground();
    await advance(0);
    const { syncedAt } = sync.state;
    await advance(10_000);
    await addFavorite('w_one');

    sync.background();
    await advance(0);

    expect(sync.state).toEqual({ syncedAt, running: false, offline: false, refused: undefined });
  });

  it('not when the app goes to the background with nothing to send, nor after a write there', async () => {
    const { sync, userState, addFavorite, advance, syncs } = await device();
    sync.foreground();
    await advance(0);
    await userState.write(userStateRecords.vibration.change(false));
    sync.background();
    await addFavorite('w_one');
    await advance(HOUR);

    expect(syncs()).toBe(1);
  });

  it('when a Session starts in the foreground', async () => {
    const { sync, account, server, addFavorite, advance, syncs } = await device({
      signedIn: false,
    });
    await addFavorite('w_one');
    sync.foreground();
    await advance(0);
    expect(syncs()).toBe(0);

    await account.requestCode('anna@mail.com');
    await account.verifyCode('100001');
    await advance(0);

    expect(syncs()).toBe(1);
    expect(server.sync.recordsOf('anna@mail.com').has('favorites.w_one')).toBe(true);
  });

  it('not before the first return to the foreground', async () => {
    const { addFavorite, advance, syncs } = await device();
    await addFavorite('w_one');
    await advance(HOUR);

    expect(syncs()).toBe(0);
  });

  it('not when a Session starts in the background, but at the next return to the foreground', async () => {
    const { sync, account, server, addFavorite, advance, syncs } = await device({
      signedIn: false,
    });
    await addFavorite('w_one');
    await account.requestCode('anna@mail.com');
    await account.verifyCode('100001');
    await advance(HOUR);
    expect(syncs()).toBe(0);

    sync.foreground();
    await advance(0);

    expect(syncs()).toBe(1);
    expect(server.sync.recordsOf('anna@mail.com').has('favorites.w_one')).toBe(true);
  });

  it('when a Session starts with Google in the foreground, so the first Google sign-in merges the device’s user state', async () => {
    const { sync, account, googleSheet, server, addFavorite, advance, syncs } = await device({
      signedIn: false,
    });
    await addFavorite('w_one');
    sync.foreground();
    googleSheet.signsIn('anna@mail.com');

    await account.signInWithGoogle();
    await advance(0);

    expect(syncs()).toBe(1);
    expect(server.sync.recordsOf('anna@mail.com').has('favorites.w_one')).toBe(true);
  });

  it('when a Session starts with Apple in the foreground, so the first Apple sign-in merges the device’s user state', async () => {
    const { sync, account, appleSheet, server, addFavorite, advance, syncs } = await device({
      signedIn: false,
    });
    await addFavorite('w_one');
    sync.foreground();
    appleSheet.signsIn('anna@mail.com');

    await account.signInWithApple();
    await advance(0);

    expect(syncs()).toBe(1);
    expect(server.sync.recordsOf('anna@mail.com').has('favorites.w_one')).toBe(true);
  });

  it('not when Apple refuses the token: the device stays signed out and nothing is merged', async () => {
    const { sync, account, appleSheet, server, addFavorite, advance, syncs } = await device({
      signedIn: false,
    });
    await addFavorite('w_one');
    sync.foreground();
    appleSheet.signsIn('anna@mail.com', { expired: true });

    await account.signInWithApple();
    await advance(0);

    expect(account.state).toMatchObject({ status: 'signed-out', problem: 'refused' });
    expect(syncs()).toBe(0);
    expect(server.sync.recordsOf('anna@mail.com').size).toBe(0);
  });
});

describe('Sync syncs nothing', () => {
  it('without a Session, and tells its subscribers nothing', async () => {
    const { sync, addFavorite, advance, syncs } = await device({ signedIn: false });
    let told = 0;
    sync.subscribe(() => {
      told += 1;
    });
    sync.foreground();
    await addFavorite('w_one');
    await advance(HOUR);

    expect(syncs()).toBe(0);
    expect(told).toBe(0);
    expect(sync.state).toEqual({
      syncedAt: undefined,
      running: false,
      offline: false,
      refused: undefined,
    });
  });

  it('when the Account changes without a sign-in or a sign-out', async () => {
    const { sync, account, advance, syncs } = await device();
    sync.foreground();
    await advance(0);
    expect(syncs()).toBe(1);

    await account.delete();
    await advance(HOUR);

    expect(syncs()).toBe(1);
  });

  it.each(['sync', 'account'] as const)('with `%s` off, read each time', async (feature) => {
    const { sync, switchedOff, addFavorite, advance, syncs } = await device({ off: [feature] });
    sync.foreground();
    await advance(0);
    expect(syncs()).toBe(0);

    switchedOff.delete(feature);
    sync.background();
    sync.foreground();
    await advance(0);
    expect(syncs()).toBe(1);

    switchedOff.add(feature);
    await addFavorite('w_one');
    await advance(HOUR);
    expect(syncs()).toBe(1);
  });
});

describe('Sync pulls', () => {
  it('each next sync after the cursor the last one kept', async () => {
    const { sync, advance, pulledAfter } = await device();
    sync.foreground();
    await advance(0);
    sync.background();
    sync.foreground();
    await advance(0);

    expect(pulledAfter).toEqual([undefined, CURSOR_AFTER_FIRST_PULL]);
  });
});

describe('Sync runs one sync at a time', () => {
  it('and one more after it for every moment during it', async () => {
    const { sync, server, addFavorite, advance, syncs } = await device();
    const release = server.hold();
    sync.foreground();
    await advance(0);
    expect(sync.state.running).toBe(true);

    await addFavorite('w_one');
    sync.background();
    sync.foreground();
    sync.background();
    sync.foreground();
    await advance(0);
    expect(syncs()).toBe(1);
    release();
    await advance(HOUR);

    expect(syncs()).toBe(2);
    expect(server.sync.recordsOf('anna@mail.com').has('favorites.w_one')).toBe(true);
    expect(sync.state.running).toBe(false);
  });
});

// Spec #378: failures follow one rule.
describe('Sync tries a sync again', () => {
  it.each(['offline', 'server-error'] as const)(
    'when it fails with `%s`, with backoff and jitter',
    async (reason) => {
      const { sync, server, addFavorite, advance, syncs } = await device();
      await addFavorite('w_one');
      server.failNext({ procedure: 'sync.push', reason });
      sync.foreground();
      await advance(0);
      expect(server.calls.filter((call) => call.startsWith('sync.'))).toEqual([
        'sync.pull',
        'sync.push',
      ]);

      // The first wait is between half and all of 1 s: 750 ms with a draw of 0.5.
      await advance(749);
      expect(syncs()).toBe(1);
      await advance(1);

      expect(server.calls.filter((call) => call.startsWith('sync.'))).toEqual([
        'sync.pull',
        'sync.push',
        'sync.pull',
        'sync.push',
      ]);
      expect(server.sync.recordsOf('anna@mail.com').has('favorites.w_one')).toBe(true);
      expect(sync.state).toMatchObject({ running: false, offline: false, refused: undefined });
    },
  );

  it('at most 3 times, and then says it waits for the network', async () => {
    const { sync, network, advance, syncs } = await device();
    network.up = false;
    sync.foreground();
    await advance(HOUR);

    expect(network.unanswered).toBe(4);
    expect(syncs()).toBe(0);
    expect(sync.state).toEqual({
      syncedAt: undefined,
      running: false,
      offline: true,
      refused: undefined,
    });

    network.up = true;
    sync.background();
    sync.foreground();
    await advance(0);
    expect(sync.state).toMatchObject({ running: false, offline: false, refused: undefined });
  });

  it.each(['unexpected', 'not-found', 'too-many-records'] as const)(
    'never when it fails with `%s`',
    async (reason) => {
      const { sync, server, addFavorite, advance } = await device();
      await addFavorite('w_one');
      server.failNext({ procedure: 'sync.push', reason });
      sync.foreground();
      await advance(HOUR);

      expect(server.calls.filter((call) => call.startsWith('sync.'))).toEqual([
        'sync.pull',
        'sync.push',
      ]);
      expect(sync.state).toEqual({
        syncedAt: undefined,
        running: false,
        offline: false,
        refused: reason,
      });
    },
  );

  it('says the Account refused the changes until a sync goes through, and sends them to the next Session', async () => {
    const { sync, server, account, addFavorite, advance } = await device();
    sync.foreground();
    await advance(0);
    expect(sync.state).toMatchObject({ refused: undefined });
    const syncedAt = sync.state.syncedAt;
    await addFavorite('w_one');
    server.failNext({ procedure: 'sync.push', reason: 'too-many-records' });
    await advance(SYNC_AFTER_WRITE_EVERY);
    expect(sync.state).toEqual({
      syncedAt,
      running: false,
      offline: false,
      refused: 'too-many-records',
    });

    // The next moment pulls, sends the refused batch no more and still says so.
    const before = server.calls.length;
    sync.background();
    sync.foreground();
    await advance(0);
    expect(server.calls.slice(before)).toEqual(['sync.pull']);
    expect(sync.state).toMatchObject({ refused: 'too-many-records' });

    // The Session ends: nothing is refused, and the next Session gets the changes.
    await account.signOut();
    await advance(0);
    expect(sync.state).toMatchObject({ refused: undefined });
    await account.requestCode('borys@mail.com');
    await account.verifyCode(server.account.sentCodes.at(-1)?.code ?? '');
    await advance(0);
    expect(server.sync.recordsOf('borys@mail.com').has('favorites.w_one')).toBe(true);
  });
});

describe('Sync, when too many requests', () => {
  it('waits for the Retry-After and syncs then', async () => {
    const { sync, server, time, advance, syncs } = await device();
    server.failNext({ procedure: 'sync.pull', reason: 'too-many-requests', retryAfter: 60 });
    sync.foreground();
    await advance(59_999);
    expect(syncs()).toBe(1);
    await advance(1);

    expect(syncs()).toBe(2);
    expect(sync.state.syncedAt).toEqual(time.clock.now());
  });

  it('syncs at no moment sooner', async () => {
    const { sync, server, addFavorite, advance, syncs } = await device();
    server.failNext({ procedure: 'sync.pull', reason: 'too-many-requests', retryAfter: 60 });
    sync.foreground();
    await advance(0);
    expect(syncs()).toBe(1);

    await addFavorite('w_one');
    await advance(30_000);
    sync.background();
    sync.foreground();
    await advance(29_999);
    expect(syncs()).toBe(1);
    await advance(1);

    expect(syncs()).toBe(2);
    expect(server.sync.recordsOf('anna@mail.com').has('favorites.w_one')).toBe(true);
  });

  it('does not sync when the Retry-After ends in the background', async () => {
    const { sync, server, advance, syncs } = await device();
    server.failNext({ procedure: 'sync.pull', reason: 'too-many-requests', retryAfter: 60 });
    const release = server.hold();
    sync.foreground();
    await advance(0);
    sync.background();
    release();
    await advance(HOUR);

    expect(syncs()).toBe(1);
  });

  it('syncs no write on the way to the background, but at the return once the Retry-After ends', async () => {
    const { sync, server, addFavorite, advance, syncs } = await device();
    server.failNext({ procedure: 'sync.pull', reason: 'too-many-requests', retryAfter: 120 });
    sync.foreground();
    await advance(0);
    await addFavorite('w_one');
    sync.background();
    await advance(60_000);
    expect(syncs()).toBe(1);

    sync.foreground();
    await advance(60_000);
    expect(syncs()).toBe(2);
    expect(server.sync.recordsOf('anna@mail.com').has('favorites.w_one')).toBe(true);
  });

  it('holds a moment that came during the sync the Retry-After answered', async () => {
    const { sync, server, advance, syncs } = await device();
    server.failNext({ procedure: 'sync.pull', reason: 'too-many-requests', retryAfter: 60 });
    const release = server.hold();
    sync.foreground();
    await advance(0);
    sync.background();
    sync.foreground();
    release();
    await advance(59_999);
    expect(syncs()).toBe(1);
    await advance(1);

    expect(syncs()).toBe(2);
  });

  it('waits for the Retry-After of a later answer after one that said nothing of when', async () => {
    const { sync, server, addFavorite, advance, syncs } = await device();
    server.failNext({ procedure: 'sync.pull', reason: 'too-many-requests' });
    sync.foreground();
    await advance(0);
    expect(syncs()).toBe(1);

    server.failNext({ procedure: 'sync.pull', reason: 'too-many-requests', retryAfter: 60 });
    await addFavorite('w_one');
    await advance(SYNC_AFTER_WRITE_EVERY);
    expect(syncs()).toBe(2);
    await advance(60_000);

    expect(syncs()).toBe(3);
  });

  it('syncs at the next moment when the answer says nothing of when', async () => {
    const { sync, server, advance, syncs } = await device();
    server.failNext({ procedure: 'sync.pull', reason: 'too-many-requests' });
    sync.foreground();
    await advance(HOUR);
    expect(syncs()).toBe(1);

    sync.background();
    sync.foreground();
    await advance(0);
    expect(syncs()).toBe(2);
  });
});

describe('Sync, when the device fails to write a sync', () => {
  it('stops it quietly and syncs at the next moment', async () => {
    const { sync, pushFromElsewhere, disk, time, advance, syncs } = await device();
    await pushFromElsewhere([{ key: 'settings.theme', value: 'dark', changedAt: 1 }]);
    disk.refuses = () => true;
    sync.foreground();
    await advance(HOUR);
    expect(syncs()).toBe(1);
    expect(sync.state).toEqual({
      syncedAt: undefined,
      running: false,
      offline: false,
      refused: undefined,
    });

    disk.refuses = () => false;
    sync.background();
    sync.foreground();
    await advance(0);
    expect(syncs()).toBe(2);
    expect(sync.state.syncedAt).toEqual(time.clock.now());
  });

  it('says the user state may have changed when the store refuses a pull’s write', async () => {
    const { sync, pushFromElsewhere, disk, advance, changes } = await device();
    await pushFromElsewhere([{ key: 'settings.theme', value: 'dark', changedAt: 1 }]);
    disk.refuses = () => true;
    sync.foreground();
    await advance(HOUR);

    expect(changes()).toBe(1);
  });

  it('says the user state may have changed when it fails after a pull wrote', async () => {
    const { sync, pushFromElsewhere, disk, userState, addFavorite, advance, changes } =
      await device();
    await pushFromElsewhere([{ key: 'settings.theme', value: 'dark', changedAt: 1 }]);
    await addFavorite('w_one');
    // The store refuses only the deletion of the pending changes the push sent.
    disk.refuses = (changes) => [...changes.values()].every((value) => value === undefined);
    sync.foreground();
    await advance(0);

    expect(await userState.read(theme)).toBe('dark');
    expect(changes()).toBe(1);
  });

  it('says the sync went through and reports the error when only its time fails to be kept', async () => {
    const { sync, userState, time, advance, reported } = await device({
      refuses: (changes) => changes.has('sync.syncedAt'),
    });
    sync.foreground();
    await advance(0);

    expect(sync.state).toEqual({
      syncedAt: time.clock.now(),
      running: false,
      offline: false,
      refused: undefined,
    });
    expect(await userState.cursor()).toBe(CURSOR_AFTER_FIRST_PULL);
    expect(reported).toEqual([new Error('disk full')]);
  });
});

// Spec #378: a 401 goes to the Account; signing out keeps the words.
describe('Sync and the end of a Session', () => {
  it('signs out quietly when the backend says the Session has ended, and syncs no more', async () => {
    const { sync, server, account, userState, addFavorite, advance, syncs } = await device();
    sync.foreground();
    await advance(0);
    await addFavorite('w_one');
    server.failNext({ procedure: 'sync.pull', reason: 'unauthorized' });
    await advance(SYNC_AFTER_WRITE_EVERY);

    expect(account.state).toEqual({
      status: 'signed-out',
      inFlight: undefined,
      problem: undefined,
    });
    expect(syncs()).toBe(2);
    expect(await userState.cursor()).toBeUndefined();
    expect([...(await userState.pendingChanges()).keys()]).toEqual(['favorites.w_one']);

    await addFavorite('w_two');
    await advance(HOUR);
    expect(syncs()).toBe(2);
  });

  it('forgets the cursor at a sign-out and keeps the pending changes and the words', async () => {
    const { sync, account, userState, records, time, addFavorite, advance } = await device();
    sync.foreground();
    await advance(0);
    expect(sync.state.syncedAt).toEqual(time.clock.now());
    expect(await userState.cursor()).toBe(CURSOR_AFTER_FIRST_PULL);
    await addFavorite('w_one');

    await account.signOut();
    await advance(0);

    expect(await userState.cursor()).toBeUndefined();
    expect([...(await userState.pendingChanges()).keys()]).toEqual(['favorites.w_one']);
    expect(records.has('favorites.w_one')).toBe(true);
    expect(sync.state).toEqual({
      syncedAt: undefined,
      running: false,
      offline: false,
      refused: undefined,
    });
  });

  it('forgets the cursor and the time of the last sync when the Account is deleted', async () => {
    const { sync, account, userState, addFavorite, advance } = await device();
    sync.foreground();
    await advance(0);
    await addFavorite('w_one');

    await account.delete();
    await advance(0);

    expect(account.state).toMatchObject({ status: 'signed-out' });
    expect(await userState.cursor()).toBeUndefined();
    expect(await userState.read(syncSyncedAt)).toBeUndefined();
    expect([...(await userState.pendingChanges()).keys()]).toEqual(['favorites.w_one']);
  });

  it('tries no more once the Session ends while it waits to try again', async () => {
    const { sync, account, network, advance } = await device();
    network.up = false;
    sync.foreground();
    await advance(0);
    expect(network.unanswered).toBe(1);

    await account.signOut();
    await advance(HOUR);

    expect(network.unanswered).toBe(1);
    expect(sync.state).toEqual({
      syncedAt: undefined,
      running: false,
      offline: false,
      refused: undefined,
    });
  });

  it('forgets the cursor once a sync running at the sign-out ends', async () => {
    const { sync, server, account, userState, advance, pushFromElsewhere } = await device();
    await pushFromElsewhere([{ key: 'settings.theme', value: 'dark', changedAt: 1 }]);
    const release = server.hold();
    sync.foreground();
    await advance(0);

    await account.signOut();
    release();
    await advance(0);

    expect(await userState.read(theme)).toBe('dark');
    expect(await userState.cursor()).toBeUndefined();
    expect(sync.state).toEqual({
      syncedAt: undefined,
      running: false,
      offline: false,
      refused: undefined,
    });
  });

  it('says nothing was refused of a Session that ended while its sync ran', async () => {
    const { sync, server, account, addFavorite, advance } = await device();
    await addFavorite('w_one');
    server.failNext({ procedure: 'sync.push', reason: 'unexpected' });
    const release = server.hold();
    sync.foreground();
    await advance(0);

    await account.signOut();
    release();
    await advance(0);

    expect(sync.state).toEqual({
      syncedAt: undefined,
      running: false,
      offline: false,
      refused: undefined,
    });
  });

  it('stops running when the Session ends while the time of its sync is kept', async () => {
    const { sync, account, disk, advance } = await device();
    disk.waits = (changes) =>
      changes.get(syncSyncedAt.key) === undefined ? Promise.resolve() : account.signOut();
    sync.foreground();
    await advance(0);

    expect(account.state).toMatchObject({ status: 'signed-out' });
    expect(sync.state).toEqual({
      syncedAt: undefined,
      running: false,
      offline: false,
      refused: undefined,
    });
  });

  it('syncs the next Account after a sign-out that left nothing to forget, even when the store refuses to forget', async () => {
    const { sync, account, server, disk, switchedOff, advance, syncs } = await device({
      off: ['sync'],
    });
    sync.foreground();
    await advance(0);
    disk.refuses = (changes) =>
      changes.has(syncCursor.key) && changes.get(syncCursor.key) === undefined;
    await account.signOut();
    await advance(0);

    switchedOff.delete('sync');
    await account.requestCode('borys@mail.com');
    await account.verifyCode(server.account.sentCodes.at(-1)?.code ?? '');
    await advance(0);

    expect(syncs()).toBe(1);
  });

  it('syncs no next Account from a cursor an ended Session left before the launch and the store failed to forget', async () => {
    const forgetting = (changes: UserStateChanges) =>
      changes.has(syncCursor.key) && changes.get(syncCursor.key) === undefined;
    const { sync, account, server, disk, advance, syncs, pulledAfter } = await device({
      signedIn: false,
      left: [[syncCursor.key, '7']],
      refuses: forgetting,
    });
    sync.foreground();
    await account.requestCode('borys@mail.com');
    await account.verifyCode(server.account.sentCodes.at(-1)?.code ?? '');
    await advance(0);
    expect(syncs()).toBe(0);

    disk.refuses = () => false;
    sync.background();
    sync.foreground();
    await advance(0);
    expect(pulledAfter).toEqual([undefined]);
  });

  it('syncs no next Account from the cursor of a Session that failed to be forgotten', async () => {
    const { sync, account, server, userState, disk, advance, syncs, pulledAfter } = await device();
    sync.foreground();
    await advance(0);
    expect(syncs()).toBe(1);
    // The store refuses to forget the cursor, and nothing else.
    disk.refuses = (changes) =>
      changes.has(syncCursor.key) && changes.get(syncCursor.key) === undefined;
    await account.signOut();
    await advance(0);
    expect(await userState.cursor()).toBe(CURSOR_AFTER_FIRST_PULL);

    await account.requestCode('borys@mail.com');
    await account.verifyCode(server.account.sentCodes.at(-1)?.code ?? '');
    await advance(0);
    expect(account.state).toMatchObject({ status: 'signed-in', email: 'borys@mail.com' });
    expect(syncs()).toBe(1);

    disk.refuses = () => false;
    sync.background();
    sync.foreground();
    await advance(0);
    expect(syncs()).toBe(2);
    expect(pulledAfter).toEqual([undefined, undefined]);
  });

  it.each([
    ['a cursor', syncCursor.key, '7'],
    ['the time of the last sync', syncSyncedAt.key, JSON.stringify('2026-10-17T09:00:00.000Z')],
  ])('forgets %s left from a Session that ended before the launch', async (_, key, value) => {
    const records = new Map([[key, value]]);
    const userState = trackChanges({
      userState: await openUserState({ port: createMemoryUserStatePort(records) }),
      clock: fakeClock().clock,
    });
    const time = fakeClock();
    const sync = await openSync({
      userState,
      backend: createFakeBackend({ clock: time.clock }).backend,
      account: await openAccount({
        backend: createFakeBackend().backend,
        edition: { id: 'uk', isFeatureEnabled: () => false },
        googleSheet: createFakeGoogleSignInSheet(),
        appleSheet: createFakeAppleSignInSheet(),
        sessions: createMemorySessionStore(),
        userState,
        clock: time.clock,
        schedule: testSchedule(time).schedule,
        random: randomOf(0.5),
      }),
      edition: { id: 'uk', isFeatureEnabled: () => true },
      clock: time.clock,
      schedule: testSchedule(time).schedule,
      random: randomOf(0.5),
    });

    expect(sync.state.syncedAt).toBeUndefined();
    expect(await userState.cursor()).toBeUndefined();
    expect(await userState.read(syncSyncedAt)).toBeUndefined();
  });

  // Ticket #2128: the Session changed while Sync was closed, as with its switch off in effect.
  it('pulls the next Account from its first record when its Session started while Sync was closed', async () => {
    const before = await device();
    const { token } = await signInByCode(before.server, 'oleh@mail.com');
    await before.server.backend.sync.push(
      {
        editionId: 'uk',
        changes: [{ key: 'favorites.w_old', value: FIRST_INSTANT, changedAt: 1 }],
      },
      { context: { token } },
    );
    await before.addFavorite('w_one');
    // The second sync pulls what the first pushed, so the cursor moves.
    before.sync.foreground();
    await before.advance(0);
    before.sync.foreground();
    await before.advance(0);
    expect(await before.userState.cursor()).toBeGreaterThan(1);

    // The next opening of Sync finds another Account's Session and the cursor as it stood.
    const { sync, advance, userState, server, pulledAfter } = await device({
      email: 'oleh@mail.com',
      kept: { server: before.server, records: before.records },
    });
    sync.foreground();
    await advance(0);

    // Its older record arrives, and the device's own get the first-sign-in change.
    expect(pulledAfter[0]).toBeUndefined();
    expect(await userState.read(favorites.record('w_old'))).toBe(FIRST_INSTANT);
    expect(server.sync.recordsOf('oleh@mail.com').has('favorites.w_one')).toBe(true);
    expect(sync.state.refused).toBeUndefined();
  });

  it('keeps the place of the same Account at the next opening of Sync', async () => {
    const before = await device();
    await before.addFavorite('w_one');
    // The second sync pulls what the first pushed, so the cursor moves.
    before.sync.foreground();
    await before.advance(0);
    before.sync.foreground();
    await before.advance(0);
    const cursor = await before.userState.cursor();

    const { sync, advance, pulledAfter } = await device({
      kept: { server: before.server, records: before.records },
    });
    sync.foreground();
    await advance(0);

    expect(cursor).toBeGreaterThan(0);
    expect(pulledAfter).toEqual([cursor]);
  });

  it('takes a cursor an older app kept, which names no Account, as its Session’s, once', async () => {
    const before = await device();
    await before.addFavorite('w_one');
    // The second sync pulls what the first pushed, so the cursor moves.
    before.sync.foreground();
    await before.advance(0);
    before.sync.foreground();
    await before.advance(0);
    const cursor = await before.userState.cursor();
    const older = new Map(before.records);
    older.delete('sync.cursorAccount');

    const first = await device({ kept: { server: before.server, records: older } });
    first.sync.foreground();
    await first.advance(0);
    expect(first.pulledAfter).toEqual([cursor]);

    // From then on it is that Account's: another's Session starts from the first record.
    const next = await device({
      email: 'oleh@mail.com',
      kept: { server: before.server, records: first.records },
    });
    next.sync.foreground();
    await next.advance(0);
    expect(next.pulledAfter[0]).toBeUndefined();
  });

  it('opens signed out even when the store fails to read what an ended Session left', async () => {
    const time = fakeClock();
    const kept = trackChanges({
      userState: await openUserState({ port: createMemoryUserStatePort() }),
      clock: time.clock,
    });
    const userState = {
      ...kept,
      read: () => Promise.reject(new Error('disk unreadable')),
      cursor: () => Promise.reject(new Error('disk unreadable')),
    };

    const sync = await openSync({
      userState,
      backend: createFakeBackend({ clock: time.clock }).backend,
      account: await openAccount({
        backend: createFakeBackend().backend,
        edition: { id: 'uk', isFeatureEnabled: () => false },
        googleSheet: createFakeGoogleSignInSheet(),
        appleSheet: createFakeAppleSignInSheet(),
        sessions: createMemorySessionStore(),
        userState: kept,
        clock: time.clock,
        schedule: testSchedule(time).schedule,
        random: randomOf(0.5),
      }),
      edition: { id: 'uk', isFeatureEnabled: () => true },
      clock: time.clock,
      schedule: testSchedule(time).schedule,
      random: randomOf(0.5),
    });

    expect(sync.state).toEqual({
      syncedAt: undefined,
      running: false,
      offline: false,
      refused: undefined,
    });
  });
});

// Spec #378: the snapshot for the status line, and the changed signal.
describe('Sync says how it went', () => {
  it('while a sync runs, and when the last one went through', async () => {
    const { sync, server, time, advance } = await device();
    const told: unknown[] = [];
    sync.subscribe(() => told.push(sync.state));
    const release = server.hold();

    sync.foreground();
    await advance(0);
    expect(sync.state).toEqual({
      syncedAt: undefined,
      running: true,
      offline: false,
      refused: undefined,
    });
    time.advance(2_000);
    release();
    await advance(0);

    expect(sync.state).toEqual({
      syncedAt: new Date('2026-10-18T09:00:02.000Z'),
      running: false,
      offline: false,
      refused: undefined,
    });
    expect(told).toEqual([
      { syncedAt: undefined, running: true, offline: false, refused: undefined },
      {
        syncedAt: new Date('2026-10-18T09:00:02.000Z'),
        running: false,
        offline: false,
        refused: undefined,
      },
    ]);
  });

  it('when the last sync went through, at the next launch too', async () => {
    const { sync, server, account, userState, time, advance } = await device();
    sync.foreground();
    await advance(0);
    const syncedAt = sync.state.syncedAt;
    expect(syncedAt).toEqual(new Date('2026-10-18T09:00:00.000Z'));

    const relaunched = await openSync({
      userState,
      backend: server.backend,
      account,
      edition: { id: 'uk', isFeatureEnabled: () => true },
      clock: time.clock,
      schedule: testSchedule(time).schedule,
      random: randomOf(0.5),
    });

    expect(relaunched.state).toEqual({
      syncedAt,
      running: false,
      offline: false,
      refused: undefined,
    });
  });

  it('that the user state changed, once per sync whose pull wrote something', async () => {
    const { sync, pushFromElsewhere, time, addFavorite, advance, changes } = await device();
    sync.foreground();
    await advance(0);
    expect(changes()).toBe(0);

    time.advance(HOUR);
    await pushFromElsewhere([
      {
        key: 'favorites.w_one',
        value: '2026-10-18T10:00:00.000Z',
        changedAt: time.clock.now().getTime(),
      },
      { key: 'settings.theme', value: 'dark', changedAt: time.clock.now().getTime() },
    ]);
    sync.background();
    sync.foreground();
    await advance(0);
    expect(changes()).toBe(1);

    await addFavorite('w_two');
    await advance(SYNC_AFTER_WRITE_EVERY);
    sync.background();
    sync.foreground();
    await advance(0);
    expect(changes()).toBe(1);
  });

  it('brings back no record a later version of the user state dropped', async () => {
    const { sync, pushFromElsewhere, records, advance, changes } = await device();
    await pushFromElsewhere([
      { key: 'mix.rarityFloor', value: 2, changedAt: 1 },
      { key: 'mix.rarityCeiling', value: 4, changedAt: 1 },
      { key: 'settings.theme', value: 'dark', changedAt: 1 },
    ]);

    sync.foreground();
    await advance(0);

    expect(records.get('settings.theme')).toBe(JSON.stringify('dark'));
    expect([...records.keys()].filter((key) => key.startsWith('mix.rarity'))).toEqual([]);
    expect(changes()).toBe(1);
  });

  it('that the user state changed when a sync that wrote something fails after', async () => {
    const { sync, server, addFavorite, advance, changes, pushFromElsewhere } = await device();
    await pushFromElsewhere([{ key: 'settings.theme', value: 'dark', changedAt: 1 }]);
    await addFavorite('w_one');
    server.failNext({ procedure: 'sync.push', reason: 'not-found' });
    sync.foreground();
    await advance(HOUR);

    expect(changes()).toBe(1);
  });
});
