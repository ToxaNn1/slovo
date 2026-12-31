import { describe, expect, it } from 'vitest';

import { createSettings, openComposition, type Backend } from '../index';
import { type UserStateChanges } from '../ports';
import { createFakeBackend, createMemoryContentPort } from '../testing';
import { signInByCode } from '../fakes/fake-backend';
import { createSyncExchange } from './exchange';
import { fakeClock, randomOf, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import { trackChanges } from '../user-state/tracked-user-state';
import { userStateRecords } from '../user-state-schema';

const {
  activeDays,
  collectionEntries,
  collections,
  cycle,
  favorites,
  gameBest,
  history,
  seen,
  wordOfTheDayArchive,
} = userStateRecords;
const guessWordBest = gameBest.record('guess-word');

const content = createMemoryContentPort({
  words: [word('w_one'), word('w_two'), word('w_three'), word('w_sea', { categoryId: 'sea' })],
  corrections: [],
});

const edition = testEdition({
  isFeatureEnabled: (feature) => feature === 'knowledge' || feature === 'rarityCeiling',
  userSettingDefaults: { mix: { categoryIds: ['test', 'sea'], kinds: { correction: false } } },
});

/** One Account on a fake backend, and the devices signed into it, on one clock. */
function account(start = '2026-10-18T09:00:00.000Z') {
  const time = fakeClock(start);
  const server = createFakeBackend({ clock: time.clock });

  /**
   * A device over its own user state: the records it keeps, as an older app
   * may have left them, the Sync API it reaches the fake backend through, and
   * how far its clock is behind the Account's.
   */
  async function device(
    records = new Map<string, string>(),
    backend: Pick<Backend, 'sync'> = server.backend,
    { behind = 0 }: { behind?: number } = {},
  ) {
    const clock = {
      now: () => new Date(time.clock.now().getTime() - behind),
      timeZone: () => time.clock.timeZone(),
    };
    const userState = trackChanges({
      userState: await openUserState({ port: createMemoryUserStatePort(records) }),
      clock,
    });
    const sync = createSyncExchange({ userState, backend, editionId: 'uk' });
    const { token, email } = await signInByCode(server);
    return {
      records,
      userState,
      sync: () => sync.sync(token, email),
      forgetRefused: () => {
        sync.forgetRefused();
      },
      /** Opens the composition as a launch does, over the user state as it stands. */
      open: () =>
        openComposition({ content, edition, userState, clock: time.clock, random: randomOf(0.25) }),
      settings: createSettings({
        userState,
        defaults: {
          theme: 'system',
          textSize: 'system',
          vibration: true,
          narratorVoice: 'anna',
        },
      }),
      write: (changes: UserStateChanges) => userState.write(changes),
    };
  }

  /** Pushes the changes as another device of the Account would, with the clock's time. */
  async function pushFromElsewhere(...changes: { key: string; value: unknown }[]) {
    const { token } = await signInByCode(server);
    await server.backend.sync.push(
      {
        editionId: 'uk',
        changes: changes.map(({ key, value }) => ({
          key,
          value: value as never,
          changedAt: time.clock.now().getTime(),
        })),
      },
      { context: { token } },
    );
  }

  return { time, server, device, pushFromElsewhere };
}

const HOUR = 60 * 60_000;

// Spec #378, "Applying a pull" and "Pushing": two Cores over one Account.
describe('two devices of one Account', () => {
  it('see a Favorite, a Collection, a Hidden Entry, a Mix change and the Theme made on either', async () => {
    const { device } = account();
    const phone = await device();
    const tablet = await device();
    const app = await phone.open();
    await app.favorites.add('w_one');
    const created = await app.collections.create('Море', 'w_two');
    await app.hide({ kind: 'entry', entryId: 'w_three' });
    await app.mix.takeOut('sea');
    await phone.settings.update({ theme: 'dark' });

    expect(await phone.sync()).toEqual({ ok: true, changed: false });
    expect(await tablet.sync()).toEqual({ ok: true, changed: true });

    const other = await tablet.open();
    expect(other.favorites.has('w_one')).toBe(true);
    expect(other.collections.list.map(({ name }) => name)).toEqual(['Море']);
    if (!created.ok) throw new Error('The Collection was refused');
    expect(other.collections.has(created.collection.id, 'w_two')).toBe(true);
    expect(other.hiddenEntries.has('w_three')).toBe(true);
    expect(other.mix.state.categoryIds).toEqual(['test']);
    expect((await tablet.settings.read()).theme).toBe('dark');
    expect(await tablet.userState.pendingChanges()).toEqual(new Map());
  });

  it('keep a deletion deleted', async () => {
    const { device, server, time } = account();
    const phone = await device();
    const tablet = await device();
    await (await phone.open()).favorites.add('w_one');
    await phone.sync();
    await tablet.sync();
    time.advance(HOUR);

    await (await tablet.open()).favorites.remove('w_one');
    await tablet.sync();
    await phone.sync();
    await phone.sync();

    expect((await phone.open()).favorites.has('w_one')).toBe(false);
    expect(server.sync.recordsOf('anna@mail.com').get('favorites.w_one')?.value).toBeNull();
  });

  it('let an older offline change lose to a newer one', async () => {
    const { device, server, time } = account();
    const phone = await device();
    const tablet = await device();
    await phone.settings.update({ theme: 'dark' });
    time.advance(HOUR);
    await tablet.settings.update({ theme: 'light' });
    await tablet.sync();
    time.advance(HOUR);

    const before = server.calls.length;
    await phone.sync();
    // The lost change has nothing left to send.
    expect(server.calls.slice(before)).toEqual(['sync.pull']);
    await tablet.sync();

    expect((await phone.settings.read()).theme).toBe('light');
    expect((await tablet.settings.read()).theme).toBe('light');
    expect(server.sync.recordsOf('anna@mail.com').get('settings.theme')?.value).toBe('light');
  });

  it('let the Account’s change win over one made at the same time', async () => {
    const { device } = account();
    const phone = await device();
    const tablet = await device();
    await phone.settings.update({ theme: 'dark' });
    await tablet.settings.update({ theme: 'light' });
    await tablet.sync();

    await phone.sync();

    expect((await phone.settings.read()).theme).toBe('light');
  });

  it('let the newer choice to hide the Streak win, on either device', async () => {
    const { device, server, time } = account();
    const phone = await device();
    const tablet = await device();
    await phone.settings.update({ noCounters: true });
    time.advance(HOUR);
    await tablet.settings.update({ noCounters: false });
    await tablet.sync();
    time.advance(HOUR);

    await phone.sync();
    await tablet.sync();

    expect((await phone.settings.read()).noCounters).toBe(false);
    expect((await tablet.settings.read()).noCounters).toBe(false);
    expect(server.sync.recordsOf('anna@mail.com').get('settings.hideStreak')?.value).toBe(false);
  });

  it('let the newer Rarity Range win, on either device', async () => {
    const { device, server, time } = account();
    const phone = await device();
    const tablet = await device();
    await (await phone.open()).rarityRange.set({ from: 1, to: 4 });
    time.advance(HOUR);
    await (await tablet.open()).rarityRange.set({ from: 1, to: 2 });
    await tablet.sync();
    time.advance(HOUR);

    await phone.sync();
    await tablet.sync();

    expect((await phone.open()).rarityRange.state).toEqual({ from: 1, to: 2 });
    expect((await tablet.open()).rarityRange.state).toEqual({ from: 1, to: 2 });
    expect(server.sync.recordsOf('anna@mail.com').get('settings.rarityRange')?.value).toEqual({
      from: 1,
      to: 2,
    });
  });

  it('let the newer choice of Idioms in the Mix win, on either device', async () => {
    const { device, server, time } = account();
    const phone = await device();
    const tablet = await device();
    await (await phone.open()).mix.setKind('idiom', false);
    time.advance(HOUR);
    const tabletMix = (await tablet.open()).mix;
    await tabletMix.setKind('idiom', false);
    await tabletMix.setKind('idiom', true);
    await tablet.sync();
    time.advance(HOUR);

    await phone.sync();
    await tablet.sync();

    expect((await phone.open()).mix.state.kinds.idiom).toBe(true);
    expect((await tablet.open()).mix.state.kinds.idiom).toBe(true);
    expect(server.sync.recordsOf('anna@mail.com').get('mix.idioms')?.value).toBe(true);
  });

  it.each([
    ['synonymRow', 'mix.synonymRows'],
    ['tip', 'mix.tips'],
  ] as const)(
    'let the newer choice of the kind %s in the Mix win, on either device, by its `%s` record',
    async (kind, record) => {
      const { device, server, time } = account();
      const phone = await device();
      const tablet = await device();
      await (await phone.open()).mix.setKind(kind, false);
      time.advance(HOUR);
      const tabletMix = (await tablet.open()).mix;
      await tabletMix.setKind(kind, false);
      await tabletMix.setKind(kind, true);
      await tablet.sync();
      time.advance(HOUR);

      await phone.sync();
      await tablet.sync();

      expect((await phone.open()).mix.state.kinds[kind]).toBe(true);
      expect((await tablet.open()).mix.state.kinds[kind]).toBe(true);
      expect(server.sync.recordsOf('anna@mail.com').get(record)?.value).toBe(true);
    },
  );

  it('carry a choice to hide the Streak to the other device', async () => {
    const { device } = account();
    const phone = await device();
    const tablet = await device();
    await phone.settings.update({ noCounters: true });
    await phone.sync();

    await tablet.sync();

    expect((await tablet.settings.read()).noCounters).toBe(true);
  });

  it('let the newer choice of Self-check win, on either device', async () => {
    const { device, server, time } = account();
    const phone = await device();
    const tablet = await device();
    await phone.settings.update({ selfCheck: false });
    time.advance(HOUR);
    await tablet.settings.update({ selfCheck: true });
    await tablet.sync();
    time.advance(HOUR);

    await phone.sync();
    await tablet.sync();

    expect((await phone.settings.read()).selfCheck).toBe(true);
    expect((await tablet.settings.read()).selfCheck).toBe(true);
    expect(server.sync.recordsOf('anna@mail.com').get('settings.selfCheck')?.value).toBe(true);
  });

  it('let the newer reader name win, on either device, and carry a forgotten one', async () => {
    const { device, server, time } = account();
    const phone = await device();
    const tablet = await device();
    await (await phone.open()).readerName.change('Олена');
    time.advance(HOUR);
    await (await tablet.open()).readerName.change(' Оля ');
    await tablet.sync();
    time.advance(HOUR);

    await phone.sync();
    await tablet.sync();

    expect((await phone.open()).readerName.state).toBe('Оля');
    expect((await tablet.open()).readerName.state).toBe('Оля');
    expect(server.sync.recordsOf('anna@mail.com').get('settings.readerName')?.value).toBe('Оля');

    time.advance(HOUR);
    await (await phone.open()).readerName.change('');
    await phone.sync();
    await tablet.sync();
    expect((await tablet.open()).readerName.state).toBeUndefined();
  });

  it('carry a choice of Self-check to the other device', async () => {
    const { device } = account();
    const phone = await device();
    const tablet = await device();
    await phone.settings.update({ selfCheck: true });
    await phone.sync();

    await tablet.sync();

    expect((await tablet.settings.read()).selfCheck).toBe(true);
  });

  it('let the newer choice of Seasonal Decor win, on either device', async () => {
    const { device, server, time } = account();
    const phone = await device();
    const tablet = await device();
    await phone.settings.update({ seasonalDecor: true });
    time.advance(HOUR);
    await tablet.settings.update({ seasonalDecor: false });
    await tablet.sync();
    time.advance(HOUR);

    await phone.sync();
    await tablet.sync();

    expect((await phone.settings.read()).seasonalDecor).toBe(false);
    expect((await tablet.settings.read()).seasonalDecor).toBe(false);
    expect(server.sync.recordsOf('anna@mail.com').get('settings.seasonalDecor')?.value).toBe(false);
  });

  it('let the newer choice of Narrator Voice win, on either device', async () => {
    const { device, server, time } = account();
    const phone = await device();
    const tablet = await device();
    await phone.settings.update({ narratorVoice: 'boris' });
    time.advance(HOUR);
    await tablet.settings.update({ narratorVoice: 'olga' });
    await tablet.sync();
    time.advance(HOUR);

    await phone.sync();
    await tablet.sync();

    expect((await phone.settings.read()).narratorVoice).toBe('olga');
    expect((await tablet.settings.read()).narratorVoice).toBe('olga');
    expect(server.sync.recordsOf('anna@mail.com').get('settings.narratorVoice')?.value).toBe(
      'olga',
    );
  });

  it('let the newer choice of Feed Background win, on either device', async () => {
    const { device, server, time } = account();
    const phone = await device();
    const tablet = await device();
    await phone.settings.update({ feedBackground: 'osin' });
    time.advance(HOUR);
    await tablet.settings.update({ feedBackground: 'zyma' });
    await tablet.sync();
    time.advance(HOUR);

    await phone.sync();
    await tablet.sync();

    expect((await phone.settings.read()).feedBackground).toBe('zyma');
    expect((await tablet.settings.read()).feedBackground).toBe('zyma');
    expect(server.sync.recordsOf('anna@mail.com').get('settings.feedBackground')?.value).toBe(
      'zyma',
    );
  });

  it('let the newer Word of the Day of a date win in the archive, on either device', async () => {
    const { device, server, time } = account();
    const phone = await device();
    const tablet = await device();
    const day = wordOfTheDayArchive.record('2026-10-18');
    await phone.write(day.change('w_one'));
    time.advance(HOUR);
    await tablet.write(day.change('w_two'));
    await tablet.sync();
    time.advance(HOUR);

    await phone.sync();
    await tablet.sync();

    expect(await phone.userState.read(day)).toBe('w_two');
    expect(await tablet.userState.read(day)).toBe('w_two');
    expect(
      server.sync.recordsOf('anna@mail.com').get('wordOfTheDayArchive.2026-10-18')?.value,
    ).toBe('w_two');
  });

  it('carry a day of the Word of the Day archive to the other device', async () => {
    const { device, time } = account();
    const phone = await device();
    const tablet = await device();
    const day = wordOfTheDayArchive.record('2026-10-18');
    await phone.write(day.change('w_one'));
    await phone.sync();
    time.advance(HOUR);

    await tablet.sync();

    expect(await tablet.userState.read(day)).toBe('w_one');
  });

  it('let the newer Knowledge Mark of an Entry win, on either device', async () => {
    const { device, server, time } = account();
    const phone = await device();
    const tablet = await device();
    await (await phone.open()).knowledge.tap('w_one', 'unknown');
    time.advance(HOUR);
    await (await tablet.open()).knowledge.tap('w_one', 'known');
    await tablet.sync();
    time.advance(HOUR);

    await phone.sync();
    await tablet.sync();

    for (const open of [await phone.open(), await tablet.open()]) {
      expect(open.knowledge.state.shown.get('w_one')).toBe('known');
      expect(open.knowledge.state).toMatchObject({ learning: [], known: { word: 1 } });
    }
    expect(server.sync.recordsOf('anna@mail.com').get('knowledge.w_one')?.value).toEqual({
      mark: 'known',
      step: null,
      reviewDay: null,
      learned: true,
      markedAt: '2026-10-18T10:00:00.000Z',
    });
  });

  it('carry a removed Knowledge Mark to the other device as a tombstone', async () => {
    const { device, server, time } = account();
    const phone = await device();
    const tablet = await device();
    await (await phone.open()).knowledge.tap('w_one', 'unknown');
    await phone.sync();
    await tablet.sync();
    expect((await tablet.open()).knowledge.state.shown.get('w_one')).toBe('unknown');
    time.advance(HOUR);

    await (await tablet.open()).knowledge.tap('w_one', 'unknown');
    await tablet.sync();
    await phone.sync();

    const opened = await phone.open();
    expect(opened.knowledge.state.shown.get('w_one')).toBeUndefined();
    expect(opened.knowledge.state.learning).toEqual([]);
    expect(server.sync.recordsOf('anna@mail.com').get('knowledge.w_one')?.value).toBeNull();
  });

  it('keep a pending change newer than the Account’s through a pull, and it wins after the push', async () => {
    const { device, server, time } = account();
    const phone = await device();
    const tablet = await device();
    await tablet.settings.update({ theme: 'light' });
    await tablet.sync();
    time.advance(HOUR);
    await phone.settings.update({ theme: 'dark' });

    await phone.sync();
    await tablet.sync();

    expect((await phone.settings.read()).theme).toBe('dark');
    expect((await tablet.settings.read()).theme).toBe('dark');
    expect(server.sync.recordsOf('anna@mail.com').get('settings.theme')).toMatchObject({
      value: 'dark',
      changedAt: new Date('2026-10-18T10:00:00.000Z').getTime(),
    });
  });

  it('keep the Active Days of both, even one deleted elsewhere, so the Streak is the same', async () => {
    const { device, time, pushFromElsewhere } = account('2026-10-16T09:00:00.000Z');
    const phone = await device();
    const tablet = await device();
    await phone.open();
    time.advance(24 * HOUR);
    await tablet.open();
    time.advance(24 * HOUR);
    await phone.sync();
    await tablet.sync();
    await pushFromElsewhere({ key: 'activeDays.2026-10-16', value: null });

    await phone.sync();
    await tablet.sync();

    expect((await phone.open()).progress.state.streak).toBe(3);
    expect((await tablet.open()).progress.state.streak).toBe(3);
    expect([...(await tablet.userState.list(activeDays)).keys()].sort()).toEqual([
      '2026-10-16',
      '2026-10-17',
      '2026-10-18',
    ]);
  });

  it('keep the higher Best result of a Game Mode on both, even when the higher one is older', async () => {
    const { device, server, time } = account();
    const phone = await device();
    const tablet = await device();
    await phone.write(guessWordBest.change(9));
    time.advance(HOUR);
    await tablet.write(guessWordBest.change(5));
    await tablet.sync();
    time.advance(HOUR);

    expect(await phone.sync()).toEqual({ ok: true, changed: false });
    await tablet.sync();

    expect(await phone.userState.read(guessWordBest)).toBe(9);
    expect(await tablet.userState.read(guessWordBest)).toBe(9);
    // The phone wrote its result again, so it won on the server with a new change time.
    expect(server.sync.recordsOf('anna@mail.com').get('game.bestRight.guess-word')).toMatchObject({
      value: 9,
      changedAt: new Date('2026-10-18T11:00:00.000Z').getTime(),
    });
  });

  it('keep the higher Best result of a Game Mode when the Account’s is higher', async () => {
    const { device, time } = account();
    const phone = await device();
    const tablet = await device();
    await phone.write(guessWordBest.change(12));
    await phone.sync();
    time.advance(HOUR);
    await tablet.write(guessWordBest.change(4));

    await tablet.sync();
    await phone.sync();

    expect(await tablet.userState.read(guessWordBest)).toBe(12);
    expect(await phone.userState.read(guessWordBest)).toBe(12);
  });

  it('push no Best result back when the Account keeps the same one', async () => {
    const { device, server } = account();
    const phone = await device();
    await phone.write(guessWordBest.change(7));
    await phone.sync();
    const before = server.calls.length;

    // The pull brings back the phone's own Best result, the same as it keeps.
    expect(await phone.sync()).toEqual({ ok: true, changed: false });

    expect(server.calls.slice(before)).toEqual(['sync.pull']);
    expect(await phone.userState.pendingChanges()).toEqual(new Map());
  });

  it('keep the higher Best result of each Game Mode on its own', async () => {
    const { device, time } = account();
    const phone = await device();
    const tablet = await device();
    const survivalBest = gameBest.record('survival');
    await phone.write(new Map([...guessWordBest.change(9), ...survivalBest.change(3)]));
    await tablet.write(new Map([...guessWordBest.change(5), ...survivalBest.change(40)]));

    await phone.sync();
    time.advance(HOUR);
    await tablet.sync();
    time.advance(HOUR);
    await phone.sync();

    for (const { userState } of [phone, tablet]) {
      expect(await userState.read(guessWordBest)).toBe(9);
      expect(await userState.read(survivalBest)).toBe(40);
    }
  });

  it('bring no Best result from the best result a signed-in 0.8.11 app kept, which counted Rounds passed', async () => {
    const { device } = account();
    const phone = await device(
      new Map([
        ['schema.version', '5'],
        ['app.installed', 'true'],
        ['sync.cursor', '0'],
        ['game.best', '11'],
      ]),
    );
    const tablet = await device();

    await phone.sync();
    await tablet.sync();

    expect(await tablet.userState.read(guessWordBest)).toBeUndefined();
  });

  // Review 10.12: a fresh install opens Cycle 1 before it signs in, later than the Account's last change.
  it('keep the further Cycle of the Account when a new device opened its first one later', async () => {
    const { device, server, time } = account();
    const phone = await device();
    const tablet = await device();
    await phone.write(cycle.change({ id: 3, seed: 9 }));
    await phone.sync();
    time.advance(HOUR);
    await tablet.write(cycle.change({ id: 1, seed: 7 }));

    await tablet.sync();
    await phone.sync();

    expect(await tablet.userState.read(cycle)).toEqual({ id: 3, seed: 9 });
    expect(await phone.userState.read(cycle)).toEqual({ id: 3, seed: 9 });
    expect(server.sync.recordsOf('anna@mail.com').get('feed.cycle')).toMatchObject({
      value: { id: 3, seed: 9 },
    });
    expect((await tablet.userState.pendingChanges()).has('feed.cycle')).toBe(false);
  });

  it('keep the further Cycle of a device on both, even when the Account’s earlier one changed later', async () => {
    const { device, time } = account();
    const phone = await device();
    const tablet = await device();
    await phone.write(cycle.change({ id: 4, seed: 9 }));
    time.advance(HOUR);
    await tablet.write(cycle.change({ id: 2, seed: 7 }));
    await tablet.sync();
    time.advance(HOUR);

    await phone.sync();
    await tablet.sync();

    expect(await phone.userState.read(cycle)).toEqual({ id: 4, seed: 9 });
    expect(await tablet.userState.read(cycle)).toEqual({ id: 4, seed: 9 });
  });

  it('take the Account’s seed of the same Cycle, so both devices shuffle it alike', async () => {
    const { device, time } = account();
    const phone = await device();
    const tablet = await device();
    await phone.write(cycle.change({ id: 1, seed: 9 }));
    await phone.sync();
    time.advance(HOUR);
    await tablet.write(cycle.change({ id: 1, seed: 7 }));

    await tablet.sync();

    expect(await tablet.userState.read(cycle)).toEqual({ id: 1, seed: 9 });
  });

  // Review 1.0: a fresh install opens its first Cycle at launch, before the reader signs in.
  it('keep every Entry Seen in the Account’s Cycle on a new install that opened its first Cycle before the sign-in', async () => {
    const { device, server, time } = account();
    const phone = await device();
    const marks = ['w_one', 'w_two', 'w_three', 'w_sea'].map((id) => seen.record(id));
    await phone.write(
      new Map([
        ...cycle.change({ id: 1, seed: 9 }),
        ...marks.flatMap((mark) => [...mark.change(1)]),
      ]),
    );
    await phone.sync();
    time.advance(HOUR);
    const tablet = await device();
    await tablet.open();

    await tablet.sync();
    await phone.sync();

    for (const { userState } of [tablet, phone]) {
      expect(await userState.read(cycle)).toEqual({ id: 1, seed: 9 });
      for (const mark of marks) expect(await userState.read(mark)).toBe(1);
    }
    expect(server.sync.recordsOf('anna@mail.com').get('feed.cycle')).toMatchObject({
      value: { id: 1, seed: 9 },
    });
  });

  // Review 1.0: the Feed a launch opened keeps its first Cycle in memory until the composition reopens over the pull.
  it('keep the Account’s further Cycle and its Seen marks when the Cycle a new install opened writes after the pull', async () => {
    const { device, server, time } = account();
    const phone = await device();
    const seenOne = seen.record('w_one');
    const seenTwo = seen.record('w_two');
    await phone.write(
      new Map([...cycle.change({ id: 3, seed: 9 }), ...seenOne.change(3), ...seenTwo.change(3)]),
    );
    await phone.sync();
    time.advance(HOUR);
    const tablet = await device();
    await tablet.open();
    await tablet.sync();
    time.advance(HOUR);

    // What the Cycle the launch opened writes before the reopen: a new Cycle 1 and a card Seen in it.
    await tablet.write(new Map([...cycle.change({ id: 1, seed: 7 }), ...seenOne.change(1)]));
    await tablet.sync();
    await phone.sync();

    for (const { userState } of [tablet, phone]) {
      expect(await userState.read(cycle)).toEqual({ id: 3, seed: 9 });
      expect(await userState.read(seenOne)).toBe(3);
      expect(await userState.read(seenTwo)).toBe(3);
    }
    const kept = server.sync.recordsOf('anna@mail.com');
    expect(kept.get('feed.cycle')).toMatchObject({ value: { id: 3, seed: 9 } });
    expect(kept.get('feed.seen.w_one')).toMatchObject({ value: 3 });
    expect(await tablet.userState.pendingChanges()).toEqual(new Map());
  });

  // Review 10.12: a card Seen before the first Sync of a new install is a later write of an earlier Cycle.
  it('keep the Seen mark of the further Cycle when a new device marked the Entry in its first one later', async () => {
    const { device, server, time } = account();
    const phone = await device();
    const tablet = await device();
    const seenOne = seen.record('w_one');
    await phone.write(new Map([...cycle.change({ id: 3, seed: 9 }), ...seenOne.change(3)]));
    await phone.sync();
    time.advance(HOUR);
    await tablet.write(new Map([...cycle.change({ id: 1, seed: 7 }), ...seenOne.change(1)]));

    await tablet.sync();
    await phone.sync();

    expect(await tablet.userState.read(seenOne)).toBe(3);
    expect(await phone.userState.read(seenOne)).toBe(3);
    expect(server.sync.recordsOf('anna@mail.com').get('feed.seen.w_one')).toMatchObject({
      value: 3,
    });
    expect((await tablet.userState.pendingChanges()).has('feed.seen.w_one')).toBe(false);
  });

  it('keep a device’s Seen mark of the further Cycle over the Account’s later one of an earlier Cycle', async () => {
    const { device, time } = account();
    const phone = await device();
    const tablet = await device();
    const seenOne = seen.record('w_one');
    await phone.write(seenOne.change(4));
    await phone.sync();
    time.advance(HOUR);
    await tablet.write(seenOne.change(3));
    await tablet.sync();

    expect(await tablet.userState.read(seenOne)).toBe(4);
    time.advance(HOUR);
    await phone.sync();
    expect(await phone.userState.read(seenOne)).toBe(4);
  });

  it('delete the Seen marks a new Cycle deleted elsewhere, and never push them back', async () => {
    const { device, server, time } = account();
    const phone = await device();
    const tablet = await device();
    const seenOne = seen.record('w_one');
    await phone.write(new Map([...cycle.change({ id: 3, seed: 9 }), ...seenOne.change(3)]));
    await phone.sync();
    await tablet.sync();
    time.advance(HOUR);
    await phone.write(new Map([...cycle.change({ id: 4, seed: 2 }), ...seenOne.change(undefined)]));
    await phone.sync();

    await tablet.sync();

    expect(await tablet.userState.read(cycle)).toEqual({ id: 4, seed: 2 });
    expect(await tablet.userState.read(seenOne)).toBeUndefined();
    expect(await tablet.userState.pendingChanges()).toEqual(new Map());
    expect(server.sync.recordsOf('anna@mail.com').get('feed.seen.w_one')).toMatchObject({
      value: null,
    });
  });

  it('keep an Entry Seen after its mark was deleted elsewhere, as the later write', async () => {
    const { device, time } = account();
    const phone = await device();
    const tablet = await device();
    const seenOne = seen.record('w_one');
    await phone.write(seenOne.change(3));
    await phone.sync();
    await tablet.sync();
    await phone.write(seenOne.change(undefined));
    await phone.sync();
    time.advance(HOUR);
    await tablet.write(seenOne.change(4));

    await tablet.sync();
    await phone.sync();

    expect(await tablet.userState.read(seenOne)).toBe(4);
    expect(await phone.userState.read(seenOne)).toBe(4);
  });

  it('leave `device-only` records on each device, also those the Account holds', async () => {
    const { device, server, pushFromElsewhere } = account();
    const phone = await device();
    const tablet = await device();
    await phone.settings.update({ vibration: false });
    await (await phone.open()).notifications.setSound(false);
    await phone.sync();
    await pushFromElsewhere(
      { key: 'settings.vibration', value: false },
      { key: 'sync.cursor', value: 999 },
      { key: 'sync.pending.favorites.w_one', value: { changedAt: 0, value: null } },
      { key: 'schema.version', value: 99 },
    );

    await tablet.sync();

    expect(server.sync.recordsOf('anna@mail.com').has('notifications.sound')).toBe(false);
    expect((await tablet.settings.read()).vibration).toBe(true);
    expect(tablet.records.get('schema.version')).toBe('10');
    expect(await tablet.userState.pendingChanges()).toEqual(new Map());
    expect(await tablet.userState.cursor()).not.toBe(999);
  });

  // ADR 0243: the schedule of the notifications is a new record, so an app from before it, as 1.0.1, must never see it.
  it('leave the schedule of the notifications on the device, with the times it was made from', async () => {
    const { device, server } = account();
    const phone = await device();
    const app = await phone.open();
    await app.notifications.setCount(3);
    await app.notifications.toggleDay(7);
    await app.notifications.toggleSource('favorite');

    await phone.sync();

    expect(phone.records.has('notifications.schedule')).toBe(true);
    const held = [...server.sync.recordsOf('anna@mail.com').keys()];
    expect(held.filter((key) => key.startsWith('notifications.'))).toEqual([]);
  });

  it('keep a record of a key it doesn’t know as it is, and never push it back', async () => {
    const { device, server, pushFromElsewhere } = account();
    const tablet = await device();
    await pushFromElsewhere({ key: 'badges.firstWeek', value: { level: 2, at: [1, 2] } });

    await tablet.sync();
    await tablet.sync();

    expect(JSON.parse(tablet.records.get('badges.firstWeek') ?? 'null')).toEqual({
      level: 2,
      at: [1, 2],
    });
    expect(await tablet.userState.pendingChanges()).toEqual(new Map());
    expect(server.sync.recordsOf('anna@mail.com').get('badges.firstWeek')?.sequence).toBe(1);
  });

  it('report a change only when a pull wrote something', async () => {
    const { device } = account();
    const phone = await device();
    const tablet = await device();
    await (await phone.open()).favorites.add('w_one');

    expect(await phone.sync()).toEqual({ ok: true, changed: false });
    // The pull brings back what the phone pushed, which changes nothing.
    expect(await phone.sync()).toEqual({ ok: true, changed: false });
    expect(await tablet.sync()).toEqual({ ok: true, changed: true });
    expect(await tablet.sync()).toEqual({ ok: true, changed: false });
  });

  it('read a value whose object keys come back in another order as the same', async () => {
    const { device, time, pushFromElsewhere } = account();
    const phone = await device();
    await phone.write(
      history.record('w_one').change({ seenAt: '2026-10-18T08:00:00.000Z', wordOfTheDay: false }),
    );
    await phone.sync();
    time.advance(HOUR);
    await pushFromElsewhere({
      key: 'history.w_one',
      value: { wordOfTheDay: false, seenAt: '2026-10-18T08:00:00.000Z' },
    });

    expect(await phone.sync()).toEqual({ ok: true, changed: false });
  });

  it('write a value the Account holds with one more key than the device’s', async () => {
    const { device, time, pushFromElsewhere } = account();
    const phone = await device();
    const created = { name: 'Море', createdAt: '2026-10-18T08:00:00.000Z' };
    await phone.write(collections.record('c_sea').change(created));
    await phone.sync();
    time.advance(HOUR);
    await pushFromElsewhere({ key: 'collections.c_sea', value: { ...created, source: 'cc_sea' } });

    expect(await phone.sync()).toEqual({ ok: true, changed: true });
    expect(await phone.userState.read(collections.record('c_sea'))).toEqual({
      ...created,
      source: 'cc_sea',
    });
  });
});

// Spec #378, "The first sign-in rule": a sync without a cursor.
// ADR 0215: a change the reader makes after a pull is later than what the pull brought.
describe('a device whose clock is behind another’s', () => {
  const MINUTE = 60_000;

  it('lets the reader’s later choice win over the one it pulled', async () => {
    const { device, server, time } = account('2026-10-18T12:00:00.000Z');
    const tablet = await device();
    const phone = await device(undefined, undefined, { behind: 2 * MINUTE });
    await tablet.settings.update({ theme: 'dark' });
    await tablet.sync();
    time.advance(30_000);
    await phone.sync();
    expect((await phone.settings.read()).theme).toBe('dark');
    time.advance(30_000);

    await phone.settings.update({ theme: 'light' });
    await phone.sync();
    await tablet.sync();
    await phone.sync();

    expect((await phone.settings.read()).theme).toBe('light');
    expect((await tablet.settings.read()).theme).toBe('light');
    expect(server.sync.recordsOf('anna@mail.com').get('settings.theme')?.value).toBe('light');
    expect(await phone.userState.pendingChanges()).toEqual(new Map());
  });

  it('lets a change made after its own push win, before a pull brings that push back', async () => {
    const { device, time } = account('2026-10-18T12:00:00.000Z');
    const tablet = await device();
    const phone = await device(undefined, undefined, { behind: 2 * MINUTE });
    await tablet.settings.update({ theme: 'dark' });
    await tablet.sync();
    time.advance(30_000);
    await phone.sync();
    await phone.settings.update({ theme: 'light' });
    await phone.sync();
    time.advance(30_000);

    await phone.settings.update({ theme: 'system' });
    await phone.sync();
    await tablet.sync();
    await phone.sync();

    expect((await phone.settings.read()).theme).toBe('system');
    expect((await tablet.settings.read()).theme).toBe('system');
  });

  it('pushes again a higher Best result than the Account’s with a time after the Account’s', async () => {
    const { device, server, time } = account('2026-10-18T12:00:00.000Z');
    const tablet = await device();
    const phone = await device(undefined, undefined, { behind: 2 * MINUTE });
    await phone.write(guessWordBest.change(12));
    time.advance(30_000);
    await tablet.write(guessWordBest.change(7));
    await tablet.sync();
    time.advance(1_000);

    await phone.sync();
    await tablet.sync();

    expect(server.sync.recordsOf('anna@mail.com').get(guessWordBest.key)?.value).toBe(12);
    expect(await tablet.userState.read(guessWordBest)).toBe(12);
  });

  it('keeps the latest time the Account holds when a later pull brings only older changes', async () => {
    const { device, server, time } = account('2026-10-18T12:00:00.000Z');
    const tablet = await device();
    const phone = await device(undefined, undefined, { behind: 2 * MINUTE });
    const old = await device(undefined, undefined, { behind: 5 * MINUTE });
    await old.settings.update({ narratorVoice: 'boris' });
    await tablet.settings.update({ theme: 'dark' });
    await tablet.sync();
    await phone.sync();
    // A change made at 11:55 by its clock reaches the Account after the 12:00 one.
    await old.sync();
    await phone.sync();
    time.advance(30_000);

    await phone.settings.update({ theme: 'light' });
    await phone.sync();
    await tablet.sync();

    expect(server.sync.recordsOf('anna@mail.com').get('settings.theme')?.value).toBe('light');
    expect((await tablet.settings.read()).theme).toBe('light');
  });

  it('keeps the time of its clock when that is later than what the Account holds', async () => {
    const { device, server, time } = account('2026-10-18T12:00:00.000Z');
    const tablet = await device();
    const phone = await device();
    await tablet.settings.update({ theme: 'dark' });
    await tablet.sync();
    await phone.sync();
    time.advance(MINUTE);

    await phone.settings.update({ theme: 'light' });
    await phone.sync();

    expect(server.sync.recordsOf('anna@mail.com').get('settings.theme')?.changedAt).toBe(
      new Date('2026-10-18T12:01:00.000Z').getTime(),
    );
  });
});

describe('the first sign-in', () => {
  /** The user state an 0.7 app left: schema version 3, nothing tracked. */
  const from07 = (records: Record<string, unknown>) =>
    new Map([
      ['schema.version', '3'],
      ...Object.entries(records).map(([key, value]): [string, string] => [
        key,
        JSON.stringify(value),
      ]),
    ]);

  it('lets the Account’s values win over a device’s and adds what the Account lacks', async () => {
    const { device, server } = account();
    const phone = await device();
    await phone.settings.update({ theme: 'dark' });
    await (await phone.open()).favorites.add('w_one');
    await phone.sync();
    const tablet = await device(
      from07({
        'settings.theme': 'light',
        'settings.fontSize': 'L',
        'favorites.w_two': '2026-10-01T08:00:00.000Z',
      }),
    );

    await tablet.sync();
    await phone.sync();

    for (const each of [phone, tablet]) {
      expect(await each.settings.read()).toMatchObject({ theme: 'dark', textSize: 'larger' });
      expect([...(await each.userState.list(favorites)).keys()].sort()).toEqual(['w_one', 'w_two']);
    }
    expect(server.sync.recordsOf('anna@mail.com').get('favorites.w_two')).toMatchObject({
      changedAt: 0,
    });
    expect(server.sync.recordsOf('anna@mail.com').get('settings.theme')?.value).toBe('dark');
  });

  it('keeps the time of the changes made while signed out', async () => {
    const { device, server, time } = account('2026-10-18T08:00:00.000Z');
    const tablet = await device();
    await tablet.settings.update({ textSize: 'largest' });
    time.advance(HOUR);
    const phone = await device();
    await phone.settings.update({ theme: 'dark', textSize: 'larger' });
    await phone.sync();
    time.advance(HOUR);
    await tablet.settings.update({ theme: 'light' });

    await tablet.sync();
    await phone.sync();

    for (const each of [phone, tablet]) {
      expect(await each.settings.read()).toMatchObject({ theme: 'light', textSize: 'larger' });
    }
    expect(server.sync.recordsOf('anna@mail.com').get('settings.theme')?.changedAt).toBe(
      new Date('2026-10-18T10:00:00.000Z').getTime(),
    );
  });

  it('applies the rule at the first sync only: the next with no change pulls and pushes nothing', async () => {
    const { device, server } = account();
    const tablet = await device();
    await tablet.settings.update({ theme: 'dark' });
    await tablet.sync();
    await tablet.sync();
    const before = server.calls.length;

    expect(await tablet.sync()).toEqual({ ok: true, changed: false });
    expect(server.calls.slice(before)).toEqual(['sync.pull']);
  });

  it('starts again with the rule when a device forgets its cursor', async () => {
    const { device, server } = account();
    const records = new Map<string, string>();
    const phone = await device(records);
    await phone.settings.update({ theme: 'dark' });
    await phone.sync();
    // Signed out and in again: the cursor is forgotten, the words kept.
    records.delete('sync.cursor');
    const kept = server.sync.recordsOf('anna@mail.com').get('settings.theme');

    await phone.sync();

    expect(await phone.userState.pendingChanges()).toEqual(new Map());
    expect(server.sync.recordsOf('anna@mail.com').get('settings.theme')).toEqual(kept);
  });
});

/** An Entry id and the Seen time of a History entry, `minute` minutes after 08:00. */
const seenAt = (minute: number) => new Date(Date.UTC(2026, 9, 18, 8, minute)).toISOString();

describe('History and paging', () => {
  it('trims merged History to the newest 500 on both devices', async () => {
    const { device } = account();
    const phone = await device();
    const tablet = await device();
    const ids = (from: number, to: number, prefix: string) =>
      Array.from({ length: to - from }, (_, index) => `${prefix}${String(from + index)}`);
    // The phone's entries at even minutes, the tablet's at odd ones.
    await phone.write(
      new Map(
        ids(0, 300, 'p_').flatMap((id, index) => [
          ...history.record(id).change({ seenAt: seenAt(2 * index), wordOfTheDay: false }),
        ]),
      ),
    );
    await tablet.write(
      new Map(
        ids(0, 300, 't_').flatMap((id, index) => [
          ...history.record(id).change({ seenAt: seenAt(2 * index + 1), wordOfTheDay: false }),
        ]),
      ),
    );

    await tablet.sync();
    await phone.sync();
    await tablet.sync();

    const newest500 = [...ids(50, 300, 'p_'), ...ids(50, 300, 't_')].sort();
    expect([...(await phone.userState.list(history)).keys()].sort()).toEqual(newest500);
    expect([...(await tablet.userState.list(history)).keys()].sort()).toEqual(newest500);
  });

  it('counts no History entry the pull deletes toward the newest 500', async () => {
    const { device, time, pushFromElsewhere } = account();
    const phone = await device();
    const ids = Array.from({ length: 500 }, (_, index) => `h_${String(index)}`);
    await phone.write(
      new Map(
        ids.flatMap((id, index) => [
          ...history.record(id).change({ seenAt: seenAt(index), wordOfTheDay: false }),
        ]),
      ),
    );
    await phone.sync();
    // The next pull brings the phone's own entries back, so the one after holds only what comes next.
    await phone.sync();
    time.advance(HOUR);

    // Elsewhere the newest entry is deleted and a newer one Seen: 500 entries still.
    await pushFromElsewhere(
      { key: 'history.h_499', value: null },
      { key: 'history.h_new', value: { seenAt: seenAt(600), wordOfTheDay: false } },
    );
    await phone.sync();

    const kept = [...(await phone.userState.list(history)).keys()];
    expect(kept).toHaveLength(500);
    expect(kept).toContain('h_0');
    expect(kept).toContain('h_new');
    expect(kept).not.toContain('h_499');
  });

  it('trims once the whole pull is in, so a newer entry on a later page is kept', async () => {
    const { device, server, time, pushFromElsewhere } = account();
    const phone = await device();
    // The phone's 500 entries; `w_0` is the oldest.
    await phone.write(
      new Map(
        Array.from({ length: 500 }, (_, index) => [
          ...history
            .record(`w_${String(index)}`)
            .change({ seenAt: seenAt(index), wordOfTheDay: false }),
        ]).flat(),
      ),
    );
    await phone.sync();
    time.advance(HOUR);
    // The first page brings 100 newer entries; the second, `w_0` Seen again, newest of all.
    await pushFromElsewhere(
      ...Array.from({ length: 100 }, (_, index) => ({
        key: `history.n_${String(index)}`,
        value: { seenAt: seenAt(600 + index), wordOfTheDay: false },
      })),
      ...Array.from({ length: 400 }, (_, index) => ({
        key: `favorites.f_${String(index)}`,
        value: '2026-10-18T08:00:00.000Z',
      })),
    );
    await pushFromElsewhere({
      key: 'history.w_0',
      value: { seenAt: seenAt(900), wordOfTheDay: false },
    });
    time.advance(HOUR);

    await phone.sync();

    const kept = await phone.userState.list(history);
    expect(kept.size).toBe(500);
    expect(kept.get('w_0')?.seenAt).toBe(seenAt(900));
    expect(server.sync.recordsOf('anna@mail.com').get('history.w_0')?.value).not.toBeNull();
    expect(kept.has('w_100')).toBe(false);
    expect(kept.has('w_101')).toBe(true);
  });

  it('pushes more than 500 changes in batches of 500 and pulls them page by page', async () => {
    const { device, server } = account();
    const phone = await device();
    const tablet = await device();
    await phone.write(
      new Map(
        Array.from({ length: 1_200 }, (_, index) => [
          ...favorites.record(`w_${String(index)}`).change('2026-10-18T08:00:00.000Z'),
        ]).flat(),
      ),
    );

    const start = server.calls.length;
    await phone.sync();
    const phoneCalls = server.calls.slice(start);
    await tablet.sync();

    expect(phoneCalls).toEqual(['sync.pull', 'sync.push', 'sync.push', 'sync.push']);
    expect(server.calls.slice(start + phoneCalls.length)).toEqual([
      'sync.pull',
      'sync.pull',
      'sync.pull',
    ]);
    expect((await tablet.userState.list(favorites)).size).toBe(1_200);
    expect(await phone.userState.pendingChanges()).toEqual(new Map());
  });
});

describe('an interrupted sync', () => {
  it('resumes between the pull and the push without loss or duplicates', async () => {
    const { device, server } = account();
    const phone = await device();
    await (await phone.open()).favorites.add('w_one');
    await phone.sync();
    const tablet = await device(
      new Map([
        ['schema.version', '3'],
        ['favorites.w_two', '"2026-10-01T08:00:00.000Z"'],
      ]),
    );
    server.failNext({ procedure: 'sync.push', reason: 'offline' });

    // The pull wrote the phone's Favorite before the push failed.
    expect(await tablet.sync()).toEqual({ ok: false, reason: 'offline', changed: true });
    expect([...(await tablet.userState.list(favorites)).keys()].sort()).toEqual(['w_one', 'w_two']);
    const kept = server.sync.recordsOf('anna@mail.com').size;

    expect(await tablet.sync()).toEqual({ ok: true, changed: false });
    await phone.sync();

    expect([...(await phone.userState.list(favorites)).keys()].sort()).toEqual(['w_one', 'w_two']);
    // Only the tablet's record joined the Account, once.
    expect(server.sync.recordsOf('anna@mail.com').size).toBe(kept + 1);
    expect(await tablet.userState.pendingChanges()).toEqual(new Map());
  });

  it.each([
    ['sync.pull', 'unauthorized'],
    ['sync.pull', 'not-found'],
    ['sync.push', 'unauthorized'],
    ['sync.push', 'not-found'],
    ['sync.push', 'too-many-records'],
  ] as const)('answers a refusal of %s as %s', async (procedure, reason) => {
    const { device, server } = account();
    const tablet = await device();
    await tablet.sync();
    await tablet.settings.update({ theme: 'dark' });
    server.failNext({ procedure, reason });

    expect(await tablet.sync()).toEqual({ ok: false, reason, changed: false });
    expect([...(await tablet.userState.pendingChanges()).keys()]).toEqual(['settings.theme']);
  });

  it.each(['too-many-records', 'not-found', 'unexpected'] as const)(
    'sends a batch refused with `%s` no more until the next launch, and still answers the refusal',
    async (reason) => {
      const { device, server, time } = account();
      const tablet = await device();
      await tablet.sync();
      await tablet.settings.update({ theme: 'dark' });
      server.failNext({ procedure: 'sync.push', reason });
      expect(await tablet.sync()).toEqual({ ok: false, reason, changed: false });
      const pushes = () => server.calls.filter((call) => call === 'sync.push').length;
      const before = pushes();

      // The refused change stays pending and is not sent; the sync still pulls.
      expect(await tablet.sync()).toEqual({ ok: false, reason, changed: false });
      expect(pushes()).toBe(before);
      expect([...(await tablet.userState.pendingChanges()).keys()]).toEqual(['settings.theme']);

      // A later change is sent, and the refusal stands while the refused one waits.
      await tablet.write(favorites.record('w_one').change('2026-10-18T09:00:00.000Z'));
      expect(await tablet.sync()).toEqual({ ok: false, reason, changed: false });
      expect(pushes()).toBe(before + 1);
      expect(server.sync.recordsOf('anna@mail.com').has('favorites.w_one')).toBe(true);
      expect(server.sync.recordsOf('anna@mail.com').has('settings.theme')).toBe(false);

      // The refused record changed again is a new change, sent with the next sync.
      time.advance(1000);
      await tablet.settings.update({ theme: 'light' });
      expect(await tablet.sync()).toEqual({ ok: true, changed: false });
      expect(server.sync.recordsOf('anna@mail.com').get('settings.theme')?.value).toBe('light');
    },
  );

  it('sends a refused batch again at the next launch, and to the next Session', async () => {
    const { device, server, time } = account();
    const tablet = await device();
    await tablet.sync();
    await tablet.settings.update({ theme: 'dark' });
    server.failNext({ procedure: 'sync.push', reason: 'too-many-records' });
    await tablet.sync();

    // The next launch: a new exchange over the same user state.
    const relaunched = await device(tablet.records);
    expect(await relaunched.sync()).toEqual({ ok: true, changed: false });
    expect(server.sync.recordsOf('anna@mail.com').get('settings.theme')?.value).toBe('dark');

    time.advance(1000);
    await relaunched.settings.update({ theme: 'light' });
    server.failNext({ procedure: 'sync.push', reason: 'too-many-records' });
    await relaunched.sync();
    relaunched.forgetRefused();
    expect(await relaunched.sync()).toEqual({ ok: true, changed: false });
    expect(server.sync.recordsOf('anna@mail.com').get('settings.theme')?.value).toBe('light');
  });

  it('stops pulling when the backend says more follow but the cursor did not move, and still pushes', async () => {
    const { device, server } = account();
    let pulls = 0;
    const tablet = await device(new Map(), {
      sync: {
        push: server.backend.sync.push,
        pull: () => {
          pulls += 1;
          if (pulls > 5) throw new Error('The pull never ends');
          return Promise.resolve({ records: [], cursor: 7, more: true });
        },
      },
    });
    await tablet.settings.update({ theme: 'dark' });

    expect(await tablet.sync()).toEqual({ ok: true, changed: false });

    // The first pull moved the cursor to 7; the second did not move it.
    expect(pulls).toBe(2);
    expect(server.sync.recordsOf('anna@mail.com').get('settings.theme')?.value).toBe('dark');
  });

  it('writes nothing of a pull that fails, and pushes nothing', async () => {
    const { device, server, pushFromElsewhere } = account();
    const tablet = await device();
    await tablet.settings.update({ theme: 'dark' });
    await pushFromElsewhere({ key: 'favorites.w_one', value: '2026-10-18T08:00:00.000Z' });
    server.failNext({ procedure: 'sync.pull', reason: 'server-error' });

    expect(await tablet.sync()).toEqual({ ok: false, reason: 'server-error', changed: false });

    expect(server.calls.filter((call) => call.startsWith('sync.'))).toEqual([
      'sync.push',
      'sync.pull',
    ]);
    expect(await tablet.userState.read(favorites.record('w_one'))).toBeUndefined();
    expect(await tablet.userState.cursor()).toBeUndefined();
    expect([...(await tablet.userState.pendingChanges()).keys()]).toEqual(['settings.theme']);
  });

  // ADR 0013: an Entry of a Collection whose record is absent is left as it is.
  it('keeps an Entry of a Collection whose record is still to come through a Collections write between the pages', async () => {
    const { device, server, time } = account();
    const phone = await device();
    const app = await phone.open();
    const addedAt = time.clock.now().toISOString();
    const created = await app.collections.create('Море', 'w_one');
    if (!created.ok) throw new Error('The Collection was refused');
    const { id } = created.collection;
    await phone.write(
      new Map(
        Array.from({ length: 499 }, (_, index) => [
          ...favorites.record(`f_${String(index)}`).change('2026-10-18T08:00:00.000Z'),
        ]).flat(),
      ),
    );
    await phone.sync();
    time.advance(HOUR);
    // Renamed after its Entry was added, the Collection is kept again behind the rest.
    await app.collections.rename(id, 'Море і небо');
    await phone.sync();
    // The tablet's pull is cut after its first page, which holds the Entry but not the Collection.
    let cut = true;
    const { pull } = server.backend.sync;
    const tablet = await device(new Map(), {
      sync: {
        push: server.backend.sync.push,
        pull: (...request: Parameters<typeof pull>) =>
          cut && request[0].after !== undefined
            ? Promise.reject(new TypeError('Network request failed'))
            : pull(...request),
      },
    });
    expect(await tablet.sync()).toEqual({ ok: false, reason: 'offline', changed: true });
    expect(await tablet.userState.read(collectionEntries.record(`${id}.w_one`))).toBe(addedAt);
    expect(await tablet.userState.read(collections.record(id))).toBeUndefined();
    // Still offline, the reader sees no Collection yet and makes one of their own.
    const opened = await tablet.open();
    expect(opened.collections.list).toEqual([]);
    await opened.collections.create('Небо', 'w_two');
    cut = false;
    time.advance(HOUR);

    expect(await tablet.sync()).toEqual({ ok: true, changed: true });
    await phone.sync();

    expect(
      server.sync.recordsOf('anna@mail.com').get(`collectionEntries.${id}.w_one`)?.value,
    ).not.toBeNull();
    expect((await tablet.open()).collections.has(id, 'w_one')).toBe(true);
    expect((await phone.open()).collections.has(id, 'w_one')).toBe(true);
  });
});

// Ticket #2127: the limits of a record of Sync (ADR 0208).
describe('a change over the limits of a record of Sync', () => {
  it.each([
    ['a key', `favorites.${'w'.repeat(200)}`, JSON.stringify('2026-10-18T09:00:00.000Z')],
    ['a value', 'collections.c_long', JSON.stringify({ name: 'м'.repeat(5000) })],
  ])(
    'of %s stays on the device, unsent, while every other change syncs, in this launch and the next',
    async (_, key, text) => {
      const { device, server } = account();
      const tablet = await device();
      await tablet.sync();
      await tablet.settings.update({ theme: 'dark' });
      await tablet.write(new Map([[key, text]]));
      const kept = () => server.sync.recordsOf('anna@mail.com');
      const pushes = () => server.calls.filter((call) => call === 'sync.push').length;

      // The other change of the batch is kept; the one over is answered as a refusal.
      expect(await tablet.sync()).toEqual({ ok: false, reason: 'unexpected', changed: false });
      expect(kept().get('settings.theme')?.value).toBe('dark');
      expect(kept().has(key)).toBe(false);
      expect([...(await tablet.userState.pendingChanges()).keys()]).toEqual([key]);
      expect(tablet.records.get(key)).toBe(text);

      // It is sent no more: a sync with nothing else to send pushes nothing.
      const before = pushes();
      expect(await tablet.sync()).toEqual({ ok: false, reason: 'unexpected', changed: false });
      expect(pushes()).toBe(before);

      // The next launch: a new exchange over the same user state.
      const relaunched = await device(tablet.records);
      await relaunched.write(favorites.record('w_one').change('2026-10-18T09:00:00.000Z'));
      expect(await relaunched.sync()).toEqual({ ok: false, reason: 'unexpected', changed: false });
      expect(pushes()).toBe(before + 1);
      expect(kept().has('favorites.w_one')).toBe(true);
      expect(kept().has(key)).toBe(false);
      expect(relaunched.records.get(key)).toBe(text);
    },
  );

  it('is refused whole by the backend, so the device never sends one', async () => {
    const { server } = account();
    const { token } = await signInByCode(server);
    const push = server.backend.sync.push(
      {
        editionId: 'uk',
        changes: [
          { key: 'settings.theme', value: 'dark', changedAt: 1 },
          { key: 'k'.repeat(201), value: true, changedAt: 1 },
        ],
      },
      { context: { token } },
    );

    await expect(push).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(server.sync.recordsOf('anna@mail.com').size).toBe(0);
  });
});

describe('the device’s own rewrites', () => {
  it('track a History entry the trim deletes, so the deletion syncs', async () => {
    const { device, server, time } = account();
    const phone = await device();
    await phone.write(
      new Map(
        Array.from({ length: 500 }, (_, index) => [
          ...history
            .record(`w_${String(index)}`)
            .change({ seenAt: seenAt(index + 1), wordOfTheDay: false }),
        ]).flat(),
      ),
    );
    const tablet = await device();
    await tablet.write(history.record('w_old').change({ seenAt: seenAt(0), wordOfTheDay: false }));
    await tablet.sync();
    time.advance(HOUR);

    await phone.sync();

    expect(await phone.userState.read(history.record('w_old'))).toBeUndefined();
    expect(server.sync.recordsOf('anna@mail.com').get('history.w_old')?.value).toBeNull();
  });
});
