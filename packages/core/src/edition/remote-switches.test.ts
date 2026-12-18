import { describe, expect, it } from 'vitest';

import { openRemoteSwitches, type Edition, type FeatureSwitch, type Schedule } from '../index';
import { SWITCHES_REFRESH_MS } from './remote-switches';
import {
  fakeClock,
  randomOf,
  readerFacts,
  settle,
  switchStatesOf,
  testSchedule,
} from '../test-support';
import { createFakeBackend } from '../testing';
import { editionRecords } from './records';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

/** An Edition that turns on every Feature Switch but those named. */
const editionWithout = (
  ...off: FeatureSwitch[]
): Pick<Edition, 'id' | 'locale' | 'isFeatureEnabled'> => ({
  id: 'uk',
  locale: 'uk-UA',
  isFeatureEnabled: (feature) => !off.includes(feature),
});

/** The schedule of the tries again: it runs each at once and keeps its delay. */
function immediateSchedule() {
  const delays: number[] = [];
  const schedule: Schedule = (run, delay) => {
    delays.push(delay);
    run();
    return () => undefined;
  };
  return { schedule, delays };
}

/**
 * A device of the Edition: its user state and the backend, shared by its
 * launches, so a new launch finds the answer the one before kept.
 */
function device(edition = editionWithout()) {
  const time = fakeClock();
  const backend = createFakeBackend({ clock: time.clock });
  const records = new Map<string, string>();
  const { schedule, delays } = immediateSchedule();
  return {
    backend,
    records,
    delays,
    async launch() {
      return openRemoteSwitches({
        edition,
        states: switchStatesOf(edition),
        facts: readerFacts,
        backend: backend.backend,
        userState: await openUserState({ port: createMemoryUserStatePort(records) }),
        schedule,
        random: randomOf(0.5),
        clock: time.clock,
      });
    },
  };
}

describe('the remote Feature Switches', () => {
  it('give the Edition’s values until the backend turns a feature off', async () => {
    const app = device(editionWithout('corrections'));
    const switches = await app.launch();

    expect(switches.edition.isFeatureEnabled('game')).toBe(true);
    expect(switches.edition.isFeatureEnabled('corrections')).toBe(false);
  });

  it('give a feature turned off remotely as off once asked', async () => {
    const app = device();
    app.backend.switches.turnOff('game');
    const switches = await app.launch();

    await switches.ask();

    expect(switches.edition.isFeatureEnabled('game')).toBe(false);
    expect(switches.edition.isFeatureEnabled('account')).toBe(true);
  });

  it('turn one feature of 0.8.13 off remotely and keep the others', async () => {
    const app = device();
    app.backend.switches.turnOff('search');
    const switches = await app.launch();

    await switches.ask();

    expect(switches.edition.isFeatureEnabled('search')).toBe(false);
    expect(switches.edition.isFeatureEnabled('enoughForToday')).toBe(true);
  });

  it('turn the Community Counters off remotely and keep the other features of 0.8.14', async () => {
    const app = device();
    app.backend.switches.turnOff('communityCounters');
    const switches = await app.launch();

    await switches.ask();

    expect(switches.edition.isFeatureEnabled('communityCounters')).toBe(false);
    expect(switches.edition.isFeatureEnabled('communityWord')).toBe(false);
    expect(switches.edition.isFeatureEnabled('mistakeReports')).toBe(true);
  });

  it('turn the Collection Links off remotely and keep the other features of 0.8.15', async () => {
    const app = device();
    app.backend.switches.turnOff('collectionLinks');
    const switches = await app.launch();

    await switches.ask();

    expect(switches.edition.isFeatureEnabled('collectionLinks')).toBe(false);
    expect(switches.edition.isFeatureEnabled('spotlight')).toBe(true);
    expect(switches.edition.isFeatureEnabled('appIntents')).toBe(true);
    expect(switches.edition.isFeatureEnabled('calligraphy')).toBe(true);
  });

  it('turn Sign in with Apple off remotely and keep the other Sign-in methods', async () => {
    const app = device();
    app.backend.switches.turnOff('signInWithApple');
    const switches = await app.launch();

    await switches.ask();

    expect(switches.edition.isFeatureEnabled('signInWithApple')).toBe(false);
    expect(switches.edition.isFeatureEnabled('googleSignIn')).toBe(true);
    expect(switches.edition.isFeatureEnabled('account')).toBe(true);
  });

  it('never turn Sign in with Apple on when the Edition turns it off', async () => {
    const app = device(editionWithout('signInWithApple'));
    const switches = await app.launch();

    await switches.ask();

    expect(switches.edition.isFeatureEnabled('signInWithApple')).toBe(false);
  });

  it('give every Game Mode and the Daily Crossword as off once the Game is off remotely', async () => {
    const app = device();
    app.backend.switches.turnOff('game');
    const switches = await app.launch();

    await switches.ask();

    expect(switches.edition.isFeatureEnabled('gameStress')).toBe(false);
    expect(switches.edition.isFeatureEnabled('gameGuessWord')).toBe(false);
    expect(switches.edition.isFeatureEnabled('dailyCrossword')).toBe(false);
  });

  it('give the Badges, the Break, the Profile and the Daily Goal as off once the XP log is off remotely', async () => {
    const app = device();
    app.backend.switches.turnOff('xpLog');
    const switches = await app.launch();

    await switches.ask();

    expect(switches.edition.isFeatureEnabled('badges')).toBe(false);
    expect(switches.edition.isFeatureEnabled('streakBreak')).toBe(false);
    expect(switches.edition.isFeatureEnabled('profile')).toBe(false);
    expect(switches.edition.isFeatureEnabled('dailyGoal')).toBe(false);
    expect(switches.edition.isFeatureEnabled('progressShareCards')).toBe(false);
    expect(switches.edition.isFeatureEnabled('shareCards')).toBe(true);
  });

  it('turn one Game Mode off remotely and keep the others', async () => {
    const app = device();
    app.backend.switches.turnOff('gameAnagram');
    const switches = await app.launch();

    await switches.ask();

    expect(switches.edition.isFeatureEnabled('gameAnagram')).toBe(false);
    expect(switches.edition.isFeatureEnabled('gameStress')).toBe(true);
    expect(switches.edition.isFeatureEnabled('game')).toBe(true);
  });

  it('keep the rest of the Edition as it is', async () => {
    const app = device();
    const switches = await app.launch();

    expect(switches.edition.id).toBe('uk');
    expect(switches.edition.locale).toBe('uk-UA');
  });

  it('never turn on a feature the Edition turns off', async () => {
    const app = device(editionWithout('game'));
    app.backend.switches.turnOff('account');
    const switches = await app.launch();

    await switches.ask();
    app.backend.switches.turnOff();
    await switches.ask();

    expect(switches.edition.isFeatureEnabled('game')).toBe(false);
  });

  it('give a feature back once the remote switch is cleared', async () => {
    const app = device();
    app.backend.switches.turnOff('game');
    const switches = await app.launch();
    await switches.ask();

    app.backend.switches.turnOff();
    await switches.ask();

    expect(switches.edition.isFeatureEnabled('game')).toBe(true);
  });

  it('skip a name the app doesn’t know', async () => {
    const app = device();
    app.backend.switches.turnOff('chat', 'game');
    const switches = await app.launch();

    await switches.ask();

    expect(switches.edition.isFeatureEnabled('game')).toBe(false);
    expect(switches.edition.isFeatureEnabled('corrections')).toBe(true);
  });

  describe('at launch', () => {
    it('give the answer the device kept, before asking', async () => {
      const app = device();
      app.backend.switches.turnOff('game');
      await (await app.launch()).ask();

      const next = await app.launch();

      expect(next.edition.isFeatureEnabled('game')).toBe(false);
    });

    it('keep the answer as a record that stays on the device', async () => {
      const app = device();
      app.backend.switches.turnOff('game');

      await (await app.launch()).ask();

      expect(JSON.parse(app.records.get('edition.switches') ?? 'null')).toEqual({
        rules: [{ id: 'kill-game', feature: 'game', verdict: 'off', targets: {} }],
        minimums: {},
        etag: expect.stringMatching(/^"[0-9a-f]{64}"$/) as unknown,
        clockOffsetMs: 0,
      });
      expect(app.records.has('sync.pending.edition.switches')).toBe(false);
    });

    it('give the Edition’s values when the kept answer is unreadable', async () => {
      const app = device();
      app.records.set('edition.switches', '{"off":');

      const switches = await app.launch();

      expect(switches.edition.isFeatureEnabled('game')).toBe(true);
    });

    it('give the Edition’s values when the user state can’t be read', async () => {
      const userState = await openUserState({ port: createMemoryUserStatePort() });

      const switches = await openRemoteSwitches({
        edition: editionWithout(),
        states: switchStatesOf(editionWithout()),
        facts: readerFacts,
        clock: fakeClock().clock,
        backend: createFakeBackend().backend,
        userState: {
          ...userState,
          read: () => Promise.reject(new Error('The database is locked')),
        },
        schedule: immediateSchedule().schedule,
        random: randomOf(0.5),
      });

      expect(switches.edition.isFeatureEnabled('game')).toBe(true);
    });
  });

  describe('offline', () => {
    it('keep the answer the device kept', async () => {
      const app = device();
      app.backend.switches.turnOff('game');
      await (await app.launch()).ask();
      const next = await app.launch();
      app.backend.switches.turnOff();
      app.backend.failNext('offline', 'offline', 'offline', 'offline');

      await next.ask();

      expect(next.edition.isFeatureEnabled('game')).toBe(false);
    });

    it('give the Edition’s values without a kept answer', async () => {
      const app = device();
      app.backend.switches.turnOff('game');
      const switches = await app.launch();
      app.backend.failNext('offline', 'offline', 'offline', 'offline');

      await switches.ask();

      expect(switches.edition.isFeatureEnabled('game')).toBe(true);
      expect(app.records.has('edition.switches')).toBe(false);
    });

    it('try again by the one rule, with backoff and jitter', async () => {
      const app = device();
      app.backend.switches.turnOff('game');
      const switches = await app.launch();
      app.backend.failNext('offline', 'server-error');

      await switches.ask();

      expect(app.backend.switches.asked).toHaveLength(3);
      expect(app.delays).toEqual([750, 1500]);
      expect(switches.edition.isFeatureEnabled('game')).toBe(false);
    });

    it('keep the answer through a refusal, which is not tried again', async () => {
      const app = device();
      const switches = await app.launch();
      app.backend.switches.turnOff('game');
      app.backend.failNext('unexpected');

      await expect(switches.ask()).resolves.toBe(false);

      expect(app.backend.switches.asked).toHaveLength(1);
      expect(switches.edition.isFeatureEnabled('game')).toBe(true);
    });
  });

  describe('a changed answer', () => {
    it('asks for a reopen, once, with a new Edition', async () => {
      const app = device();
      const switches = await app.launch();
      const before = switches.edition;
      let told = 0;
      switches.subscribe(() => {
        told += 1;
      });
      app.backend.switches.turnOff('game');

      await expect(switches.ask()).resolves.toBe(true);

      expect(told).toBe(1);
      expect(switches.edition).not.toBe(before);
    });

    it('is read by an Edition kept from before, so a module acts on it', async () => {
      const app = device();
      const switches = await app.launch();
      const kept = switches.edition;
      app.backend.switches.turnOff('game');

      await switches.ask();

      expect(kept.isFeatureEnabled('game')).toBe(false);
    });
  });

  describe('an unchanged answer', () => {
    it('asks for no reopen when the backend names the switches the app keeps', async () => {
      const app = device();
      app.backend.switches.turnOff('game');
      await (await app.launch()).ask();
      const switches = await app.launch();
      const before = switches.edition;
      let told = 0;
      switches.subscribe(() => {
        told += 1;
      });

      await expect(switches.ask()).resolves.toBe(false);

      const kept = editionRecords.remoteSwitches.decode(app.records.get('edition.switches') ?? '');
      expect(app.backend.switches.asked).toEqual([undefined, kept?.etag]);
      expect(told).toBe(0);
      expect(switches.edition).toBe(before);
    });

    it('asks for no reopen when only a feature the Edition turns off is turned off too', async () => {
      const app = device(editionWithout('game'));
      const switches = await app.launch();
      app.backend.switches.turnOff('game');

      await expect(switches.ask()).resolves.toBe(false);
    });

    it('asks for no reopen when nothing is off, and keeps the answer', async () => {
      const app = device();
      const switches = await app.launch();

      await expect(switches.ask()).resolves.toBe(false);

      expect(app.records.has('edition.switches')).toBe(true);
    });
  });

  it('joins an ask under way', async () => {
    const app = device();
    app.backend.switches.turnOff('game');
    const switches = await app.launch();

    const [first, second] = await Promise.all([switches.ask(), switches.ask()]);

    expect([first, second]).toEqual([true, true]);
    expect(app.backend.switches.asked).toHaveLength(1);
  });

  it('tells its subscribers of new minimums without asking for a reopen', async () => {
    const app = device();
    const switches = await app.launch();
    await switches.ask();
    let told = 0;
    switches.subscribe(() => {
      told += 1;
    });

    app.backend.switches.setMinimums({ ios: { hard: '2.0.0' } });

    await expect(switches.ask()).resolves.toBe(false);
    expect(told).toBe(1);
    expect(switches.minimums).toEqual({ ios: { hard: '2.0.0' } });
    await switches.ask();
    expect(told).toBe(1);
  });

  it('never rejects, even when the answer can’t be kept, and reports the error', async () => {
    const backend = createFakeBackend();
    backend.switches.turnOff('game');
    const userState = await openUserState({ port: createMemoryUserStatePort() });
    const failure = new Error('The disk is full');
    const reported: unknown[] = [];
    const switches = await openRemoteSwitches({
      edition: editionWithout(),
      states: switchStatesOf(editionWithout()),
      facts: readerFacts,
      clock: fakeClock().clock,
      backend: backend.backend,
      userState: { ...userState, write: () => Promise.reject(failure) },
      schedule: immediateSchedule().schedule,
      random: randomOf(0.5),
      reportError: (error) => reported.push(error),
    });

    await expect(switches.ask()).resolves.toBe(true);
    expect(switches.edition.isFeatureEnabled('game')).toBe(false);
    expect(reported).toEqual([failure]);
  });

  describe('while the app runs', () => {
    it('asks every two minutes, so a Rule’s schedule and its share take effect', async () => {
      const time = fakeClock();
      const { schedule, advance } = testSchedule(time);
      const fake = createFakeBackend({ clock: time.clock });
      const from = new Date(time.clock.now().getTime() + 3 * 60 * 1000).toISOString();
      fake.switches.setRules([
        { id: 'later', feature: 'game', verdict: 'off', targets: { schedule: { from } } },
        { id: 'nobody', feature: 'search', verdict: 'off', targets: { share: 0 } },
        { id: 'everybody', feature: 'corrections', verdict: 'off', targets: { share: 100 } },
      ]);
      fake.switches.setMinimums({ ios: { soft: '1.2.0' } });
      let changes = 0;
      const switches = await openRemoteSwitches({
        edition: editionWithout(),
        states: switchStatesOf(editionWithout()),
        facts: readerFacts,
        backend: fake.backend,
        userState: await openUserState({ port: createMemoryUserStatePort() }),
        schedule,
        random: randomOf(0.5),
        clock: time.clock,
      });
      await switches.ask();
      const stop = switches.start(() => {
        changes += 1;
      });

      expect(switches.edition.isFeatureEnabled('game')).toBe(true);
      expect(switches.edition.isFeatureEnabled('search')).toBe(true);
      expect(switches.edition.isFeatureEnabled('corrections')).toBe(false);
      expect(switches.minimums).toEqual({ ios: { soft: '1.2.0' } });

      await advance(SWITCHES_REFRESH_MS);
      await settle();
      expect(fake.switches.asked).toHaveLength(2);
      expect(switches.edition.isFeatureEnabled('game')).toBe(true);

      await advance(SWITCHES_REFRESH_MS);
      await settle();
      expect(fake.switches.asked).toHaveLength(3);
      expect(switches.edition.isFeatureEnabled('game')).toBe(false);
      expect(changes).toBe(1);

      stop();
      await advance(SWITCHES_REFRESH_MS);
      expect(fake.switches.asked).toHaveLength(3);
    });
  });

  it('tells no change after it is stopped, from an ask under way when it was', async () => {
    const time = fakeClock();
    const { schedule, advance } = testSchedule(time);
    const fake = createFakeBackend({ clock: time.clock });
    let answer: (() => void) | undefined;
    const held = new Promise<void>((resolve) => (answer = resolve));
    const switches = await openRemoteSwitches({
      edition: editionWithout(),
      states: switchStatesOf(editionWithout()),
      facts: readerFacts,
      backend: {
        edition: {
          ...fake.backend.edition,
          switches: async (input) => {
            await held;
            return fake.backend.edition.switches(input);
          },
        },
      },
      userState: await openUserState({ port: createMemoryUserStatePort() }),
      schedule,
      random: randomOf(0.5),
      clock: time.clock,
    });
    let changes = 0;
    const stop = switches.start(() => {
      changes += 1;
    });
    await advance(SWITCHES_REFRESH_MS);
    fake.switches.turnOff('game');

    stop();
    const asked = switches.ask();
    answer?.();

    await expect(asked).resolves.toBe(true);
    await settle();
    expect(switches.edition.isFeatureEnabled('game')).toBe(false);
    expect(changes).toBe(0);
  });

  it('holds a Rule’s schedule by the backend’s clock, at once and on the next launch', async () => {
    const device = fakeClock('2026-11-08T12:00:00Z');
    const backendTime = fakeClock('2026-11-08T13:00:00Z');
    const fake = createFakeBackend({ clock: backendTime.clock });
    fake.switches.setRules([
      {
        id: 'later',
        feature: 'game',
        verdict: 'off',
        targets: { schedule: { from: '2026-11-08T12:30:00Z' } },
      },
    ]);
    const records = new Map<string, string>();
    const launch = async () =>
      openRemoteSwitches({
        edition: editionWithout(),
        states: switchStatesOf(editionWithout()),
        facts: readerFacts,
        backend: fake.backend,
        userState: await openUserState({ port: createMemoryUserStatePort(records) }),
        schedule: immediateSchedule().schedule,
        random: randomOf(0.5),
        clock: device.clock,
      });

    const switches = await launch();
    await switches.ask();

    expect(switches.edition.isFeatureEnabled('game')).toBe(false);
    expect((await launch()).edition.isFeatureEnabled('game')).toBe(false);
  });

  it('follows the backend’s clock on an answer that the Rules are unchanged', async () => {
    const device = fakeClock('2026-11-08T12:00:00Z');
    const backendTime = fakeClock('2026-11-08T12:00:00Z');
    const fake = createFakeBackend({ clock: backendTime.clock });
    fake.switches.setRules([
      {
        id: 'later',
        feature: 'game',
        verdict: 'off',
        targets: { schedule: { from: '2026-11-08T12:30:00Z' } },
      },
    ]);
    const switches = await openRemoteSwitches({
      edition: editionWithout(),
      states: switchStatesOf(editionWithout()),
      facts: readerFacts,
      backend: fake.backend,
      userState: await openUserState({ port: createMemoryUserStatePort(new Map()) }),
      schedule: immediateSchedule().schedule,
      random: randomOf(0.5),
      clock: device.clock,
    });
    await switches.ask();
    expect(switches.edition.isFeatureEnabled('game')).toBe(true);

    // The device clock stays behind while the backend's goes past the schedule.
    backendTime.advance(40 * 60 * 1000);
    await switches.ask();

    expect(fake.switches.asked.at(-1)).toEqual(expect.any(String));
    expect(switches.edition.isFeatureEnabled('game')).toBe(false);
  });

  it('follows the backend’s clock and reports the error when the clock can’t be kept', async () => {
    const device = fakeClock('2026-11-08T12:00:00Z');
    const backendTime = fakeClock('2026-11-08T12:00:00Z');
    const fake = createFakeBackend({ clock: backendTime.clock });
    fake.switches.setRules([
      {
        id: 'later',
        feature: 'game',
        verdict: 'off',
        targets: { schedule: { from: '2026-11-08T12:30:00Z' } },
      },
    ]);
    const userState = await openUserState({ port: createMemoryUserStatePort() });
    const failure = new Error('The disk is full');
    const failing = { on: false };
    const reported: unknown[] = [];
    const switches = await openRemoteSwitches({
      edition: editionWithout(),
      states: switchStatesOf(editionWithout()),
      facts: readerFacts,
      backend: fake.backend,
      userState: {
        ...userState,
        write: (changes) => (failing.on ? Promise.reject(failure) : userState.write(changes)),
      },
      schedule: immediateSchedule().schedule,
      random: randomOf(0.5),
      clock: device.clock,
      reportError: (error) => reported.push(error),
    });
    await switches.ask();
    expect(reported).toEqual([]);

    // The Rules are unchanged, the backend's clock is not, and the store refuses it.
    failing.on = true;
    backendTime.advance(40 * 60 * 1000);
    await expect(switches.ask()).resolves.toBe(true);

    expect(switches.edition.isFeatureEnabled('game')).toBe(false);
    expect(reported).toEqual([failure]);
  });

  it('tells no one when a new answer brings the minimums the app keeps', async () => {
    const app = device();
    app.backend.switches.setMinimums({ ios: { soft: '1.2.0' } });
    const switches = await app.launch();
    await switches.ask();
    let told = 0;
    switches.subscribe(() => {
      told += 1;
    });

    app.backend.switches.setRules([
      { id: 'nobody', feature: 'search', verdict: 'off', targets: { share: 0 } },
    ]);

    await expect(switches.ask()).resolves.toBe(false);
    expect(told).toBe(0);
    expect(switches.minimums).toEqual({ ios: { soft: '1.2.0' } });
    expect(switches.edition.isFeatureEnabled('game')).toBe(true);
  });

  it('give no minimums and the reader’s own verdicts before any answer', async () => {
    const switches = await device(editionWithout('corrections')).launch();

    expect(switches.minimums).toEqual({});
    expect(switches.verdicts.corrections).toEqual({ on: false });
    expect(switches.verdicts.game).toEqual({ on: true });
    expect(switches.installId).toBe(readerFacts().installId);
  });
});
