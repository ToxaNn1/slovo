import { describe, expect, it } from 'vitest';

import { FeatureSwitchesSchema } from '@slovo/contracts';

import {
  createAnalytics,
  createSettings,
  createVisit,
  evaluateSwitches,
  openComposition,
  readInstallId,
  type AnalyticsPort,
  type FeatureSwitch,
} from '../index';
import { type AnalyticsReader, type AnalyticsSwitches } from './analytics';
import { type RemoteRule } from '../edition/switch-evaluator';
import { createFakeNotificationScheduler, createMemoryContentPort } from '../testing';
import {
  analyticsInto,
  correction,
  fakeClock,
  idiom,
  readerFacts,
  seededRandom,
  settle,
  testEdition,
  type TestEditionOverrides,
  word,
} from '../test-support';
import { createMemoryUserStatePort, openUserState, type UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';

const SECOND = 1000;

const content = createMemoryContentPort({
  words: [word('w_one', { rarity: 4, categoryId: 'human-body' })],
  corrections: [correction('c_one', { categoryId: 'calques' })],
  idioms: [idiom('i_one')],
});

/** A port that keeps what reached it. */
function fakePort() {
  const events: unknown[][] = [];
  const readers: AnalyticsReader[] = [];
  let stops = 0;
  const port: AnalyticsPort = {
    // The onboarding, which opens on a fresh user state, has events of its own.
    track: (event, properties, reader) => {
      if (event.startsWith('onboarding')) return;
      events.push([event, properties]);
      readers.push(reader);
    },
    stop: () => void (stops += 1),
  };
  return { port, events, readers, stops: () => stops };
}

/** One app run with the Analytics port, its settings over the same user state. */
async function run({
  on = ['knowledge', 'analytics'],
  switches,
  edition: overrides = {},
}: {
  on?: readonly FeatureSwitch[];
  /** The test Edition's overrides beside its switches. */
  edition?: TestEditionOverrides;
  /** What the events say of the reader; the test device with no Rule unless given. */
  switches?: (userState: UserState) => Promise<AnalyticsSwitches>;
} = {}) {
  const fake = fakePort();
  const edition = testEdition({
    ...overrides,
    isFeatureEnabled: (feature) => on.includes(feature),
  });
  const userState = await openUserState({ port: createMemoryUserStatePort(new Map()) });
  const time = fakeClock('2026-10-31T09:00:00.000Z');
  const app = await openComposition({
    content,
    edition,
    userState,
    clock: time.clock,
    random: { next: () => 0.25 },
    analytics:
      switches === undefined
        ? analyticsInto(fake.port)
        : { port: fake.port, switches: await switches(userState) },
  });
  const settings = createSettings({
    userState,
    defaults: edition.userSettingDefaults,
    analytics: createAnalytics({ edition, userState, sink: analyticsInto(fake.port) }),
  });
  return { app, settings, time, ...fake };
}

const theWord = { entryKind: 'word', rarity: 4, categoryId: 'human-body' };

// Spec #1358 story 85; ADR 0068: the events reach the port with their properties.
describe('Analytics', () => {
  it('sends the marks, Favorites, Pronunciation and Word History with the Entry kind, rarity and Category', async () => {
    const { app, events } = await run();

    await app.knowledge.tap('w_one', 'known');
    await app.knowledge.tap('c_one', 'unknown');
    await app.favorites.add('i_one');
    await app.favorites.remove('i_one');
    await app.analytics.pronunciationPlayed('w_one');
    await app.analytics.wordHistoryOpened('w_one');
    await settle();

    expect(events).toEqual([
      ['known', theWord],
      ['unknown', { entryKind: 'correction', rarity: null, categoryId: 'calques' }],
      ['favoriteAdded', { entryKind: 'idiom', rarity: null, categoryId: null }],
      ['favoriteRemoved', { entryKind: 'idiom', rarity: null, categoryId: null }],
      ['pronunciationPlayed', { ...theWord, narratorVoice: 'anna' }],
      ['wordHistoryOpened', theWord],
    ]);
  });

  it('sends Seen once a card has been on screen, with what the Entry is', async () => {
    const { app, time, events } = await run();

    await app.feed.show(0);
    time.advance(2 * SECOND);
    await app.feed.show(undefined);
    await settle();

    expect(events).toHaveLength(1);
    expect([
      ['seen', theWord],
      ['seen', { entryKind: 'correction', rarity: null, categoryId: 'calques' }],
      ['seen', { entryKind: 'idiom', rarity: null, categoryId: null }],
    ]).toContainEqual(events[0]);
  });

  it('sends each Pronunciation with the Narrator Voice that spoke: the chosen one, the default with narratorVoice off', async () => {
    const anna = { id: 'anna', name: 'Anna', description: 'Female · calm' };
    const voices = [anna, { id: 'oleh', name: 'Oleh', description: 'Male · warm' }];
    const narratorVoices = {
      narratorVoices: voices,
      narratorVoiceOf: (chosen: string | undefined) =>
        voices.find(({ id }) => id === chosen) ?? anna,
    };
    const chosen = await run({
      on: ['knowledge', 'analytics', 'pronunciation', 'narratorVoice'],
      edition: narratorVoices,
    });
    const unswitched = await run({ edition: narratorVoices });

    for (const { app, settings } of [chosen, unswitched]) {
      await settings.update({ narratorVoice: 'oleh' });
      await app.analytics.pronunciationPlayed('w_one');
    }

    expect(chosen.events.filter(([event]) => event === 'pronunciationPlayed')).toEqual([
      ['pronunciationPlayed', { ...theWord, narratorVoice: 'oleh' }],
    ]);
    expect(unswitched.events.filter(([event]) => event === 'pronunciationPlayed')).toEqual([
      ['pronunciationPlayed', { ...theWord, narratorVoice: 'anna' }],
    ]);
  });

  it('sends a changed Notification time with its hour alone, and nothing while sharing is off', async () => {
    const { app, settings, events } = await run();

    await app.notifications.keepTime('word', '07:45');
    await app.notifications.keepTime('reminder', '21:05');
    await app.notifications.keepTime('reminder', '21:05');
    await settings.update({ shareCounters: false });
    await app.notifications.keepTime('word', '08:15');

    expect(events.filter(([event]) => event === 'settingChanged')).toEqual([
      ['settingChanged', { setting: 'notificationTime.word', value: 7 }],
      ['settingChanged', { setting: 'notificationTime.reminder', value: 21 }],
    ]);
  });

  it('sends a screen viewed and a setting changed', async () => {
    const { app, settings, events } = await run();

    await app.analytics.screenViewed('settings');
    await settings.update({ theme: 'dark' });

    expect(events).toEqual([
      ['screenViewed', { screen: 'settings' }],
      ['settingChanged', { setting: 'theme', value: 'dark' }],
    ]);
  });

  it('sends a setting changed only for a value that changed', async () => {
    const { settings, events } = await run();
    const { theme } = await settings.read();

    await settings.update({ theme });
    await settings.update({ theme: 'dark', vibration: (await settings.read()).vibration });
    await settings.update({ theme: 'dark' });

    expect(events).toEqual([['settingChanged', { setting: 'theme', value: 'dark' }]]);
  });

  it('sends each notification opened with its kind, and nothing while sharing is off', async () => {
    const { app, settings, events } = await run();

    await app.analytics.notificationOpened('word');
    await app.analytics.notificationOpened('evening');
    await settings.update({ shareCounters: false });
    await app.analytics.notificationOpened('farewell');

    expect(events).toEqual([
      ['notificationOpened', { kind: 'word' }],
      ['notificationOpened', { kind: 'evening' }],
    ]);
  });

  it('sends «Без лічильників» turned on and off as a setting changed, and nothing while sharing is off', async () => {
    const { settings, events } = await run();

    await settings.update({ noCounters: true });
    await settings.update({ noCounters: false });
    await settings.update({ shareCounters: false });
    await settings.update({ noCounters: true });

    expect(events).toEqual([
      ['settingChanged', { setting: 'noCounters', value: true }],
      ['settingChanged', { setting: 'noCounters', value: false }],
    ]);
  });

  it('sends nothing once sharing is off, the change that turns it off included, and stops the port', async () => {
    const { app, settings, events, stops } = await run();

    await settings.update({ shareCounters: false });
    await app.knowledge.tap('w_one', 'known');
    await app.favorites.add('w_one');
    await app.analytics.screenViewed('feed');
    await settle();

    expect(events).toEqual([]);
    expect(stops()).toBe(1);
  });

  it('tracks and stops without a fault when the app has no Analytics port', async () => {
    const edition = testEdition({ isFeatureEnabled: (feature) => feature === 'analytics' });
    const userState = await openUserState({ port: createMemoryUserStatePort(new Map()) });
    const analytics = createAnalytics({ edition, userState });

    await expect(analytics.track('screenViewed', { screen: 'feed' })).resolves.toBeUndefined();
    expect(() => {
      analytics.stop();
    }).not.toThrow();
  });

  it('sends nothing while the Edition switches Analytics off', async () => {
    const { app, events } = await run({ on: ['knowledge'] });

    await app.knowledge.tap('w_one', 'known');
    await app.analytics.screenViewed('feed');
    await settle();

    expect(events).toEqual([]);
  });
});

const everyFeatureOn = FeatureSwitchesSchema.parse(
  Object.fromEntries(FeatureSwitchesSchema.keyof().options.map((feature) => [feature, 'on'])),
);

const rule = (changes: Partial<RemoteRule> & Pick<RemoteRule, 'feature'>): RemoteRule => ({
  id: `${changes.feature}-rule`,
  verdict: 'on',
  targets: {},
  ...changes,
});

/** The verdicts of `rules` for an Install id, at a frozen moment. */
const verdictsFor = (rules: readonly RemoteRule[], installId: string) =>
  evaluateSwitches({
    rules,
    states: everyFeatureOn,
    facts: {
      ...readerFacts(),
      installId,
      clock: fakeClock('2026-11-08T12:00:00.000Z').clock,
      clockOffsetMs: 0,
    },
  });

/** The device's own Install id, made from a seeded random, and the verdicts of `rules` for it. */
const switchesOf =
  (rules: readonly RemoteRule[]) =>
  async (userState: UserState): Promise<AnalyticsSwitches> => {
    const installId = await readInstallId({ userState, random: seededRandom(11) });
    return { installId, verdicts: verdictsFor(rules, installId) };
  };

// Spec #1709 stories 29, 37, 38; ADR 0068, 0089: who an event comes from.
describe('Analytics distinct id and Variants', () => {
  const abTest = rule({ feature: 'gameTimed', verdict: { variants: ['a', 'b'] } });

  it('sends every event with the Install id as distinct id and the Variant of each A/B switch on', async () => {
    let installId = '';
    const { app, readers } = await run({
      switches: async (userState) => {
        const switches = await switchesOf([abTest])(userState);
        installId = switches.installId;
        return switches;
      },
    });

    await app.knowledge.tap('w_one', 'known');
    await app.analytics.screenViewed('feed');
    await settle();

    const verdict = verdictsFor([abTest], installId).gameTimed;
    const variant = verdict.on ? verdict.variant : undefined;
    expect(['a', 'b']).toContain(variant);
    expect(readers).toHaveLength(2);
    expect(readers).toEqual([
      {
        distinctId: installId,
        edition: 'test',
        signedIn: false,
        variants: { variant_gameTimed: variant },
      },
      {
        distinctId: installId,
        edition: 'test',
        signedIn: false,
        variants: { variant_gameTimed: variant },
      },
    ]);
  });

  it('sends nothing with Analytics off, while the Install id still picks the rollout share', async () => {
    const rollout = rule({
      id: 'rollout',
      feature: 'tips',
      verdict: 'off',
      targets: { share: 50 },
    });
    let switches: AnalyticsSwitches | undefined;
    const { app, settings, events, readers } = await run({
      switches: async (userState) => {
        switches = await switchesOf([abTest, rollout])(userState);
        return switches;
      },
    });
    await settings.update({ shareCounters: false });
    await app.knowledge.tap('w_one', 'known');
    await app.analytics.screenViewed('feed');
    await settle();

    const off = await run({ on: ['knowledge'], switches: switchesOf([abTest]) });
    await off.app.analytics.screenViewed('feed');
    await settle();

    expect([events, readers, off.events, off.readers]).toEqual([[], [], [], []]);
    expect(switches?.verdicts.tips).toEqual(verdictsFor([rollout], switches?.installId ?? '').tips);
  });

  it('adds no property for a switch without Variants and the same Variant to each event of one Install id', async () => {
    const plain = rule({ feature: 'tips' });
    const { app, readers } = await run({ switches: switchesOf([plain, abTest]) });

    await app.analytics.screenViewed('feed');
    await app.analytics.screenViewed('settings');
    await app.knowledge.tap('w_one', 'known');
    await settle();

    expect(readers).toHaveLength(3);
    expect(readers.map(({ variants }) => Object.keys(variants))).toEqual([
      ['variant_gameTimed'],
      ['variant_gameTimed'],
      ['variant_gameTimed'],
    ]);
    expect(new Set(readers.map(({ variants }) => variants.variant_gameTimed)).size).toBe(1);
  });
});

// Spec #1709, ticket #1727: the events the admin's Аналітика reads, each behind its own Feature Switch.
describe('Analytics for the admin', () => {
  const eventSwitches = [
    'analyticsSessions',
    'analyticsFeatureUsed',
    'analyticsSearchNoResult',
    'analyticsNotificationPermission',
    'analyticsNps',
    'analyticsGames',
    'analyticsTaps',
    'analyticsPickAnswers',
  ] as const satisfies readonly FeatureSwitch[];

  /** A pick Round answered: its option keys and nothing of the reader. */
  const pick = {
    mode: 'guess-word',
    entryId: 'w_a',
    options: ['w_b', 'w_a', 'w_c', 'w_d'],
    chosen: 'w_c',
    right: false,
  };

  async function runWith(on: readonly FeatureSwitch[]) {
    const fake = fakePort();
    const edition = testEdition({ isFeatureEnabled: (feature) => on.includes(feature) });
    const userState = await openUserState({ port: createMemoryUserStatePort(new Map()) });
    const time = fakeClock('2026-10-31T09:00:00.000Z');
    const visit = createVisit();
    const reopen = () =>
      openComposition({
        content,
        edition,
        userState,
        clock: time.clock,
        random: { next: () => 0.25 },
        analytics: analyticsInto(fake.port),
        visit,
      });
    const app = await openComposition({
      content,
      edition,
      userState,
      clock: time.clock,
      random: { next: () => 0.25 },
      analytics: analyticsInto(fake.port),
      visit,
      scheduling: {
        scheduler: createFakeNotificationScheduler({ permission: 'not-asked', answer: 'denied' }),
        ellipsis: '…',
        titles: ['{word}'],
        farewell: 'Пауза',
        streakWarning: 'Серія',
        goalNotMet: 'Ціль',
        noWordToday: 'Ще без слова',
      },
    });
    const analytics = createAnalytics({ edition, userState, sink: analyticsInto(fake.port) });
    return { app, analytics, time, reopen, ...fake };
  }

  /** Every new event, through the seams the app uses. */
  async function sendEach({ app, analytics, time }: Awaited<ReturnType<typeof runWith>>) {
    await app.analytics.sessionStarted();
    time.advance(90 * SECOND);
    await app.analytics.sessionEnded();
    await app.analytics.screenViewed('/search');
    await app.search.search('ябз');
    await app.notifications.askPermission();
    await analytics.track('npsAnswered', { score: 9 });
    await analytics.track('gameStarted', { mode: 'guessWord' });
    await analytics.track('pickAnswered', pick);
    await app.analytics.controlTapped('/games', 'game-mode-guessWord');
    await settle();
  }

  it('sends each event with its Feature Switch on, with counts and labels only', async () => {
    const running = await runWith(['analytics', 'search', ...eventSwitches]);
    await sendEach(running);

    expect(running.events).toEqual([
      ['sessionStarted', {}],
      ['sessionEnded', { durationSeconds: 90 }],
      ['screenViewed', { screen: '/search' }],
      ['featureUsed', { feature: 'search' }],
      ['searchNoResult', { queryLength: 3 }],
      ['notificationPermissionAnswered', { granted: false }],
      ['npsAnswered', { score: 9 }],
      ['gameStarted', { mode: 'guessWord' }],
      ['pickAnswered', pick],
      ['controlTapped', { screen: '/games', control: 'game-mode-guessWord' }],
    ]);
    for (const reader of running.readers) expect(reader.edition).toBe('test');
  });

  it('sends none of them while its Feature Switch is off', async () => {
    const running = await runWith(['analytics', 'search']);
    await sendEach(running);

    expect(running.events).toEqual([['screenViewed', { screen: '/search' }]]);
  });

  it('sends no featureUsed for a screen of no Feature Switch', async () => {
    const running = await runWith(['analytics', ...eventSwitches]);
    await running.app.analytics.screenViewed('/entry/[entryId]');
    await settle();

    expect(running.events).toEqual([['screenViewed', { screen: '/entry/[entryId]' }]]);
  });

  it('sends no tap of a control whose id is not a plain name: no digits, ids, text or spaces', async () => {
    const running = await runWith(['analytics', ...eventSwitches]);
    for (const control of [
      'open-w_zhaha',
      'words-of-the-day-row-2026-11-28',
      'Зберегти слово',
      'save word',
      '',
      `a${'-b'.repeat(30)}`,
    ])
      await running.app.analytics.controlTapped('/feed', control);
    await running.app.analytics.controlTapped('/feed', 'feed-search');
    await settle();

    expect(running.events).toEqual([
      ['controlTapped', { screen: '/feed', control: 'feed-search' }],
    ]);
  });

  it('ends a Visit begun before the composition reopened', async () => {
    const running = await runWith(['analytics', ...eventSwitches]);
    await running.app.analytics.sessionStarted();
    running.time.advance(90 * SECOND);
    const reopened = await running.reopen();
    await reopened.analytics.sessionEnded();
    await settle();

    expect(running.events).toEqual([
      ['sessionStarted', {}],
      ['sessionEnded', { durationSeconds: 90 }],
    ]);
  });
});

// Ticket #2489: how the app was opened, once per Visit, by its entry point only.
describe('Analytics of how the app was opened', () => {
  async function opening(on: readonly FeatureSwitch[] = ['analytics', 'analyticsAppOpened']) {
    const fake = fakePort();
    const edition = testEdition({ isFeatureEnabled: (feature) => on.includes(feature) });
    const userState = await openUserState({ port: createMemoryUserStatePort(new Map()) });
    const time = fakeClock('2026-10-31T09:00:00.000Z');
    const visit = createVisit();
    const open = () =>
      openComposition({
        content,
        edition,
        userState,
        clock: time.clock,
        random: { next: () => 0.25 },
        analytics: analyticsInto(fake.port),
        visit,
      });
    const app = await open();
    const settings = createSettings({
      userState,
      defaults: edition.userSettingDefaults,
      analytics: createAnalytics({ edition, userState, sink: analyticsInto(fake.port) }),
    });
    const openings = () => fake.events.filter(([event]) => event === 'appOpened');
    return { app, open, settings, time, openings };
  }

  it('sends an opening from the icon once the Visit runs with no opening from outside', async () => {
    const { app, time, openings } = await opening();
    await app.analytics.sessionStarted();
    await app.analytics.screenViewed('/feed');
    expect(openings()).toEqual([]);

    time.advance(30 * SECOND);
    await app.analytics.screenViewed('/feed');
    await app.analytics.sessionEnded();

    expect(openings()).toEqual([['appOpened', { entryPoint: 'icon' }]]);
  });

  it('sends an opening from the icon at the end of a Visit no screen followed', async () => {
    const { app, time, openings } = await opening();
    await app.analytics.sessionStarted();
    time.advance(2 * SECOND);
    await app.analytics.sessionEnded();

    expect(openings()).toEqual([['appOpened', { entryPoint: 'icon' }]]);
  });

  it('sends an opening from the widget, a notification or a Collection Link, and nothing else of it', async () => {
    const widget = await opening();
    await widget.app.analytics.sessionStarted();
    widget.time.advance(SECOND);
    await widget.app.widget.opened('w_one');

    const notification = await opening();
    await notification.app.analytics.sessionStarted();
    await notification.app.openedFromNotification('w_one');

    const link = await opening();
    await link.app.analytics.sessionStarted();
    await link.app.collectionLinkCopy.preview('AbCdEfGhJk');

    expect([widget, notification, link].map(({ openings }) => openings())).toEqual([
      [['appOpened', { entryPoint: 'widget' }]],
      [['appOpened', { entryPoint: 'notification' }]],
      [['appOpened', { entryPoint: 'collectionLink' }]],
    ]);
  });

  it('names the Visit by an opening from outside that came just before the Visit began', async () => {
    const { app, openings } = await opening();
    await app.openedFromNotification('w_one');
    await app.analytics.sessionStarted();

    expect(openings()).toEqual([['appOpened', { entryPoint: 'notification' }]]);
  });

  it('sends one opening per Visit: an opening from outside later in the Visit is none, a new Visit is one', async () => {
    const { app, open, time, openings } = await opening();
    await app.analytics.sessionStarted();
    time.advance(60 * SECOND);
    await app.openedFromNotification('w_one');
    await app.widget.opened('w_one');
    const reopened = await open();
    await reopened.analytics.sessionEnded();
    time.advance(3600 * SECOND);
    await reopened.analytics.sessionStarted();
    await reopened.widget.opened('w_one');
    await reopened.analytics.sessionEnded();

    expect(openings()).toEqual([
      ['appOpened', { entryPoint: 'icon' }],
      ['appOpened', { entryPoint: 'widget' }],
    ]);
  });

  it('sends no opening while its Feature Switch is off or statistics are not shared', async () => {
    const switchedOff = await opening(['analytics']);
    const notShared = await opening();
    await notShared.settings.update({ shareCounters: false });
    for (const { app } of [switchedOff, notShared]) {
      await app.analytics.sessionStarted();
      await app.widget.opened('w_one');
      await app.analytics.sessionEnded();
    }

    expect([...switchedOff.openings(), ...notShared.openings()]).toEqual([]);
  });
});

// Spec #2447 stories 28, 30; ADR 0225: every event says whether the reader is signed in.
describe('Analytics signed-in flag', () => {
  /** One app run whose reader signs in and out as `account.signedIn` says. */
  async function runSignedIn(shareCounters = true) {
    const fake = fakePort();
    const account = { signedIn: false };
    const edition = testEdition({
      isFeatureEnabled: (f) => ['knowledge', 'analytics'].includes(f),
    });
    const userState = await openUserState({ port: createMemoryUserStatePort(new Map()) });
    if (!shareCounters) await userState.write(userStateRecords.shareCounters.change(false));
    const app = await openComposition({
      content,
      edition,
      userState,
      clock: fakeClock('2026-12-05T09:00:00.000Z').clock,
      random: { next: () => 0.25 },
      analytics: analyticsInto(fake.port),
      signedIn: () => account.signedIn,
    });
    return { app, account, ...fake };
  }

  it('says signedIn on every event, following a sign-in and a sign-out at once', async () => {
    const { app, account, events, readers } = await runSignedIn();

    await app.knowledge.tap('w_one', 'known');
    account.signedIn = true;
    await app.analytics.screenViewed('/feed');
    await app.knowledge.tap('c_one', 'unknown');
    account.signedIn = false;
    await app.analytics.screenViewed('/settings');
    await settle();

    expect(events.map(([event]) => event)).toEqual([
      'known',
      'screenViewed',
      'unknown',
      'screenViewed',
    ]);
    expect(readers.map((reader) => reader.signedIn)).toEqual([false, true, true, false]);
  });

  it('says signedIn beside the Edition and leaves the event properties as they are', async () => {
    const { app, account, events, readers } = await runSignedIn();
    account.signedIn = true;

    await app.analytics.screenViewed('/feed');
    await settle();

    expect(events).toEqual([['screenViewed', { screen: '/feed' }]]);
    expect(readers[0]).toMatchObject({ edition: 'test', signedIn: true });
  });

  it('sends nothing, signed in or not, while the reader does not share anonymous statistics', async () => {
    const { app, account, events } = await runSignedIn(false);

    await app.analytics.screenViewed('/feed');
    account.signedIn = true;
    await app.analytics.screenViewed('/feed');
    await settle();

    expect(events).toEqual([]);
  });

  it('says signedIn false where the app has no Account', async () => {
    const fake = fakePort();
    const edition = testEdition({ isFeatureEnabled: (f) => f === 'analytics' });
    const userState = await openUserState({ port: createMemoryUserStatePort(new Map()) });
    const analytics = createAnalytics({ edition, userState, sink: analyticsInto(fake.port) });

    await analytics.track('screenViewed', { screen: '/feed' });

    expect(fake.readers.map((reader) => reader.signedIn)).toEqual([false]);
  });
});
