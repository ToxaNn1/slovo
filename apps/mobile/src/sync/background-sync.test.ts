import {
  createMemorySessionStore,
  createSettings,
  openAccount,
  openComposition,
  openSync,
  systemRandom,
  type Composition,
  type Schedule,
  type Sync,
} from '@slovo/core';
import {
  createFakeAppleSignInSheet,
  createFakeGoogleSignInSheet,
  createFakeNotificationScheduler,
  createFakeBackend,
  createMemoryContentPort,
  seedUserState,
  signInByCode,
} from '@slovo/core/testing';
import type { AppStateStatus } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { reportForeground } from '../foreground/foreground-reports';
import { openOnce, type Opening } from '../opening';
import { fakeClock, ukrainian } from '../test-support';
import { readAgainAfterSync, reopenComposition, syncInBackground } from './background-sync';

const schedule: Schedule = (run, delay) => {
  const timer = setTimeout(run, delay);
  return () => {
    clearTimeout(timer);
  };
};

/** The device's app state, moved by the test. */
function fakeAppState() {
  const listeners = new Set<(state: AppStateStatus) => void>();
  const source = {
    currentState: 'active' as AppStateStatus,
    addEventListener(_type: 'change', listener: (state: AppStateStatus) => void) {
      listeners.add(listener);
      return {
        remove() {
          listeners.delete(listener);
        },
      };
    },
  };
  return {
    source,
    change(state: AppStateStatus) {
      source.currentState = state;
      for (const listener of Array.from(listeners)) listener(state);
    },
  };
}

const settled = () => vi.advanceTimersByTimeAsync(0);

/** What an opening holds once it is open, as a screen under its gate reads it. */
async function held<T>(opening: Opening<T>): Promise<T> {
  void opening.opened();
  await settled();
  const { state } = opening;
  if (state.status !== 'ready') throw new Error('The opening is not ready.');
  return state.value;
}

/**
 * An app over one Account's records on a fake backend: the user state, the
 * settings and the composition open as the shell opens them, and Sync opens
 * apart, when the test lets it (`openSyncModule`).
 */
async function app({ onboarded = true }: { onboarded?: boolean } = {}) {
  const time = fakeClock('2026-10-18T09:00:00.000Z');
  const server = createFakeBackend({ clock: time.clock });
  // This install has run before, so the Account keeps the Session it finds.
  const userState = await seedUserState(
    onboarded
      ? { installed: true, onboardingFinished: '2026-10-01T09:00:00.000Z' }
      : { installed: true },
    { clock: time.clock },
  );
  const account = await openAccount({
    backend: server.backend,
    edition: ukrainian,
    googleSheet: createFakeGoogleSignInSheet(),
    appleSheet: createFakeAppleSignInSheet(),
    sessions: createMemorySessionStore(await signInByCode(server)),
    userState,
    clock: time.clock,
    schedule,
    random: systemRandom,
  });
  const scheduler = createFakeNotificationScheduler();
  const plans: unknown[] = [];
  const widgetWrites: Composition['widget'][] = [];
  const writeWidgetSnapshot = (widget: Composition['widget']) => {
    widgetWrites.push(widget);
  };
  const replacePlan = scheduler.replacePlan.bind(scheduler);
  scheduler.replacePlan = (plan) => {
    plans.push(plan);
    return replacePlan(plan);
  };
  const composition = openOnce(
    () =>
      openComposition({
        content: createMemoryContentPort({
          categories: [
            { id: 'nature', displayName: 'Природа', description: 'Природа.', tone: 'loud' },
          ],
          words: Array.from({ length: 15 }, (_, index) => ({
            kind: 'word' as const,
            id: `w_${String(index)}`,
            lemma: `слово${String(index)}`,
            stress: [1],
            partOfSpeech: 'noun' as const,
            primaryDefinition: `Значення ${String(index)}.`,
            extraDefinitions: [],
            examples: [],
            synonyms: [],
            antonyms: [],
            registers: [],
            categoryId: 'nature',
            rarity: 3 as const,
            sources: [{ title: 'Test source' }],
            correctionIds: [],
            outOfGame: false,
            retired: false,
          })),
        }),
        edition: ukrainian,
        userState,
        clock: time.clock,
        random: systemRandom,
        schedule,
        scheduling: {
          scheduler,
          ellipsis: '…',
          titles: ['{word}'],
          farewell: 'Farewell',
          streakWarning: 'Streak warning',
          goalNotMet: 'Goal not met',
          noWordToday: 'No word today',
        },
        writeWidgetSnapshot,
      }),
    { onError: () => undefined },
  );
  const settings = openOnce(
    async () => {
      const kept = createSettings({ userState, defaults: ukrainian.userSettingDefaults });
      return { kept, current: await kept.read() };
    },
    { onError: () => undefined },
  );
  let openSyncModule!: () => void;
  const opening = new Promise<void>((resolve) => {
    openSyncModule = resolve;
  });
  const syncOpening = openOnce<Sync>(
    async () => {
      await opening;
      return openSync({
        userState,
        backend: server.backend,
        account,
        edition: ukrainian,
        clock: time.clock,
        schedule,
        random: systemRandom,
      });
    },
    { onError: () => undefined },
  );
  const appState = fakeAppState();
  const reports = reportForeground({ clock: time.clock, appState: appState.source });
  syncInBackground({
    reports,
    sync: syncOpening,
    reopen: readAgainAfterSync({
      settings,
      composition,
      reopen: reopenComposition(composition, writeWidgetSnapshot),
    }),
  });
  /** Pushes `changes` from another device of the same Account, with a Session of its own, a second after now. */
  async function changeElsewhere(...changes: { key: string; value: string | boolean }[]) {
    const changedAt = time.clock.now().getTime() + 1_000;
    const elsewhere = { context: { token: (await signInByCode(server)).token } };
    await server.backend.sync.push(
      {
        editionId: ukrainian.id,
        changes: changes.map((change) => ({ ...change, changedAt })),
      },
      elsewhere,
    );
  }
  return {
    server,
    changeElsewhere,
    composition,
    settings,
    appState,
    reports,
    plans,
    widgetWrites,
    time,
    openSyncModule,
  };
}

const pulls = (server: { calls: readonly string[] }) =>
  server.calls.filter((call) => call === 'sync.pull').length;

describe('the shell syncs in the background', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("doesn't make the launch wait for the Sync module", async () => {
    const { composition, reports, openSyncModule, server } = await app();
    const heard: Composition[] = [];
    reports.listen(composition, (opened) => heard.push(opened));

    await held(composition);

    // The composition is open and has heard the launch while Sync is not yet open.
    expect(heard).toHaveLength(1);
    expect(server.calls.filter((call) => call.startsWith('sync.'))).toEqual([]);

    openSyncModule();
    await settled();
    expect(pulls(server)).toBe(1);
    reports.stop();
  });

  it('starts a sync at the launch and at each return to the foreground', async () => {
    const { appState, reports, openSyncModule, server } = await app();
    openSyncModule();
    await settled();
    expect(pulls(server)).toBe(1);

    appState.change('background');
    await settled();
    expect(pulls(server)).toBe(1);
    appState.change('active');
    await settled();

    expect(pulls(server)).toBe(2);
    reports.stop();
  });

  it('reads the user state again in the same composition, reopens the settings and writes the Widget Snapshot after a sync changed the user state', async () => {
    const { changeElsewhere, composition, settings, widgetWrites, openSyncModule, reports } =
      await app();
    const first = await held(composition);
    await held(settings);
    expect(first.mix.state.kinds.correction).toBe(true);
    await changeElsewhere(
      { key: 'mix.corrections', value: false },
      { key: 'settings.theme', value: 'dark' },
    );

    openSyncModule();
    await settled();

    // The same composition read the change in place, so every handle taken before stays live.
    expect(await held(composition)).toBe(first);
    expect(first.mix.state.kinds.correction).toBe(false);
    expect((await held(settings)).current.theme).toBe('dark');
    expect(widgetWrites).toEqual([first.widget]);
    reports.stop();
  });

  it('keeps the Game in play through a sync that changed the user state, in the same composition', async () => {
    const { changeElsewhere, composition, openSyncModule, reports } = await app();
    const first = await held(composition);
    const offer = first.game.state.modes.find((mode) => 'canStart' in mode && mode.canStart);
    if (offer === undefined) throw new Error('No Game Mode can start.');
    await first.game.start(offer.modeId);
    const game = first.game.state.current;
    expect(game).toBeDefined();
    await changeElsewhere({ key: 'mix.corrections', value: false });

    openSyncModule();
    await settled();

    expect(await held(composition)).toBe(first);
    expect(first.game.state.current).toBe(game);
    expect(first.mix.state.kinds.correction).toBe(false);

    first.game.leave();
    await settled();

    expect(await held(composition)).toBe(first);
    expect(first.game.state.current).toBeUndefined();
    reports.stop();
  });

  it('keeps the open onboarding open through a sync that changed the user state, in the same composition', async () => {
    const { changeElsewhere, composition, openSyncModule, reports } = await app({
      onboarded: false,
    });
    const first = await held(composition);
    expect(first.onboarding.state.status).toBe('open');
    await changeElsewhere({ key: 'mix.corrections', value: false });

    openSyncModule();
    await settled();

    expect(await held(composition)).toBe(first);
    expect(first.onboarding.state.status).toBe('open');
    expect(first.mix.state.kinds.correction).toBe(false);

    await first.onboarding.finish();
    await settled();

    expect(await held(composition)).toBe(first);
    expect(first.onboarding.state.status).toBe('finished');
    reports.stop();
  });

  it('reads the sync into the composition a Patch reopened at the same moment', async () => {
    const { changeElsewhere, composition, openSyncModule, reports } = await app();
    const first = await held(composition);
    await changeElsewhere({ key: 'mix.corrections', value: false });

    // A Patch came: its reopen is in flight as the sync writes and tells of the change.
    const patched = composition.reopen();
    openSyncModule();
    await patched;
    await settled();

    const second = await held(composition);
    expect(second).not.toBe(first);
    expect(second.mix.state.kinds.correction).toBe(false);
    reports.stop();
  });

  it('reads a whole other user state in place at a first pull, as after a sign-in', async () => {
    const { changeElsewhere, composition, settings, openSyncModule, reports } = await app();
    const first = await held(composition);
    await held(settings);
    expect(first.favorites.has('w_1')).toBe(false);
    // The Account's records from its other devices, which this install has never had.
    await changeElsewhere(
      { key: 'mix.corrections', value: false },
      { key: 'mix.idioms', value: false },
      { key: 'settings.theme', value: 'dark' },
      { key: 'favorites.w_1', value: '2026-10-17T10:00:00.000Z' },
      { key: 'favorites.w_2', value: '2026-10-17T11:00:00.000Z' },
    );

    openSyncModule();
    await settled();

    expect(await held(composition)).toBe(first);
    expect(first.mix.state.kinds.correction).toBe(false);
    expect(first.mix.state.kinds.idiom).toBe(false);
    expect(first.favorites.has('w_1')).toBe(true);
    expect(first.favorites.has('w_2')).toBe(true);
    expect((await held(settings)).current.theme).toBe('dark');
    reports.stop();
  });

  it('leaves the composition as it is after a sync that changed nothing', async () => {
    const { composition, widgetWrites, openSyncModule, reports } = await app();
    const first = await held(composition);

    openSyncModule();
    await settled();

    expect(await held(composition)).toBe(first);
    expect(widgetWrites).toEqual([]);
    reports.stop();
  });

  it('logs a read that failed and reopens the composition in its place', async () => {
    const failure = new Error('refused');
    const composition = openOnce(
      () =>
        Promise.resolve({
          changedOutside: () => Promise.reject(failure),
        } as unknown as Composition),
      { onError: () => undefined },
    );
    await held(composition);
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const steps: string[] = [];

    await readAgainAfterSync({
      settings: {
        reopen: () => {
          steps.push('settings');
          return Promise.resolve();
        },
      },
      composition,
      reopen: () => {
        steps.push('reopen');
        return Promise.resolve();
      },
    })();

    expect(steps.sort()).toEqual(['reopen', 'settings']);
    expect(logged).toHaveBeenCalledWith(
      'Could not read the user state again after a sync',
      expect.objectContaining({ message: failure.message }),
    );
    logged.mockRestore();
  });

  it('reopens nothing when the composition read the change again', async () => {
    let reads = 0;
    const composition = openOnce(
      () =>
        Promise.resolve({
          changedOutside: () => {
            reads += 1;
            return Promise.resolve();
          },
        } as unknown as Composition),
      { onError: () => undefined },
    );
    await held(composition);
    let reopens = 0;

    await readAgainAfterSync({
      settings: { reopen: () => Promise.resolve() },
      composition,
      reopen: () => {
        reopens += 1;
        return Promise.resolve();
      },
    })();

    expect(reads).toBe(1);
    expect(reopens).toBe(0);
  });
});
