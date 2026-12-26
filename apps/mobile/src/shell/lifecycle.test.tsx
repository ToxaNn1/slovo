import { describe, expect, it, jest } from '@jest/globals';
import {
  createMemorySessionStore,
  openAccount,
  openSync,
  systemRandom,
  type Composition,
  type ContentUpdate,
  type Schedule,
  type Sync,
} from '@slovo/core';
import {
  createFakeAppleSignInSheet,
  createFakeBackend,
  createFakeGoogleSignInSheet,
  seedUserState,
  signInByCode,
} from '@slovo/core/testing';
import { waitFor } from '@testing-library/react-native';
import type { AppStateStatus } from 'react-native';

import { editionAtLaunch as edition } from '../edition/edition-at-launch';
import { openOnce, type Opening, type OpeningState } from '../opening';
import { listen } from './lifecycle';
import { opened, packWithMedia, switchedTo, testShell } from './test-support';

const clock = { now: () => new Date('2026-10-18T09:00:00.000Z'), timeZone: () => 'Europe/Kyiv' };

/**
 * The user state of an install past its onboarding: a reopen waits while the
 * onboarding is open, so these reopens run at once.
 */
const pastOnboarding = () =>
  seedUserState({ installed: true, onboardingFinished: '2026-10-01T09:00:00.000Z' }, { clock });

const schedule: Schedule = (run, delay) => {
  const timer = setTimeout(run, delay);
  return () => {
    clearTimeout(timer);
  };
};

/** The device's app state, in the foreground. */
const appState = {
  currentState: 'active' as AppStateStatus,
  addEventListener: () => ({ remove: () => undefined }),
};

/** The opening, telling `events` when a reopen is asked and when it ends. */
function recorded<T>(name: string, opening: Opening<T>, events: string[]): Opening<T> {
  return {
    get state() {
      return opening.state;
    },
    opened: () => opening.opened(),
    latest: () => opening.latest(),
    subscribe: (listener) => opening.subscribe(listener),
    async reopen() {
      events.push(`reopen ${name}`);
      await opening.reopen();
      events.push(`${name} reopened`);
    },
  };
}

/**
 * The Shell of an app over one Account's records on a fake backend, which
 * another session changed: the Mix and the Theme. Sync opens once the test
 * lets it (`openSyncModule`), after the launch.
 */
async function app() {
  const server = createFakeBackend({ clock });
  // This install has run before, so the Account keeps the Session it finds.
  const userState = await pastOnboarding();
  const account = await openAccount({
    backend: server.backend,
    edition,
    googleSheet: createFakeGoogleSignInSheet(),
    appleSheet: createFakeAppleSignInSheet(),
    sessions: createMemorySessionStore(await signInByCode(server)),
    userState,
    clock,
    schedule,
    random: systemRandom,
  });
  const changedAt = clock.now().getTime() + 1_000;
  const elsewhere = { context: { token: (await signInByCode(server)).token } };
  await server.backend.sync.push(
    { editionId: edition.id, changes: [{ key: 'mix.corrections', value: false, changedAt }] },
    elsewhere,
  );
  await server.backend.sync.push(
    { editionId: edition.id, changes: [{ key: 'settings.theme', value: 'dark', changedAt }] },
    elsewhere,
  );
  let openSyncModule!: () => void;
  const syncLet = new Promise<void>((resolve) => {
    openSyncModule = resolve;
  });
  const sync = openOnce<Sync>(
    async () => {
      await syncLet;
      return openSync({
        userState,
        backend: server.backend,
        account,
        edition,
        clock,
        schedule,
        random: systemRandom,
      });
    },
    { onError: () => undefined },
  );
  const events: string[] = [];
  const base = testShell({ userState: opened(userState), sync });
  const shell = {
    ...base,
    settings: recorded('settings', base.settings, events),
    composition: recorded('composition', base.composition, events),
  };
  const widgetWrites: Composition['widget'][] = [];
  const stop = listen(shell, {
    clock,
    appState,
    writeWidgetSnapshot(widget) {
      events.push('write the Widget Snapshot');
      widgetWrites.push(widget);
    },
    takeWidgetWishes: () => Promise.resolve([]),
    spotlight: { replace: () => Promise.resolve() },
  });
  return { shell, events, widgetWrites, openSyncModule, stop };
}

describe('the lifecycle', () => {
  it('reopens the settings and has the same composition read the user state again after a sync changed it', async () => {
    const { shell, events, widgetWrites, openSyncModule, stop } = await app();
    const first = await shell.composition.opened();
    await shell.settings.opened();
    // The launch wrote the Widget Snapshot of the composition opened.
    await waitFor(() => {
      expect(widgetWrites).toEqual([first.widget]);
    });
    events.length = 0;

    openSyncModule();

    await waitFor(() => {
      expect(first.mix.state.kinds.correction).toBe(false);
    });
    await waitFor(async () => {
      expect((await shell.settings.opened()).current.theme).toBe('dark');
    });
    expect(await shell.composition.opened()).toBe(first);
    // The composition writes its Widget Snapshot itself: the shell neither reopens it nor writes one by hand.
    expect(events).toEqual(['reopen settings', 'settings reopened']);
    stop();
  });

  it('logs a Widget Snapshot write that throws after a remote switch changed and the composition reopened', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const base = testShell({
      userState: opened(await pastOnboarding()),
      remoteSwitches: opened({
        ...(await switchedTo(edition).opened()),
        ask: () => Promise.resolve(true),
      }),
    });
    let reopened = false;
    const composition = await base.composition.opened();
    let state: OpeningState<Composition> = { status: 'ready', value: composition };
    const shell = {
      ...base,
      composition: {
        opened: () => Promise.resolve(composition),
        latest: () => Promise.resolve(composition),
        subscribe: () => () => undefined,
        get state() {
          return state;
        },
        reopen() {
          reopened = true;
          // A composition opened anew over the switches.
          state = { status: 'ready', value: composition };
          return Promise.resolve();
        },
      },
    };
    const stop = listen(shell, {
      clock,
      appState,
      writeWidgetSnapshot() {
        if (reopened) throw new Error('No App Group');
      },
      takeWidgetWishes: () => Promise.resolve([]),
      spotlight: { replace: () => Promise.resolve() },
    });

    await waitFor(() => {
      expect(consoleError).toHaveBeenCalledWith(
        'Could not follow the remote Feature Switches',
        expect.any(Error),
      );
    });
    stop();
    consoleError.mockRestore();
  });

  it('asks for the remote Feature Switches every two minutes from launch, reopens the composition when they change, and stops with the app', async () => {
    const asking: string[] = [];
    let changed: () => void = () => undefined;
    const stub = await switchedTo(edition).opened();
    const base = testShell({
      userState: opened(await pastOnboarding()),
      remoteSwitches: opened({
        ...stub,
        start(onChange: () => void) {
          asking.push('start');
          changed = onChange;
          return () => {
            asking.push('stop');
          };
        },
      }),
    });
    const events: string[] = [];
    const shell = { ...base, composition: recorded('composition', base.composition, events) };
    const stop = listen(shell, {
      clock,
      appState,
      writeWidgetSnapshot() {
        events.push('write the Widget Snapshot');
      },
      takeWidgetWishes: () => Promise.resolve([]),
      spotlight: { replace: () => Promise.resolve() },
    });
    await waitFor(() => {
      expect(asking).toEqual(['start']);
    });
    await waitFor(() => {
      expect(events).toContain('write the Widget Snapshot');
    });
    events.length = 0;

    changed();

    await waitFor(() => {
      expect(events).toEqual([
        'reopen composition',
        'composition reopened',
        'write the Widget Snapshot',
      ]);
    });
    stop();
    expect(asking).toEqual(['start', 'stop']);
  });

  it('starts no Patch timer when the app went to the background while it read the switches', async () => {
    const following: string[] = [];
    const contentUpdate: ContentUpdate = {
      checkForUpdate: () => Promise.resolve(),
      followForeground() {
        following.push('follow');
        return () => {
          following.push('stop');
        };
      },
      contentVersion: () => 7,
      mediaOf: () => Promise.reject(new Error('No media here')),
      subscribe: () => () => undefined,
    };
    const pack = await packWithMedia().opened();
    // The remote switches answer once the test lets them, after the app left the foreground.
    let answer: () => void = () => undefined;
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const switches = await switchedTo(edition).opened();
    const base = testShell({
      languagePack: opened({ ...pack, contentUpdate }),
      remoteSwitches: openOnce(
        async () => {
          await answered;
          return { ...switches, start: () => () => undefined };
        },
        { onError: () => undefined },
      ),
    });
    let moveTo: (next: AppStateStatus) => void = () => undefined;
    const stop = listen(base, {
      clock,
      appState: {
        currentState: 'active',
        addEventListener: (_, listener: (next: AppStateStatus) => void) => {
          moveTo = listener;
          return { remove: () => undefined };
        },
      },
      writeWidgetSnapshot: () => undefined,
      takeWidgetWishes: () => Promise.resolve([]),
      spotlight: { replace: () => Promise.resolve() },
    });
    // The Language Pack is heard at launch, while the switches are still read.
    await new Promise((resolve) => setTimeout(resolve, 0));

    moveTo('background');
    answer();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(following).toEqual([]);

    moveTo('active');
    await waitFor(() => {
      expect(following).toEqual(['follow']);
    });
    stop();
  });

  it('takes the Widget Wishes over at launch and on each return, then writes the Widget Snapshot and counts each', async () => {
    const base = testShell({ userState: opened(await pastOnboarding()) });
    const composition = await base.composition.opened();
    const taps: string[] = [];
    jest.spyOn(composition.analytics, 'controlTapped').mockImplementation((screen, control) => {
      taps.push(`${screen} ${control}`);
      return Promise.resolve();
    });
    const events: string[] = [];
    let takes = 0;
    let moveTo: (next: AppStateStatus) => void = () => undefined;
    const stop = listen(base, {
      clock,
      appState: {
        currentState: 'active',
        addEventListener: (_, listener: (next: AppStateStatus) => void) => {
          moveTo = listener;
          return { remove: () => undefined };
        },
      },
      writeWidgetSnapshot() {
        events.push('write the Widget Snapshot');
      },
      takeWidgetWishes() {
        events.push('take the Widget Wishes');
        takes += 1;
        return Promise.resolve(
          takes === 1
            ? []
            : [
                { entryId: 'w_1', favorite: true, at: '2026-10-18T09:00:00.000Z' },
                { entryId: 'w_2', favorite: false, at: '2026-10-18T09:00:01.000Z' },
              ],
        );
      },
      spotlight: { replace: () => Promise.resolve() },
    });
    // At launch the widget wished nothing: the launch's own write alone.
    await waitFor(() => {
      expect(events).toEqual(['write the Widget Snapshot', 'take the Widget Wishes']);
    });

    moveTo('background');
    events.length = 0;
    moveTo('active');

    await waitFor(() => {
      expect(events).toEqual(['take the Widget Wishes', 'write the Widget Snapshot']);
    });
    expect(taps).toEqual(['widget wish-favorite', 'widget wish-unfavorite']);
    stop();
  });
});
