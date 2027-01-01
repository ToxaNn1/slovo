import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Word } from '@slovo/contracts';
import {
  createSettings,
  openComposition,
  statisticsConsentFor,
  type Composition,
  type Edition,
  type StatisticsConsent,
} from '@slovo/core';
import { createMemoryContentPort, seedUserState, loadEdition } from '@slovo/core/testing';
import * as Speech from 'expo-speech';
import { Dimensions } from 'react-native';
import { renderApp } from '../shell/test-app';
import { act, fireEvent, screen, within } from 'expo-router/testing-library';

import { opened, switchedTo, testShell } from '../shell/test-support';
import { activeEditionFiles, editionStrings } from '../edition/edition';
import { Onboarding } from './onboarding';
import WidgetsScreen from '../app/settings/widgets';

const { onboarding: strings } = editionStrings;

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { edition: { wordOfTheDayFontFamily: 'Unbounded' } } } },
}));

// The installed binary has the time picker; a plain view stands in for its native one.
jest.mock('../device/device-native-modules', () => ({
  nativeModules: {
    has: () => true,
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    load: () => (require('react-native') as typeof import('react-native')).View,
  },
}));
// The device's clock reads 20:35, as on the app pass.
jest.mock('../device/device-clock', () => ({
  deviceClock: { now: () => new Date(2026, 10, 27, 20, 35), timeZone: () => 'Europe/Kyiv' },
}));

/** The platform the app runs on, an iPhone unless a test turns it. */
let mockPlatform: 'ios' | 'android' = 'ios';
jest.mock('../device/device-platform', () => ({
  get devicePlatform() {
    return mockPlatform;
  },
}));

const clock = { now: () => new Date('2026-10-28T09:00:00Z'), timeZone: () => 'Europe/Kyiv' };

function word(id: string, lemma: string): Word {
  return {
    kind: 'word',
    id,
    lemma,
    stress: [1],
    partOfSpeech: 'adjective',
    primaryDefinition: `Значення слова ${lemma}.`,
    extraDefinitions: [],
    examples: [],
    synonyms: [],
    antonyms: [],
    registers: [],
    categoryId: 'emotions-character',
    rarity: 3,
    sources: [{ title: 'Словник' }],
    correctionIds: [],
    outOfGame: false,
    retired: false,
  };
}

let composition: Composition;
let readerState: Awaited<ReturnType<typeof seedUserState>>;

/** Draws the onboarding of a new reader over the Edition given, on 2026-10-28 in Kyiv, with the phone's Statistics consent. */
async function renderOnboarding(
  shipped: Edition = loadEdition(activeEditionFiles.config),
  consent?: StatisticsConsent,
  homeScreenWidgets = false,
) {
  const userState = await seedUserState({}, { clock });
  readerState = userState;
  composition = await openComposition({
    content: createMemoryContentPort({
      categories: [
        { id: 'emotions-character', displayName: 'Емоції', description: 'Емоції.', tone: 'loud' },
      ],
      words: Array.from({ length: 8 }, (_, index) =>
        word(`w_${String(index)}`, `слово${String(index)}`),
      ),
    }),
    edition: shipped,
    userState,
    clock,
    random: { next: () => 0 },
    consent,
    homeScreenWidgets,
  });
  const shell = testShell({
    userState: opened(userState),
    remoteSwitches: switchedTo(shipped),
    composition: opened(composition),
  });
  await renderApp({ index: Onboarding, 'settings/widgets': WidgetsScreen }, { shell });
  await settle();
}

async function settle(action: () => unknown = () => undefined) {
  await act(async () => {
    await action();
    await jest.runAllTimersAsync();
  });
  // The first Word's red gives way, and lets VoiceOver reach the step, only
  // once Reduce Motion has answered, which is after the first pass.
  await act(() => jest.runAllTimersAsync());
}

const press = (testID: string) => settle(() => fireEvent.press(screen.getByTestId(testID)));

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
  mockPlatform = 'ios';
});

// Spec #1358, ticket #1379: the onboarding of 1.0.
describe('the onboarding', () => {
  it('names Google Play, not the App Store, among the sources on Android, under the same answer id', async () => {
    mockPlatform = 'android';
    await renderOnboarding();
    await press('onboarding-start');
    for (const step of ['next', 'next', 'next', 'later', 'later'])
      await press(`onboarding-${step}`);

    expect(screen.getByText(strings.source.title)).toBeTruthy();
    expect(screen.getByTestId('onboarding-answer-app-store').props['accessibilityLabel']).toBe(
      'Google Play',
    );
    expect(screen.queryByText('З App Store')).toBeNull();
  });

  it('draws the sources at one size on a short window, where they go two to a row', async () => {
    const window = Dimensions.get('window');
    try {
      Dimensions.set({ window: { ...window, width: 375, height: 667 } });
      await renderOnboarding();
      await press('onboarding-start');
      for (const step of ['next', 'next', 'next', 'later', 'later'])
        await press(`onboarding-${step}`);

      // Each one measures all eight, so each is drawn at the size of the widest.
      const measured = screen.getAllByTestId(/^onboarding-answer-.*-label-words$/, {
        includeHiddenElements: true,
      });
      expect(measured).toHaveLength(8);
      for (const words of measured) {
        expect(words).toHaveTextContent(/TikTok/);
        expect(words).toHaveTextContent(/З App Store/);
      }
    } finally {
      await act(() => {
        Dimensions.set({ window });
      });
    }
  });

  it('goes from the welcome to the first Word, «ГОЛОС», «ГРАЙ!», «Рівень», «Навіщо», «Звідки?», the Daily Goal and «Коли нагадати?», then the Feed', async () => {
    await renderOnboarding();
    expect(screen.getByText(strings.welcome.title)).toBeTruthy();

    await press('onboarding-start');
    expect(screen.getByText(strings.firstWord.title)).toBeTruthy();
    const { state } = composition.onboarding;
    if (state.status !== 'open' || state.step.kind !== 'firstWord')
      throw new Error('No first Word');
    const firstWord = state.step;
    expect(screen.getAllByText(firstWord.word.primaryDefinition).length).toBeGreaterThan(0);
    // The sample card is the Feed's tabbed card in its fixed frame.
    expect(screen.getByTestId('word-tab-panel')).toBeTruthy();

    await press('onboarding-next');
    expect(screen.getByText(strings.voiceStep.title)).toBeTruthy();

    await press('onboarding-next');
    expect(screen.getByText(strings.playStep.title)).toBeTruthy();

    await press('onboarding-next');
    expect(screen.getByText(strings.level.title)).toBeTruthy();
    // #2215: the options and «Пізніше» sit in the pinned footer, as every step's buttons do.
    const footer = within(screen.getByTestId('onboarding-footer'));
    expect(footer.getByRole('button', { name: 'Мовний гурман' })).toBeTruthy();
    expect(footer.getByTestId('onboarding-later')).toBeTruthy();
    await press('onboarding-answer-good');
    // «Рівень» sets no Rarity Range.
    expect(composition.rarityRange.state).toEqual({ from: 1, to: 5 });

    expect(screen.getByText(strings.why.title)).toBeTruthy();
    expect(
      within(screen.getByTestId('onboarding-footer')).getByTestId('onboarding-later'),
    ).toBeTruthy();
    // «Пізніше» goes on and keeps the Mix kind weights.
    const weights = composition.mix.state;
    await press('onboarding-later');
    expect(composition.mix.state).toBe(weights);

    // #2495: «Звідки ти знаєш про SLOVO?» with the eight options in the approved order, skippable.
    expect(screen.getByText('Звідки ти знаєш про SLOVO?')).toBeTruthy();
    const sources = [
      'Instagram',
      'TikTok',
      'Threads',
      'YouTube',
      'Telegram',
      'Від друзів',
      'З App Store',
      'Інше',
    ];
    const labels = within(screen.getByTestId('onboarding-footer'))
      .getAllByRole('button')
      .map(({ props }) => String(props['accessibilityLabel']));
    expect(labels.filter((label) => sources.includes(label))).toEqual(sources);
    await press('onboarding-later');
    expect(composition.mix.state).toBe(weights);

    expect(screen.getByText(strings.dailyGoal.title)).toBeTruthy();
    const goal = (xp: number) =>
      screen.getByRole('button', { name: `${String(xp)} ${strings.dailyGoal.unit}` }).props;
    expect(goal(10)).toMatchObject({ accessibilityState: { selected: true } });
    await press('onboarding-daily-goal-25');
    expect(goal(25)).toMatchObject({ accessibilityState: { selected: true } });
    expect(goal(10)).toMatchObject({ accessibilityState: { selected: false } });
    await press('onboarding-done');

    expect(composition.xpLog.state.dailyGoal?.goal).toBe(25);
    expect(screen.getByText('ДЗИНЬ!')).toBeTruthy();
    expect(screen.getByText('Коли нагадати про слово?')).toBeTruthy();
    expect(screen.getByTestId('onboarding-time-word')).toHaveTextContent(/Слово дня.*9:00/);
    expect(screen.getByRole('switch', { name: 'Вечірнє нагадування' })).toBeChecked();
    expect(screen.getByTestId('onboarding-time-reminder')).toHaveTextContent(/Час увечері.*20:30/);
    expect(screen.getByRole('button', { name: 'Без нагадувань' })).toBeTruthy();
    await press('onboarding-time-done');

    expect(composition.notifications.state.times).toEqual({
      kind: 'on',
      word: '09:00',
      reminder: '20:30',
    });
    expect(composition.onboarding.state).toEqual({ status: 'finished', finishedAt: clock.now() });
    expect(screen.queryByTestId('onboarding-daily-goal')).toBeNull();
  });

  it('opens the Rarity Test with «Не знаю» in the «Рівень» frame, and its result goes on to «Навіщо»', async () => {
    await renderOnboarding();
    await press('onboarding-start');
    await press('onboarding-next');
    await press('onboarding-next');
    await press('onboarding-next');
    await press('onboarding-answer-dont-know');

    expect(screen.getByText(strings.level.shout)).toBeTruthy();
    while (screen.queryByTestId('onboarding-rarity-question') !== null) {
      await press('onboarding-rarity-known');
    }
    // One button goes on: no «ГОТОВО» and no test again, as from Settings.
    expect(await screen.findByText(/^(\d+) з \1 слів знайомі\./)).toBeTruthy();
    expect(screen.queryByText(editionStrings.rarityTest.again)).toBeNull();
    expect(screen.queryByText(editionStrings.rarityTest.done)).toBeNull();
    await press('onboarding-rarity-next');

    // The rarest Word asked about is of rarity 3, and the reader knows it.
    expect(composition.rarityRange.state).toEqual({ from: 1, to: 3 });
    expect(screen.getByText(strings.why.title)).toBeTruthy();
  });

  it('poses the Mascot per step as the design does, with no line, and none with its Feature Switch off', async () => {
    const shipped = loadEdition(activeEditionFiles.config);
    await renderOnboarding();
    for (const line of Object.values(shipped.mascot)) {
      expect(screen.getByTestId('mascot-shouts')).not.toHaveTextContent(line);
    }
    await press('onboarding-start');
    // The first Word's bare red band shows no Mascot (owner, 15.12).
    expect(screen.queryByTestId('mascot-shouts')).toBeNull();
    expect(screen.queryByTestId('mascot-happy')).toBeNull();

    await renderOnboarding({
      ...shipped,
      isFeatureEnabled: (feature) => feature !== 'mascot' && shipped.isFeatureEnabled(feature),
    });
    expect(screen.queryByTestId('mascot-shouts')).toBeNull();
  });

  // Item 268: «Пропустити» skips one step, so the Daily Goal and the reminder still come.
  it('goes on to the next step on «Пропустити», and offers no «До слів» on the welcome', async () => {
    await renderOnboarding();
    expect(screen.queryByTestId('onboarding-exit')).toBeNull();

    await press('onboarding-skip');
    expect(screen.getByText(strings.firstWord.title)).toBeTruthy();
    await press('onboarding-skip');
    expect(screen.getByText(strings.voiceStep.title)).toBeTruthy();
    await press('onboarding-skip');
    expect(screen.getByText(strings.playStep.title)).toBeTruthy();
    await press('onboarding-skip');
    expect(screen.getByText(strings.level.title)).toBeTruthy();
    await press('onboarding-skip');
    expect(screen.getByText(strings.why.title)).toBeTruthy();
    await press('onboarding-skip');
    expect(screen.getByText(strings.source.title)).toBeTruthy();
    await press('onboarding-skip');
    expect(screen.getByText(strings.dailyGoal.title)).toBeTruthy();
    expect(composition.onboarding.state.status).toBe('open');
  });

  it('ends at once on «До слів» from a step after the welcome, setting no Daily Goal', async () => {
    await renderOnboarding();
    await press('onboarding-start');
    await press('onboarding-next');
    expect(
      within(screen.getByTestId('onboarding-voice')).getByRole('button', {
        name: strings.exit,
      }),
    ).toBeTruthy();

    await press('onboarding-exit');

    expect(screen.queryByTestId('onboarding-voice')).toBeNull();
    expect(composition.onboarding.state).toEqual({ status: 'finished', finishedAt: clock.now() });
    expect(composition.xpLog.state.dailyGoal).toBeNull();
  });

  it('ends on «Пропустити» on the last step, «Коли нагадати?», which offers no «До слів»', async () => {
    await renderOnboarding();
    for (let step = 0; step < 8; step += 1) await press('onboarding-skip');
    expect(screen.getByTestId('onboarding-notification-time')).toBeTruthy();
    expect(screen.queryByTestId('onboarding-exit')).toBeNull();

    await press('onboarding-skip');

    expect(screen.queryByTestId('onboarding-notification-time')).toBeNull();
    expect(composition.onboarding.state).toEqual({ status: 'finished', finishedAt: clock.now() });
    expect(composition.xpLog.state.dailyGoal).toBeNull();
  });

  // Spec #1553, ticket #1558: «ГРАЙ!» shows the Games after the first Word.
  it('shows «ГРАЙ!» after «ГОЛОС» with the happy Mascot, and «Далі» goes on to «Рівень»', async () => {
    await renderOnboarding();
    await press('onboarding-start');
    await press('onboarding-next');
    await press('onboarding-next');

    const play = within(screen.getByTestId('onboarding-play'));
    expect(play.getByText(strings.playStep.shout)).toBeTruthy();
    expect(play.getByRole('header', { name: strings.playStep.title })).toBeTruthy();
    expect(play.getByText(strings.playStep.subtitle)).toBeTruthy();
    expect(screen.getByTestId('mascot-happy')).toBeTruthy();
    expect(screen.getByTestId('onboarding-skip')).toBeTruthy();

    await press('onboarding-next');
    expect(screen.getByText(strings.level.title)).toBeTruthy();
  });

  it('goes from the first Word straight to «Рівень» with the Game and the Narrator Voice off', async () => {
    // Through the Edition's own switches, so `playStep` and `voiceStep` go off with what they depend on.
    const { featureSwitches, ...rest } = activeEditionFiles.config as {
      featureSwitches: Record<string, string>;
    };
    await renderOnboarding(
      loadEdition({
        ...rest,
        featureSwitches: { ...featureSwitches, game: 'off', narratorVoice: 'off' },
      }),
    );
    await press('onboarding-start');
    await press('onboarding-next');

    expect(screen.queryByTestId('onboarding-voice')).toBeNull();
    expect(screen.queryByTestId('onboarding-play')).toBeNull();
    expect(screen.getByText(strings.level.title)).toBeTruthy();
  });

  // «ГОЛОС», step 3 of 8 (design XObVoice).
  it('shows «ГОЛОС» after the first Word: a tap chooses the Narrator Voice, «ОБИРАЮ» goes on with it', async () => {
    // The sample Word is read, here with no device voice to fall back on.
    jest.spyOn(Speech, 'getAvailableVoicesAsync').mockResolvedValue([]);
    await renderOnboarding();
    await press('onboarding-start');
    await press('onboarding-next');

    const step = within(screen.getByTestId('onboarding-voice'));
    expect(step.getByText(strings.voiceStep.shout)).toBeTruthy();
    expect(step.getByRole('header', { name: strings.voiceStep.title })).toBeTruthy();
    expect(step.getByText(strings.voiceStep.subtitle)).toBeTruthy();
    expect(screen.getByLabelText('Крок 3 з 9')).toBeTruthy();
    const row = (name: string) => screen.getByRole('button', { name }).props;
    // Nothing chosen yet: the Edition's default voice is.
    expect(row('Соломія')).toMatchObject({ accessibilityState: { selected: true } });
    for (const name of ['Оксана', 'Тарас', 'Марта', 'Остап']) {
      expect(row(name)).toMatchObject({ accessibilityState: { selected: false } });
    }

    await press('onboarding-voice-list-taras');
    expect(row('Тарас')).toMatchObject({ accessibilityState: { selected: true } });
    expect(row('Соломія')).toMatchObject({ accessibilityState: { selected: false } });

    await press('onboarding-next');
    expect(screen.getByText(strings.playStep.title)).toBeTruthy();
    const settings = createSettings({
      userState: readerState,
      defaults: loadEdition(activeEditionFiles.config).userSettingDefaults,
    });
    expect((await settings.read()).narratorVoice).toBe('taras');
  });

  it('keeps the default Narrator Voice on «Пропустити» after a voice was only listened to', async () => {
    jest.spyOn(Speech, 'getAvailableVoicesAsync').mockResolvedValue([]);
    await renderOnboarding();
    await press('onboarding-start');
    await press('onboarding-next');

    await press('onboarding-voice-list-ostap');
    await press('onboarding-skip');

    const settings = createSettings({
      userState: readerState,
      defaults: loadEdition(activeEditionFiles.config).userSettingDefaults,
    });
    expect((await settings.read()).narratorVoice).toBe('solomiia');
  });

  it('asks no question while the questionnaire is off', async () => {
    const shipped = loadEdition(activeEditionFiles.config);
    await renderOnboarding({
      ...shipped,
      isFeatureEnabled: (name) => name !== 'questionnaire' && shipped.isFeatureEnabled(name),
    });
    await press('onboarding-start');
    await press('onboarding-next');
    await press('onboarding-next');
    await press('onboarding-next');

    expect(screen.queryByText(strings.level.title)).toBeNull();
    expect(screen.getByText(strings.dailyGoal.title)).toBeTruthy();
  });

  // App pass 27.11 (B5): «Інший час» opened the picker at the time it was, 20:35.
  it("opens the Word's time at the Edition's default time for the Word", async () => {
    await renderOnboarding();
    for (const step of [
      'onboarding-start',
      'onboarding-next',
      'onboarding-next',
      'onboarding-next',
      'onboarding-answer-good',
      'onboarding-later',
      'onboarding-later',
      'onboarding-done',
    ])
      await press(step);
    await press('onboarding-time-word');

    const start = screen.getByTestId('time-picker').props['value'] as Date;
    expect([start.getHours(), start.getMinutes()]).toEqual([9, 0]);
    expect(start.getDate()).toBe(27);
  });
});

/** Walks a new reader to «ДЗИНЬ!», skipping every step before it. */
async function toNotificationTime(homeScreenWidgets = false) {
  await renderOnboarding(undefined, undefined, homeScreenWidgets);
  while (screen.queryByTestId('onboarding-notification-time') === null) {
    await press('onboarding-skip');
  }
}

/** Picks the time in the open time picker and keeps it. */
async function pickTime(hours: number, minutes: number) {
  await settle(() =>
    fireEvent(
      screen.getByTestId('time-picker'),
      'valueChange',
      {},
      new Date(2026, 10, 27, hours, minutes),
    ),
  );
  await press('time-picker-done');
}

// Plan point 11 (owner 26.12): «ДЗИНЬ!» sets the Word's time and the evening Reminder.
describe('«ДЗИНЬ!»', () => {
  it('keeps the Word alone once the evening Reminder is switched off, its time row gone', async () => {
    await toNotificationTime();

    await settle(() =>
      fireEvent(screen.getByRole('switch', { name: 'Вечірнє нагадування' }), 'valueChange', false),
    );

    expect(screen.queryByTestId('onboarding-time-reminder')).toBeNull();
    await press('onboarding-time-done');
    expect(composition.notifications.state.times).toEqual({
      kind: 'on',
      word: '09:00',
      reminder: undefined,
    });
  });

  it('says when a time was picked, and nothing for one left as offered', async () => {
    await toNotificationTime();
    const choose = jest.spyOn(composition.notifications, 'chooseOnboardingTime');

    await press('onboarding-time-word');
    await pickTime(8, 15);
    await press('onboarding-time-done');

    expect(choose).toHaveBeenCalledWith('08:15', '20:30', { word: expect.any(Date) });
  });

  it('keeps the times picked for the Word and the Reminder', async () => {
    await toNotificationTime();

    await press('onboarding-time-word');
    await pickTime(8, 15);
    await press('onboarding-time-reminder');
    await pickTime(21, 45);

    expect(screen.getByTestId('onboarding-time-word')).toHaveTextContent(/8:15/);
    await press('onboarding-time-done');
    expect(composition.notifications.state.times).toEqual({
      kind: 'on',
      word: '08:15',
      reminder: '21:45',
    });
  });

  it('says the Reminder comes after the Word, and stays, for a Reminder at or before it', async () => {
    await toNotificationTime();

    await press('onboarding-time-reminder');
    await pickTime(8, 0);
    await press('onboarding-time-done');

    expect(screen.getByText('Нагадування приходить пізніше за слово.')).toBeTruthy();
    expect(screen.getByTestId('onboarding-notification-time')).toBeTruthy();
    expect(composition.onboarding.state.status).toBe('open');
  });

  it('turns the notifications off on «Без нагадувань» and goes on', async () => {
    await toNotificationTime();

    await press('onboarding-time-none');

    expect(composition.notifications.state.times).toMatchObject({ kind: 'off' });
    expect(composition.onboarding.state.status).toBe('finished');
  });
});

// Plan point 11 (owner 26.12): «НА ВИДУ!», the last step on a phone with home-screen widgets.
describe('«НА ВИДУ!»', () => {
  it('follows «ДЗИНЬ!» with a widget drawn with a Word of the Edition, as the last step', async () => {
    await toNotificationTime(true);
    await press('onboarding-time-done');

    expect(screen.getByText('НА ВИДУ!')).toBeTruthy();
    expect(screen.getByText(strings.widgetStep.title)).toBeTruthy();
    expect(screen.getByTestId('onboarding-widget-sample')).toHaveTextContent(/Звільняти коня/);
    expect(screen.queryByTestId('onboarding-exit')).toBeNull();
  });

  it('finishes the onboarding and opens the widget how-to on «Показати, як»', async () => {
    await toNotificationTime(true);
    await press('onboarding-time-done');

    await press('onboarding-widget-show');

    expect(composition.onboarding.state.status).toBe('finished');
    expect(screen.getByTestId('widget-guide')).toBeTruthy();
  });

  it('finishes on «Пропустити» and opens nothing', async () => {
    await toNotificationTime(true);
    await press('onboarding-time-done');

    await press('onboarding-skip');

    expect(composition.onboarding.state.status).toBe('finished');
    expect(screen.queryByTestId('widget-guide')).toBeNull();
  });

  it('is left out on a phone with no home-screen widgets', async () => {
    await toNotificationTime(false);

    await press('onboarding-time-done');

    expect(screen.queryByText('НА ВИДУ!')).toBeNull();
    expect(composition.onboarding.state.status).toBe('finished');
  });
});

// Ticket #2082; ADR 0210: a reader of the EEA is asked, any other one is told.
describe('the Statistics consent', () => {
  const shipped = loadEdition(activeEditionFiles.config);
  const consentOn: Edition = {
    ...shipped,
    isFeatureEnabled: (feature) =>
      feature === 'statisticsConsent' || shipped.isFeatureEnabled(feature),
  };
  /** Draws the onboarding of a new reader on a phone of `region`, none where the locale names none, in Kyiv time. */
  const onPhoneOf = (region: string | undefined) =>
    renderOnboarding(
      consentOn,
      statisticsConsentFor(consentOn, { region, timeZone: 'Europe/Kyiv' }),
    );
  const shares = async () =>
    (await createSettings({ userState: readerState, defaults: shipped.userSettingDefaults }).read())
      .shareCounters;

  it('tells a reader outside the EEA on the welcome that the statistics are on, and asks nothing', async () => {
    await onPhoneOf('UA');
    expect(screen.getByTestId('onboarding-statistics-line')).toHaveTextContent(
      strings.welcome.statistics,
    );

    await press('onboarding-start');

    expect(screen.queryByText(strings.statisticsConsent.title)).toBeNull();
    expect(screen.getByText(strings.firstWord.title)).toBeTruthy();
  });

  it('asks a reader of the EEA after the welcome, with two equal choices and no going on without one', async () => {
    await onPhoneOf('DE');
    expect(screen.queryByTestId('onboarding-statistics-line')).toBeNull();

    await press('onboarding-start');

    expect(screen.getByRole('header', { name: strings.statisticsConsent.title })).toBeTruthy();
    expect(screen.getByText(strings.statisticsConsent.subtitle)).toBeTruthy();
    const allow = screen.getByRole('button', { name: strings.statisticsConsent.allow });
    const deny = screen.getByRole('button', { name: strings.statisticsConsent.deny });
    expect(allow.props['style']).toBeDefined();
    expect(allow.props['style']).toEqual(deny.props['style']);
    expect(screen.queryByTestId('onboarding-next')).toBeNull();
    expect(screen.queryByTestId('onboarding-later')).toBeNull();
  });

  it('turns the statistics on when the reader allows, and goes on', async () => {
    await onPhoneOf('DE');
    await press('onboarding-start');
    // #2215: both choices sit in the pinned footer, as every step's buttons do.
    const footer = within(screen.getByTestId('onboarding-footer'));
    expect(footer.getByTestId('onboarding-statistics-allow')).toBeTruthy();
    expect(footer.getByTestId('onboarding-statistics-deny')).toBeTruthy();

    await press('onboarding-statistics-allow');

    expect(await shares()).toBe(true);
    expect(screen.getByText(strings.firstWord.title)).toBeTruthy();
  });

  it('keeps the statistics off when the reader does not allow, and goes on', async () => {
    await onPhoneOf('DE');
    await press('onboarding-start');

    await press('onboarding-statistics-deny');

    expect(await shares()).toBe(false);
    expect(screen.getByText(strings.firstWord.title)).toBeTruthy();
  });

  it('asks a reader whose phone names no region', async () => {
    await onPhoneOf(undefined);
    await press('onboarding-start');

    expect(screen.getByText(strings.statisticsConsent.title)).toBeTruthy();
  });
});
