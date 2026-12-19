import { describe, expect, it } from 'vitest';

import { createSettings, openComposition, type UserStatePort } from '../index';
import { type UserStateChanges } from '../ports';
import { createMemoryContentPort } from '../testing';
import { fakeClock, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from './user-state';
import { trackChanges } from './tracked-user-state';
import { userStateRecords } from '../user-state-schema';

const {
  activeDays,
  collections,
  cycle,
  favorites,
  feedPosition,
  fontSize,
  gameBest,
  notificationTimes,
  seen,
  syncAccountChangedAt,
  syncCursor,
  theme,
  vibration,
} = userStateRecords;

/** A tracked user state over records in memory, with the batches its port was handed. */
async function tracked(records = new Map<string, string>(), port?: UserStatePort) {
  const time = fakeClock('2026-10-18T09:00:00.000Z');
  const memory = port ?? createMemoryUserStatePort(records);
  const writes: UserStateChanges[] = [];
  const userState = await openUserState({
    port: { ...memory, write: (changes) => (writes.push(changes), memory.write(changes)) },
  });
  writes.length = 0;
  return { userState: trackChanges({ userState, clock: time.clock }), records, writes, time };
}

// Spec #378, "The device side": every write of a synced record leaves its pending change.
describe('the tracked user state', () => {
  it('tells a watcher the keys each write wrote, its pending changes with them', async () => {
    const { userState } = await tracked();
    const written: ReadonlySet<string>[] = [];
    userState.watch((keys) => written.push(keys));

    await userState.write(favorites.record('w_1').change('2026-10-18T08:59:00.000Z'));

    expect(written).toEqual([new Set(['favorites.w_1', 'sync.pending.favorites.w_1'])]);
  });

  it('writes the pending change of a synced record, with the clock’s time, in the same batch', async () => {
    const { userState, writes } = await tracked();

    await userState.write(favorites.record('w_1').change('2026-10-18T08:59:00.000Z'));

    expect(writes).toEqual([
      new Map([
        ['favorites.w_1', '"2026-10-18T08:59:00.000Z"'],
        [
          'sync.pending.favorites.w_1',
          '{"changedAt":"2026-10-18T09:00:00.000Z","value":"\\"2026-10-18T08:59:00.000Z\\""}',
        ],
      ]),
    ]);
    expect(await userState.pendingChanges()).toEqual(
      new Map([
        [
          'favorites.w_1',
          {
            changedAt: new Date('2026-10-18T09:00:00.000Z'),
            value: '"2026-10-18T08:59:00.000Z"',
          },
        ],
      ]),
    );
  });

  it('replaces the pending change of a key with the next write of it', async () => {
    const { userState, time } = await tracked();

    await userState.write(theme.change('dark'));
    time.advance(60_000);
    await userState.write(theme.change('light'));

    expect(await userState.pendingChanges()).toEqual(
      new Map([
        ['settings.theme', { changedAt: new Date('2026-10-18T09:01:00.000Z'), value: '"light"' }],
      ]),
    );
  });

  it('writes a tombstone for a deletion', async () => {
    const { userState, records } = await tracked(
      new Map([['favorites.w_1', '"2026-10-17T08:00:00.000Z"']]),
    );

    await userState.write(favorites.record('w_1').change(undefined));

    expect(records.has('favorites.w_1')).toBe(false);
    expect(await userState.pendingChanges()).toEqual(
      new Map([
        ['favorites.w_1', { changedAt: new Date('2026-10-18T09:00:00.000Z'), value: undefined }],
      ]),
    );
  });

  it('tracks every synced record of a batch, the Active Days and a Best result too', async () => {
    const { userState } = await tracked();

    await userState.write(
      new Map([
        ...activeDays.record('2026-10-18').change(true),
        ...gameBest.record('guess-word').change(9),
        ...collections
          .record('k_1')
          .change({ name: 'Море', createdAt: '2026-10-18T09:00:00.000Z' }),
      ]),
    );

    expect([...(await userState.pendingChanges()).keys()].sort()).toEqual([
      'activeDays.2026-10-18',
      'collections.k_1',
      'game.bestRight.guess-word',
    ]);
  });

  it('writes no pending change for a `device-only` record, the schema version, a pending change or the cursor', async () => {
    const { userState, writes } = await tracked();
    const batch = new Map([
      ...vibration.change(false),
      ...notificationTimes.change(['09:00']),
      ...feedPosition.change({ entryId: 'w_1', date: '2026-10-18' }),
      ['schema.version', '4'],
      ['sync.pending.favorites.w_1', '{"changedAt":"2026-10-18T08:00:00.000Z","value":null}'],
      ...syncCursor.change(42),
    ]);

    await userState.write(batch);

    expect(writes).toEqual([batch]);
    expect(await userState.cursor()).toBe(42);
  });

  it('leaves no pending change when the write fails', async () => {
    const records = new Map<string, string>();
    const memory = createMemoryUserStatePort(records);
    let failing = false;
    const { userState } = await tracked(records, {
      ...memory,
      write: (changes) =>
        failing ? Promise.reject(new Error('disk full')) : memory.write(changes),
    });
    failing = true;

    await expect(userState.write(theme.change('dark'))).rejects.toThrow('disk full');

    failing = false;
    expect(await userState.pendingChanges()).toEqual(new Map());
    // The failure holds back no later write.
    await userState.write(theme.change('light'));
    expect([...(await userState.pendingChanges()).keys()]).toEqual(['settings.theme']);
  });

  it('tells its subscribers after each write that left a pending change, and only then', async () => {
    const records = new Map<string, string>();
    const memory = createMemoryUserStatePort(records);
    let failing = false;
    const { userState } = await tracked(records, {
      ...memory,
      write: (changes) =>
        failing ? Promise.reject(new Error('disk full')) : memory.write(changes),
    });
    let told = 0;
    const stop = userState.subscribe(() => {
      told += 1;
    });

    await userState.write(theme.change('dark'));
    expect(told).toBe(1);
    await userState.write(vibration.change(false));
    await userState.merge(() =>
      Promise.resolve({ untracked: new Map(), tracked: gameBest.record('guess-word').change(3) }),
    );
    await userState.deleteSent(await userState.pendingChanges());
    failing = true;
    await expect(userState.write(theme.change('light'))).rejects.toThrow('disk full');
    failing = false;
    expect(told).toBe(1);

    stop();
    await userState.write(theme.change('light'));
    expect(told).toBe(1);
  });

  it('back-fills nothing for the records written before 0.8, and has no cursor before a sync', async () => {
    const { userState } = await tracked(
      new Map([
        ['schema.version', '3'],
        ['favorites.w_1', '"2026-10-17T08:00:00.000Z"'],
        ['settings.theme', '"dark"'],
      ]),
    );

    expect(await userState.pendingChanges()).toEqual(new Map());
    expect(await userState.cursor()).toBeUndefined();
  });

  // Review 1.0: the Cycle a launch opened still writes after a pull brought the Account's further one.
  it('never brings a `highest` record lower, and writes the rest of the batch', async () => {
    const seenOne = seen.record('w_one');
    const { userState } = await tracked(
      new Map([
        ['feed.cycle', '{"id":3,"seed":9}'],
        ['feed.seen.w_one', '3'],
        ['game.bestRight.guess-word', '8'],
      ]),
    );

    await userState.write(
      new Map([
        ...cycle.change({ id: 1, seed: 7 }),
        ...seenOne.change(1),
        ...gameBest.record('guess-word').change(5),
        ...theme.change('dark'),
      ]),
    );

    expect(await userState.read(cycle)).toEqual({ id: 3, seed: 9 });
    expect(await userState.read(seenOne)).toBe(3);
    expect(await userState.read(gameBest.record('guess-word'))).toBe(8);
    expect(await userState.read(theme)).toBe('dark');
    expect([...(await userState.pendingChanges()).keys()]).toEqual([theme.key]);
  });

  it('writes a `highest` record as high or higher, and deletes one', async () => {
    const seenOne = seen.record('w_one');
    const { userState } = await tracked(
      new Map([
        ['feed.cycle', '{"id":3,"seed":9}'],
        ['feed.seen.w_one', '3'],
      ]),
    );

    await userState.write(
      new Map([...cycle.change({ id: 3, seed: 2 }), ...seenOne.change(undefined)]),
    );
    expect(await userState.read(cycle)).toEqual({ id: 3, seed: 2 });
    expect(await userState.read(seenOne)).toBeUndefined();

    await userState.write(cycle.change({ id: 4, seed: 5 }));
    expect(await userState.read(cycle)).toEqual({ id: 4, seed: 5 });
  });

  it('reads and lists as the user state does', async () => {
    const { userState } = await tracked(new Map([['favorites.w_1', '"2026-10-17T08:00:00.000Z"']]));

    expect(await userState.list(favorites)).toEqual(new Map([['w_1', '2026-10-17T08:00:00.000Z']]));
    expect(await userState.read(theme)).toBeUndefined();
  });
});

// Spec #378, "The Sync module (Core)": the tracked user state opens first, so every module writes through it.
describe('the settings and the composition over the tracked user state', () => {
  it('leave a pending change for each synced record they write, and none for a `device-only` one', async () => {
    const { userState, time } = await tracked();
    const settings = createSettings({
      userState,
      defaults: {
        theme: 'system',
        textSize: 'system',
        vibration: true,
        narratorVoice: 'anna',
      },
    });
    const app = await openComposition({
      content: createMemoryContentPort({ words: [word('w_one'), word('w_two')], corrections: [] }),
      edition: testEdition({
        isFeatureEnabled: () => false,
        userSettingDefaults: { mix: { kinds: { correction: false } } },
      }),
      userState,
      clock: time.clock,
      random: { next: () => 0.25 },
    });

    await settings.update({ theme: 'dark', vibration: false });
    await app.favorites.add('w_two');
    await app.hide({ kind: 'entry', entryId: 'w_one' });

    const pending = await userState.pendingChanges();
    expect(pending.get('settings.theme')?.value).toBe('"dark"');
    expect(pending.has('favorites.w_two')).toBe(true);
    expect(pending.has('hidden.w_one')).toBe(true);
    // Opening the composition made today an Active Day.
    expect(pending.has('activeDays.2026-10-18')).toBe(true);
    expect(pending.has('settings.vibration')).toBe(false);
    expect(pending.has('feed.wordOfTheDay')).toBe(false);
  });
});

describe('deleting the sent pending changes', () => {
  it('deletes each pending change sent', async () => {
    const { userState } = await tracked();
    await userState.write(new Map([...theme.change('dark'), ...fontSize.change('L')]));

    await userState.deleteSent(await userState.pendingChanges());

    expect(await userState.pendingChanges()).toEqual(new Map());
  });

  it('keeps a newer change of a key written after the one sent', async () => {
    const { userState, time } = await tracked();
    await userState.write(new Map([...theme.change('dark'), ...fontSize.change('L')]));
    const sent = await userState.pendingChanges();
    time.advance(1_000);
    await userState.write(theme.change('light'));

    await userState.deleteSent(sent);

    expect(await userState.pendingChanges()).toEqual(
      new Map([
        ['settings.theme', { changedAt: new Date('2026-10-18T09:00:01.000Z'), value: '"light"' }],
      ]),
    );
  });

  it('keeps a newer change written in the same instant as the one sent', async () => {
    const { userState } = await tracked();
    await userState.write(theme.change('dark'));
    const sent = await userState.pendingChanges();
    await userState.write(theme.change('light'));

    await userState.deleteSent(sent);

    expect((await userState.pendingChanges()).get('settings.theme')?.value).toBe('"light"');
  });

  it('keeps a newer change written while the deletion runs', async () => {
    const { userState, time } = await tracked();
    await userState.write(theme.change('dark'));
    const sent = await userState.pendingChanges();
    time.advance(1_000);

    await Promise.all([userState.deleteSent(sent), userState.write(theme.change('light'))]);

    expect((await userState.pendingChanges()).get('settings.theme')?.value).toBe('"light"');
  });

  it('keeps the latest change time sent as one the Account holds, even when nothing sent is still pending', async () => {
    const { userState, writes } = await tracked();

    await userState.deleteSent(
      new Map([
        ['settings.theme', { changedAt: new Date('2026-10-18T08:00:00.000Z'), value: '"dark"' }],
        ['settings.textSize', { changedAt: new Date('2026-10-18T08:30:00.000Z'), value: '"L"' }],
      ]),
    );

    expect(writes).toEqual([
      new Map([['sync.accountChangedAt', String(new Date('2026-10-18T08:30:00.000Z').getTime())]]),
    ]);
  });

  it('writes nothing when nothing was sent', async () => {
    const { userState, writes } = await tracked();

    await userState.deleteSent(new Map());

    expect(writes).toEqual([]);
  });
});

// ADR 0215: a change is later than every change time the Account is known to hold.
describe('the change time of a write after one the Account holds', () => {
  it('is 1 ms after the Account’s when the clock is not past it', async () => {
    const { userState } = await tracked();
    await userState.write(
      syncAccountChangedAt.change(new Date('2026-10-18T09:05:00.000Z').getTime()),
    );

    await userState.write(theme.change('dark'));

    expect((await userState.pendingChanges()).get('settings.theme')?.changedAt).toEqual(
      new Date('2026-10-18T09:05:00.001Z'),
    );
  });

  it('is the clock’s when the clock is past it', async () => {
    const { userState } = await tracked();
    await userState.write(
      syncAccountChangedAt.change(new Date('2026-10-18T08:05:00.000Z').getTime()),
    );

    await userState.write(theme.change('dark'));

    expect((await userState.pendingChanges()).get('settings.theme')?.changedAt).toEqual(
      new Date('2026-10-18T09:00:00.000Z'),
    );
  });

  it('counts the Account’s change time a merge writes with its tracked changes', async () => {
    const { userState } = await tracked();

    await userState.merge(() =>
      Promise.resolve({
        untracked: syncAccountChangedAt.change(new Date('2026-10-18T09:05:00.000Z').getTime()),
        tracked: theme.change('dark'),
      }),
    );

    expect((await userState.pendingChanges()).get('settings.theme')?.changedAt).toEqual(
      new Date('2026-10-18T09:05:00.001Z'),
    );
  });
});

describe('merging what Sync makes', () => {
  it('writes the untracked changes as they are and the tracked ones with their pending changes, in one batch', async () => {
    const { userState, writes } = await tracked();

    await userState.merge(() =>
      Promise.resolve({
        untracked: new Map([...theme.change('dark'), ...syncCursor.change(7)]),
        tracked: gameBest.record('guess-word').change(9),
      }),
    );

    expect(writes).toEqual([
      new Map([
        ['settings.theme', '"dark"'],
        ['sync.cursor', '7'],
        ['game.bestRight.guess-word', '9'],
        [
          'sync.pending.game.bestRight.guess-word',
          '{"changedAt":"2026-10-18T09:00:00.000Z","value":"9"}',
        ],
      ]),
    ]);
  });

  it('lets a tracked change win over an untracked one of the same key', async () => {
    const { userState } = await tracked();

    await userState.merge(() =>
      Promise.resolve({
        untracked: new Map([['sync.pending.settings.theme', undefined], ...theme.change('dark')]),
        tracked: theme.change(undefined),
      }),
    );

    expect(await userState.read(theme)).toBeUndefined();
    expect(await userState.pendingChanges()).toEqual(
      new Map([
        ['settings.theme', { changedAt: new Date('2026-10-18T09:00:00.000Z'), value: undefined }],
      ]),
    );
  });

  it('runs in turn with the writes, so none lands between what it reads and what it writes', async () => {
    const { userState } = await tracked();
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });

    const merging = userState.merge(async () => {
      await held;
      return { untracked: theme.change('dark'), tracked: new Map() };
    });
    const writing = userState.write(theme.change('light'));
    release();
    await Promise.all([merging, writing]);

    expect(await userState.read(theme)).toBe('light');
  });

  it('writes nothing when there is nothing to write', async () => {
    const { userState, writes } = await tracked();

    await userState.merge(() => Promise.resolve({ untracked: new Map(), tracked: new Map() }));

    expect(writes).toEqual([]);
  });
});
