import { afterEach, describe, expect, it, jest } from '@jest/globals';
import {
  type AnalyticsPort,
  type Composition,
  type Edition,
  type FeatureSwitch,
} from '@slovo/core';
import { seedUserState, loadEdition } from '@slovo/core/testing';
import { typeRoles } from '@slovo/ui/tokens';
import { Stack } from 'expo-router';
import { renderApp } from '../shell/test-app';
import { act, fireEvent, screen, within } from 'expo-router/testing-library';
import { StyleSheet } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

import SettingsScreen from '../app/settings';
import DailyGoalScreen from '../app/settings/daily-goal';
import TextSizeScreen from '../app/settings/text-size';
import NarratorVoiceScreen from '../app/settings/narrator-voice';
import ColorsScreen from '../app/settings/colors';
import FeedBackgroundScreen from '../app/settings/feed-background';
import FeedMusicScreen from '../app/settings/feed-music';
import PrivacyScreen from '../app/settings/privacy';
import HelpScreen from '../app/settings/help';
import WidgetGuideScreen from '../app/settings/widgets';
import { activeEditionFiles, edition, editionStrings } from '../edition/edition';
import { type ShareFile } from '../shell-value';
import { screenSettled } from '../use-open-screen';
import { opened, packWithMedia, settingsAt, switchedTo, testShell } from '../shell/test-support';

const { config } = activeEditionFiles;

// Settings reads the Account, the Hidden Entries and the Notifications through these; the rows under test need none of them.
jest.mock('../account/account', () => ({ useAccountInEffect: () => undefined }));
jest.mock('../mix/hidden', () => ({ useHiddenSummary: () => '' }));
jest.mock('../notifications/notifications', () => ({ useNotificationsSummary: () => '09:00' }));
/**
 * The binary a test runs on: the iPhone's carries the widget's native modules,
 * Android's lacks them (the Apple targets are iOS only).
 */
type Binary = 'ios' | 'android';
let mockBinary: Binary = 'ios';
// The installed build «Про SLOVO» names (ADR 0044), on the binary of the test.
jest.mock('../device/device-native-modules', () => {
  const { nativeModules } = jest.requireActual<typeof import('../device/device-native-modules')>(
    '../device/device-native-modules',
  );
  return {
    nativeModules: {
      ...nativeModules,
      has: (name: Parameters<typeof nativeModules.has>[0]) =>
        name === 'widget' ? mockBinary === 'ios' : nativeModules.has(name),
      load: <T,>(name: Parameters<typeof nativeModules.load>[0], require: () => T) =>
        name === 'application' || name === 'updates'
          ? require()
          : nativeModules.load(name, require),
    },
  };
});
/** Where the app runs, set by a test: Expo Go is `storeClient`. */
let mockEnvironment = 'standalone';
// The app config's version, which jest-expo leaves empty.
jest.mock('expo-constants', () => ({
  __esModule: true,
  ExecutionEnvironment: { Bare: 'bare', Standalone: 'standalone', StoreClient: 'storeClient' },
  default: {
    expoConfig: { version: '0.9' },
    get executionEnvironment() {
      return mockEnvironment;
    },
  },
}));
jest.mock('expo-application', () => ({
  nativeApplicationVersion: '0.9',
  nativeBuildVersion: '42',
}));
jest.mock('expo-updates', () => ({ updateId: null }));
// The device's haptic motor, so a test can tell which haptic a tap played.
const mockSelection = jest.fn();
jest.mock('../game/haptics', () => ({
  hapticEngine: {
    selection: () => {
      mockSelection();
    },
    impactLight: () => undefined,
    impactMedium: () => undefined,
    success: () => undefined,
    warning: () => undefined,
  },
}));

/** The Recording of the sample Word in each Narrator Voice, as the audio module gets it. */
const sampleRecordings: Record<string, number> = {
  solomiia: 105,
  oksana: 101,
  taras: 102,
  marta: 103,
  ostap: 104,
};
const playedRecordings: number[] = [];

/** The pack of the test: the sample Word's live Recording row in each voice, whose file the app bundles. */
const samplePack = () =>
  packWithMedia({
    recordings: Object.keys(sampleRecordings).map((narratorVoice) => ({
      wordId: edition.narratorVoiceSample.word,
      narratorVoice,
      recordingKind: 'plain',
      hash: 'h'.repeat(64),
      size: 1_000,
      durationMs: 900,
      retired: false,
    })),
  });
jest.mock('../edition/edition', () => {
  const actual = jest.requireActual<typeof import('../edition/edition')>('../edition/edition');
  const word = actual.edition.narratorVoiceSample.word;
  return {
    ...actual,
    activeEditionFiles: {
      ...actual.activeEditionFiles,
      // Bundled by Media Store path, each the file of a row of `samplePack` below, hash `h…`.
      starterMedia: Object.fromEntries(
        Object.entries(sampleRecordings).map(([voice, recording]) => [
          `recordings/${voice}/plain/${word}.${'h'.repeat(64)}.mp3`,
          recording,
        ]),
      ),
    },
  };
});
// The app in the foreground, where the Feed Music plays.
jest.mock('../foreground/in-foreground', () => ({
  ...jest.requireActual<object>('../foreground/in-foreground'),
  useInForeground: () => true,
}));
jest.mock('../sounds/interface-sounds', () => ({
  ...jest.requireActual<object>('../sounds/interface-sounds'),
  recordingPlayer: {
    play: (recording: number) => {
      playedRecordings.push(recording);
    },
    stop: () => undefined,
  },
  feedMusicPlayer: {
    onStopped: () => undefined,
    hold: (piece: number) => {
      mockHeardMusic.push(piece);
      return () => mockHeardMusic.splice(mockHeardMusic.indexOf(piece), 1);
    },
    duck: () => undefined,
  },
}));
/** The Feed Music asked for now. */
const mockHeardMusic: number[] = [];

/** The UA Edition as it ships, with the Feature Switches named set as given. */
function editionWith(switches: Partial<Record<FeatureSwitch, boolean>>): Edition {
  const { featureSwitches, ...rest } = config as { featureSwitches: Record<string, string> };
  const states = Object.fromEntries(
    Object.entries(switches).map(([name, on]) => [name, on ? 'on' : 'off']),
  );
  return loadEdition({ ...rest, featureSwitches: { ...featureSwitches, ...states } });
}

/**
 * Settings as the app routes to it, over the Edition in effect with the
 * switches named set as given and the settings as they ship, with the widget guide a
 * push away. Gives the settings, which keep what the screen changes and tell
 * `analytics` of them when a test gives a port.
 */
async function renderSettings(
  switches: Partial<Record<FeatureSwitch, boolean>> = {},
  analytics?: AnalyticsPort,
  composition?: Composition,
  shareFile?: ShareFile,
  initialUrl = '/settings',
) {
  // A screen an earlier test opened would hold back the next tap's.
  screenSettled();
  const settings = await settingsAt({}, analytics);
  const shell = testShell({
    composition: opened(composition ?? (await testShell().composition.opened())),
    languagePack: samplePack(),
    remoteSwitches: switchedTo(editionWith(switches)),
    settings,
    shareFile,
  });
  await renderApp(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      'settings/index': SettingsScreen,
      'settings/widgets': WidgetGuideScreen,
      'settings/narrator-voice': NarratorVoiceScreen,
      'settings/colors': ColorsScreen,
      'settings/feed-background': FeedBackgroundScreen,
      'settings/feed-music': FeedMusicScreen,
      'settings/daily-goal': DailyGoalScreen,
      'settings/text-size': TextSizeScreen,
      'settings/privacy': PrivacyScreen,
      'settings/help': HelpScreen,
    },
    { shell, initialUrl },
  );
  return (await settings.opened()).settings;
}

describe('Settings, as the board', () => {
  it('heads the screen with «Налаштування» and its groups as the board: look, sound, learning, account', async () => {
    await renderSettings();

    expect(screen.getByRole('header', { name: 'Налаштування' })).toBeOnTheScreen();
    const heads = screen
      .getAllByRole('header')
      .map((head): unknown => head.props['children'])
      .filter((text) => text !== 'Налаштування');
    expect(heads).toEqual(['ВИГЛЯД', 'ЗВУК І СПОВІЩЕННЯ', 'НАВЧАННЯ', 'АКАУНТ']);
  });

  it('keeps every row of the app under the group the board gives it, in its order', async () => {
    await renderSettings({
      reduceMotion: true,
      sounds: true,
      rarityCeiling: true,
      selfCheck: true,
      // «Рідкість» and «Мій Мікс» are in Settings only while the tab «Мікс» is off (CONTEXT.md, Mix).
      mixTab: false,
    });

    const groups: Record<string, string[]> = {
      look: [
        'settings-theme-light',
        'settings-row-colors',
        'settings-row-feed-background',
        'settings-reduce-motion',
        'settings-row-text-size',
      ],
      sound: [
        'settings-sounds',
        'settings-row-narrator-voice',
        'settings-vibration',
        'settings-row-notifications',
        'settings-row-widgets',
      ],
      learning: [
        'settings-row-daily-goal',
        'settings-rarity',
        'settings-row-my-mix',
        'settings-row-vocabulary-size',
        'settings-row-questionnaire',
        'settings-row-streak-break',
        'settings-no-counters',
        'settings-self-check',
        'settings-row-hidden',
      ],
      account: ['settings-row-privacy', 'settings-row-help', 'settings-row-about'],
    };
    for (const [key, rows] of Object.entries(groups)) {
      const group = screen.getByTestId(`settings-group-${key}`);
      for (const row of rows) expect(within(group).getByTestId(row)).toBeOnTheScreen();
    }
  });

  it('offers the Themes as Світла · Темна · Системна, «Світла й темна — рівноправні»', async () => {
    await renderSettings();

    const themes = screen
      .getAllByRole('button', { name: /^Тема: / })
      .map((segment): unknown => segment.props['accessibilityLabel']);
    expect(themes).toEqual(['Тема: Світла', 'Тема: Темна', 'Тема: Системна']);
    expect(
      screen.getByText('Світла й темна — рівноправні', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
  });

  it('ticks once when another Theme is picked, and stays still on the Theme in effect', async () => {
    await renderSettings();
    mockSelection.mockClear();

    await fireEvent.press(screen.getByTestId('settings-theme-dark'));
    expect(mockSelection).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId('settings-theme-dark'));
    expect(mockSelection).toHaveBeenCalledTimes(1);
  });

  it('shows the value of a row beside its chevron: the first Notification time', async () => {
    await renderSettings();

    const row = screen.getByRole('button', { name: 'Сповіщення, 09:00' });
    expect(row).toHaveProp('accessibilityHint', 'Нагадування про слово дня');
  });

  it('names the version and the build under «Про SLOVO»', async () => {
    await renderSettings();

    expect(screen.getByRole('button', { name: 'Про SLOVO' })).toHaveProp(
      'accessibilityHint',
      'Версія 0.9 (42)',
    );
  });

  it("names the app's own version, without Expo Go's build, under «Про SLOVO» in Expo Go", async () => {
    mockEnvironment = 'storeClient';
    try {
      await renderSettings();

      expect(screen.getByRole('button', { name: 'Про SLOVO' })).toHaveProp(
        'accessibilityHint',
        'Версія 0.9',
      );
    } finally {
      mockEnvironment = 'standalone';
    }
  });

  it('gives every row a line under its title', async () => {
    await renderSettings({
      reduceMotion: true,
      sounds: true,
      rarityCeiling: true,
      selfCheck: true,
      // «Рідкість» and «Мій Мікс» are in Settings only while the tab «Мікс» is off (CONTEXT.md, Mix).
      mixTab: false,
    });

    const rows = [
      ...screen
        .getAllByRole('button')
        .filter((row) => String(row.props['testID']).startsWith('settings-row-')),
      ...screen.getAllByRole('switch'),
    ];
    expect(rows.length).toBeGreaterThan(10);
    for (const row of rows) expect(row.props['accessibilityHint']).toEqual(expect.any(String));
  });
});

describe('Settings › the text size', () => {
  it('opens «Розмір тексту» from its row: the sample «Заграва» and the three sizes, «Як у системі» chosen', async () => {
    await renderSettings();
    await fireEvent.press(screen.getByRole('button', { name: 'Розмір тексту, Як у системі' }));

    const sizeScreen = await screen.findByTestId('text-size-screen');
    expect(within(sizeScreen).getByRole('header', { name: 'Розмір тексту' })).toBeOnTheScreen();
    expect(
      within(screen.getByTestId('text-size-list')).queryByRole('header', {
        name: 'Розмір тексту',
      }),
    ).toBeNull();
    const sample = within(sizeScreen).getByTestId('text-size-sample');
    expect(within(sample).getByTestId('option-sample-lemma')).toHaveTextContent('Загра́ва');
    expect(within(sample).getByTestId('option-sample-definition')).toHaveTextContent(
      'Червоний відсвіт на небі від вогню чи сонця.',
    );
    expect(within(sample).getByText('Як у налаштуваннях телефона.')).toBeOnTheScreen();
    const options = ['Як у системі', 'Більший', 'Найбільший'].map((name) =>
      within(sizeScreen).getByRole('radio', { name }),
    );
    expect(within(sizeScreen).getAllByRole('radio')).toEqual(options);
    expect(options[0]).toBeSelected();
  });

  it('keeps the size chosen on the screen, draws the sample at it and names it on the row', async () => {
    const settings = await renderSettings();
    await fireEvent.press(screen.getByTestId('settings-row-text-size'));
    const definitionSize = (): number => {
      const style: unknown = StyleSheet.flatten(
        screen.getByTestId('option-sample-definition').props['style'],
      );
      return typeof style === 'object' &&
        style !== null &&
        'fontSize' in style &&
        typeof style.fontSize === 'number'
        ? style.fontSize
        : Number.NaN;
    };
    const systemSize = definitionSize();

    await fireEvent.press(await screen.findByRole('radio', { name: 'Найбільший' }));

    expect(screen.getByRole('radio', { name: 'Найбільший' })).toBeSelected();
    expect(definitionSize()).toBeGreaterThan(systemSize);
    expect(
      screen.getByText('Найбільший текст. Довге ховається під «Детальніше».'),
    ).toBeOnTheScreen();
    expect(await settings.read()).toMatchObject({ textSize: 'largest' });
    await fireEvent.press(screen.getByTestId('text-size-back'));

    expect(
      await screen.findByRole('button', { name: 'Розмір тексту, Найбільший' }),
    ).toBeOnTheScreen();
  });
});

describe('Settings › Віджети', () => {
  it('opens the widget guide from «Віджети», with no value, under «ЗВУК І СПОВІЩЕННЯ», with its 3 steps', async () => {
    await renderSettings();
    expect(screen.getByText('ЗВУК І СПОВІЩЕННЯ')).toBeOnTheScreen();

    const row = screen.getByRole('button', { name: 'Віджети' });
    expect(row).toHaveProp('accessibilityHint', 'Головний екран і блокування');
    await fireEvent.press(row);

    const guide = await screen.findByTestId('widget-guide');
    // Beside its back tile at the size of every screen a Settings row opens, as the board has it (owner 08.11).
    expect(
      within(guide).getByRole('header', { name: editionStrings.settings.widgets.title }),
    ).toHaveStyle({
      fontSize: typeRoles.settingsSubTitle.size,
      textTransform: 'none',
    });
    for (const [index, step] of editionStrings.widget.guide.steps.entries()) {
      expect(screen.getByTestId(`widget-guide-step-${String(index + 1)}`)).toHaveTextContent(
        `${String(index + 1)}${step.title}${step.hint}`,
      );
    }
  });
});

describe.each<[Binary, string[]]>([
  [
    'ios',
    ['settings-sounds', 'settings-vibration', 'settings-row-notifications', 'settings-row-widgets'],
  ],
  ['android', ['settings-sounds', 'settings-vibration', 'settings-row-notifications']],
])('Settings › ЗВУК І СПОВІЩЕННЯ on the %s binary', (binary, rows) => {
  afterEach(() => {
    mockBinary = 'ios';
  });

  it('lists «Віджети» only where the binary has the widget', async () => {
    mockBinary = binary;
    await renderSettings({ sounds: true, narratorVoice: false });

    const group = screen.getByTestId('settings-group-sound');
    const shown = rows.filter((id) => within(group).queryByTestId(id) !== null);
    expect(shown).toEqual(rows);
    expect(within(group).queryByTestId('settings-row-widgets') !== null).toBe(
      rows.includes('settings-row-widgets'),
    );
  });

  it('opens the widget guide from a link only where the binary has the widget', async () => {
    mockBinary = binary;
    await renderSettings({}, undefined, undefined, undefined, '/settings/widgets');

    expect(screen.queryByTestId('widget-guide') !== null).toBe(binary === 'ios');
    expect(screen.queryByTestId('settings-group-sound') !== null).toBe(binary === 'android');
  });
});

describe('Settings › ЗВУК І СПОВІЩЕННЯ', () => {
  it('turns «Звуки» off', async () => {
    const settings = await renderSettings({ sounds: true });

    await fireEvent.press(screen.getByRole('switch', { name: 'Звуки' }));

    expect((await settings.read()).sounds).toBe(false);
  });

  it('shows «Звуки» and «Вібрація», with no «Музика» row', async () => {
    const settings = await renderSettings();

    expect(screen.getByText('ЗВУК І СПОВІЩЕННЯ')).toBeOnTheScreen();
    expect(screen.queryByText('Музика', { includeHiddenElements: true })).not.toBeOnTheScreen();
    expect(screen.queryByText('СКОРО', { includeHiddenElements: true })).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('switch', { name: 'Вібрація' }));

    expect((await settings.read()).vibration).toBe(false);
  });
});

describe('Settings › «Ціль і серія»', () => {
  it('opens «Ціль і серія» from its row: the goal three ways, then the Streak group', async () => {
    await renderSettings({ dailyGoal: true });
    await fireEvent.press(screen.getByTestId('settings-row-daily-goal'));

    const goalScreen = await screen.findByTestId('daily-goal-screen');
    expect(within(goalScreen).getByRole('header', { name: 'Ціль і серія' })).toBeOnTheScreen();
    for (const name of ['Ціль: На день', 'Ціль: На тиждень', 'Ціль: Без цілі']) {
      expect(within(goalScreen).getByRole('button', { name })).toBeOnTheScreen();
    }
    expect(within(goalScreen).getByRole('header', { name: 'Серія' })).toBeOnTheScreen();
  });

  it('keeps the goal chosen on the screen and names it on the row', async () => {
    const composition = await testShell().composition.opened();
    await renderSettings({ dailyGoal: true }, undefined, composition);
    expect(screen.getByRole('button', { name: 'Ціль і серія, Без цілі' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('settings-row-daily-goal'));

    await fireEvent.press(await screen.findByTestId('daily-goal-per-day'));
    expect(screen.getByTestId('daily-goal-line')).toHaveTextContent('10 нових слів щодня.');
    expect(composition.xpLog.state.dailyGoal?.goal).toBe(10);
    await fireEvent.press(screen.getByTestId('daily-goal-back'));
    expect(await screen.findByRole('button', { name: 'Ціль і серія, 10 слів' })).toBeOnTheScreen();
  });

  it('leaves the row out while its Feature Switch is off', async () => {
    await renderSettings({ dailyGoal: false });

    expect(screen.queryByTestId('settings-row-daily-goal')).not.toBeOnTheScreen();
  });
});

describe('Settings › «Кольори»', () => {
  it('names the Colour Set in effect on its row right after «Тема»: «Кіновар» as it ships', async () => {
    await renderSettings();
    const rows = within(screen.getByTestId('settings-group-look'))
      .getAllByTestId(/^settings-/)
      .map((row): unknown => row.props['testID']);

    expect(rows.indexOf('settings-row-colors')).toBe(rows.indexOf('settings-theme-system') + 1);
    expect(screen.getByRole('button', { name: 'Кольори, Кіновар' })).toBeOnTheScreen();
  });

  it('keeps the set and the Word Font the reader taps, and names the set on the row', async () => {
    const settings = await renderSettings();
    await fireEvent.press(screen.getByTestId('settings-row-colors'));
    const colorsScreen = await screen.findByTestId('colors-screen');
    expect(within(colorsScreen).getByRole('header', { name: 'Кольори' })).toBeOnTheScreen();
    expect(within(colorsScreen).getByRole('button', { name: 'Кіновар' })).toBeSelected();

    await fireEvent.press(within(colorsScreen).getByRole('button', { name: 'Малахіт' }));
    await fireEvent.press(within(colorsScreen).getByTestId('colors-font-book'));

    expect(await settings.read()).toMatchObject({ colorSet: 'malakhit', wordFont: 'book' });
    expect(within(colorsScreen).getByRole('button', { name: 'Малахіт' })).toBeSelected();
    await fireEvent.press(screen.getByTestId('colors-back'));
    expect(await screen.findByRole('button', { name: 'Кольори, Малахіт' })).toBeOnTheScreen();
  });

  it('puts the photo picked in «Фон Стрічки» behind the Feed at once, with its author', async () => {
    const settings = await renderSettings();
    await fireEvent.press(screen.getByTestId('settings-row-feed-background'));
    const picker = within(await screen.findByTestId('feed-background-screen'));
    expect(picker.getAllByRole('radio')[0]).toBe(picker.getByRole('radio', { name: 'Без фону' }));
    expect(picker.getByRole('radio', { name: 'Без фону' })).toBeSelected();
    expect(picker.queryByTestId('feed-backgrounds-credit')).toBeNull();
    // Three share the whole width on any phone.
    for (const tile of picker.getAllByRole('radio'))
      expect(tile).toHaveStyle({ width: `${String(100 / 3)}%` });

    await fireEvent.press(picker.getByRole('radio', { name: 'Туман' }));
    expect(await settings.read()).toMatchObject({ feedBackground: 'tuman' });
    expect(picker.getByRole('radio', { name: 'Туман' })).toBeSelected();
    expect(picker.getByText('Фото: Anna Artiukh, Unsplash')).toBeOnTheScreen();
  });

  it('clears a photo only another phone has with a tap on «Без фону»', async () => {
    const settings = await renderSettings();
    await act(() => settings.update({ feedBackground: 'a-newer-photo' }));
    await fireEvent.press(screen.getByTestId('settings-row-feed-background'));
    const picker = within(await screen.findByTestId('feed-background-screen'));
    expect(picker.getByRole('radio', { name: 'Без фону' })).toBeSelected();

    await fireEvent.press(picker.getByRole('radio', { name: 'Без фону' }));
    expect(await settings.read()).toMatchObject({ feedBackground: 'none' });
  });

  it('has no «Фон Стрічки» row while the switch is off', async () => {
    await renderSettings({ feedBackgrounds: false });

    expect(screen.queryByTestId('settings-row-feed-background')).toBeNull();
  });

  it('plays the music picked in «Музика Стрічки» at once, and stops as the screen closes', async () => {
    const settings = await renderSettings({ feedMusic: true });
    await fireEvent.press(screen.getByRole('button', { name: 'Музика Стрічки, Без музики' }));
    const picker = within(await screen.findByTestId('feed-music-screen'));
    expect(picker.getByTestId('feed-music-none')).toBeSelected();
    expect(mockHeardMusic).toEqual([]);

    await fireEvent.press(picker.getByTestId('feed-music-tysha'));
    expect(await settings.read()).toMatchObject({ feedMusic: 'tysha' });
    expect(picker.getByTestId('feed-music-tysha')).toBeSelected();
    expect(mockHeardMusic).toEqual([301]);

    await fireEvent.press(picker.getByTestId('feed-music-back'));
    expect(
      await screen.findByRole('button', { name: 'Музика Стрічки, Серед тиші' }),
    ).toBeOnTheScreen();
    expect(mockHeardMusic).toEqual([]);
  });

  it('credits each piece and opens its source and its licence', async () => {
    const openBrowser = jest
      .spyOn(WebBrowser, 'openBrowserAsync')
      .mockResolvedValue({ type: WebBrowser.WebBrowserResultType.DISMISS });
    await renderSettings({ feedMusic: true });
    await fireEvent.press(screen.getByRole('button', { name: 'Музика Стрічки, Без музики' }));
    const picker = within(await screen.findByTestId('feed-music-screen'));

    expect(
      picker.getByRole('radio', { name: 'Серед тиші. Heart of Nowhere, Kevin MacLeod' }),
    ).toBeOnTheScreen();
    expect(picker.getByTestId('feed-music-licence-note')).toHaveTextContent(
      /incompetech\.com.*Creative Commons Attribution 4\.0.*вкоротили/,
    );
    await fireEvent.press(picker.getByRole('button', { name: 'Сайт автора' }));
    await fireEvent.press(picker.getByRole('button', { name: 'Ліцензія CC BY 4.0' }));
    expect(openBrowser.mock.calls.map(([address]) => address)).toEqual([
      'https://incompetech.com/music/royalty-free/music.html',
      'https://creativecommons.org/licenses/by/4.0/deed.uk',
    ]);
  });

  it('has no «Музика Стрічки» row while the switch is off', async () => {
    await renderSettings({ feedMusic: false });

    expect(screen.queryByTestId('settings-row-feed-music')).toBeNull();
  });

  it('offers no row while both switches are off', async () => {
    await renderSettings({ colorSets: false, wordFonts: false });

    expect(screen.queryByTestId('settings-row-colors')).toBeNull();
  });
});

describe('Settings › «Голос диктора»', () => {
  it('opens the voice screen from «Голос диктора» right after «Звуки», with its title and lead', async () => {
    await renderSettings();
    const group = screen.getByTestId('settings-group-sound');
    const rows = within(group)
      .getAllByTestId(/^settings-/)
      .map((row): unknown => row.props['testID']);
    expect(rows.indexOf('settings-row-narrator-voice')).toBe(rows.indexOf('settings-sounds') + 1);

    await fireEvent.press(screen.getByTestId('settings-row-narrator-voice'));

    const voiceScreen = await screen.findByTestId('narrator-voice-screen');
    expect(within(voiceScreen).getByRole('header', { name: 'Голос диктора' })).toBeOnTheScreen();
    expect(
      within(voiceScreen).getByText('Хто читає слова вголос на картці та в іграх.'),
    ).toBeOnTheScreen();
    expect(within(voiceScreen).getByTestId('narrator-voice-voice-solomiia')).toBeSelected();
  });

  it('chooses a voice from its tile and reads the sample Word in it at once', async () => {
    const settings = await renderSettings();
    await fireEvent.press(screen.getByTestId('settings-row-narrator-voice'));
    playedRecordings.length = 0;

    await fireEvent.press(await screen.findByTestId('narrator-voice-voice-taras'));

    expect((await settings.read()).narratorVoice).toBe('taras');
    expect(screen.getByTestId('narrator-voice-voice-taras')).toBeSelected();
    expect(playedRecordings).toEqual([sampleRecordings['taras']]);
  });

  it('reads the sample Word in the chosen voice from the play button', async () => {
    await renderSettings();
    await fireEvent.press(screen.getByTestId('settings-row-narrator-voice'));
    await fireEvent.press(await screen.findByTestId('narrator-voice-voice-marta'));
    playedRecordings.length = 0;
    // The tap read the sample; the button stops it, then reads it again.
    await fireEvent.press(screen.getByTestId('narrator-voice-play'));
    await fireEvent.press(screen.getByTestId('narrator-voice-play'));

    expect(playedRecordings).toEqual([sampleRecordings['marta']]);
  });

  it('names the chosen voice on its row: «Соломія» as it ships, «Тарас» once chosen', async () => {
    await renderSettings();
    expect(screen.getByRole('button', { name: 'Голос диктора, Соломія' })).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('settings-row-narrator-voice'));
    await fireEvent.press(await screen.findByTestId('narrator-voice-voice-taras'));
    await fireEvent.press(screen.getByTestId('narrator-voice-back'));

    expect(await screen.findByRole('button', { name: 'Голос диктора, Тарас' })).toBeOnTheScreen();
  });

  it('leaves the row out while its Feature Switch is off', async () => {
    await renderSettings({ narratorVoice: false });

    expect(screen.queryByTestId('settings-row-narrator-voice')).not.toBeOnTheScreen();
  });
});

describe('Settings › «Сезонний декор»', () => {
  it('has no switch in the UA Edition, which pauses Seasonal Decor', async () => {
    await renderSettings();

    expect(screen.queryByRole('switch', { name: 'Сезонний декор' })).not.toBeOnTheScreen();
  });

  it('has no row even while the Edition turns Seasonal Decor on', async () => {
    await renderSettings({ seasonalDecor: true });

    expect(screen.queryByTestId('settings-seasonal-decor')).not.toBeOnTheScreen();
  });
});

describe('Settings › «Менше руху»', () => {
  it('turns «Менше руху» on from its switch while its Feature Switch is on', async () => {
    const settings = await renderSettings({ reduceMotion: true });

    const row = screen.getByRole('switch', { name: 'Менше руху' });
    expect(row).not.toBeChecked();
    expect(screen.getByHintText(editionStrings.settings.reduceMotion.explanation)).toBe(row);

    await fireEvent(row, 'valueChange', true);

    expect((await settings.read()).reduceMotion).toBe(true);
  });

  it('leaves the switch out while its Feature Switch is off', async () => {
    await renderSettings({ reduceMotion: false });

    expect(
      screen.queryByTestId('settings-reduce-motion', { includeHiddenElements: true }),
    ).not.toBeOnTheScreen();
  });
});

// Plan point 11 (owner 26.12); ADR 0245.
describe('Settings › «Допомога»', () => {
  it('has a row, «Написати нам, код для підтримки» under it, that opens the Help screen', async () => {
    await renderSettings();

    const row = screen.getByTestId('settings-row-help');
    expect(
      within(row).getByText('Написати нам, код для підтримки', { includeHiddenElements: true }),
    ).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Допомога' }));

    expect(await screen.findByTestId('help')).toBeTruthy();
  });
});

describe('Settings › «Конфіденційність»', () => {
  it('replaces the privacy switch with a row that opens the privacy screen', async () => {
    await renderSettings();

    expect(
      screen.queryByRole('switch', { name: 'Ділитися анонімною статистикою' }),
    ).not.toBeOnTheScreen();
    const row = screen.getByTestId('settings-row-privacy');
    expect(within(row).getByText('Конфіденційність', { includeHiddenElements: true })).toBeTruthy();
    expect(
      within(row).getByText('Дані та статистика', { includeHiddenElements: true }),
    ).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Конфіденційність' }));

    expect(await screen.findByTestId('privacy')).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Анонімна статистика' })).toBeOnTheScreen();
  });

  it('shows its row with the Data export alone on', async () => {
    const share: ShareFile = () => Promise.resolve('shared');
    await renderSettings(
      { communityCounters: false, analytics: false, dataExport: true },
      undefined,
      undefined,
      share,
    );

    expect(screen.getByTestId('settings-row-privacy')).toBeTruthy();
  });

  it('has no row with the Data export alone on in a binary without the file module', async () => {
    await renderSettings({ communityCounters: false, analytics: false, dataExport: true });

    expect(screen.queryByTestId('settings-row-privacy')).not.toBeOnTheScreen();
  });

  it('has no row while the Edition turns the Community Counters, Analytics and the Data export off', async () => {
    await renderSettings({ communityCounters: false, analytics: false, dataExport: false });

    expect(screen.queryByTestId('settings-row-privacy')).not.toBeOnTheScreen();
  });
});

describe('Settings › «Без лічильників»', () => {
  it('turns the counters off and on again from its switch, which says that counting goes on', async () => {
    const settings = await renderSettings();

    const row = screen.getByRole('switch', { name: 'Без лічильників' });
    expect(row).not.toBeChecked();
    expect(screen.getByHintText(editionStrings.settings.noCounters.explanation)).toBe(row);

    await fireEvent.press(row);
    expect((await settings.read()).noCounters).toBe(true);

    await fireEvent.press(screen.getByRole('switch', { name: 'Без лічильників' }));
    expect((await settings.read()).noCounters).toBe(false);
  });

  it('stays while the statistics are off', async () => {
    const settings = await renderSettings({ statistics: false });

    await fireEvent.press(screen.getByRole('switch', { name: 'Без лічильників' }));

    expect((await settings.read()).noCounters).toBe(true);
  });
});

describe('Settings › Значки', () => {
  it('shows no «Відзнаки» row, no «Показати підказку жестів» row and no «Профіль» row', async () => {
    await renderSettings();

    expect(screen.getByTestId('settings-row-vocabulary-size')).toBeOnTheScreen();
    expect(screen.queryByTestId('settings-row-badges')).not.toBeOnTheScreen();
    expect(screen.queryByTestId('settings-row-gestures-hint')).not.toBeOnTheScreen();
    // The back tile names the Profile; no row of the list opens it.
    expect(screen.queryByTestId('settings-row-profile')).not.toBeOnTheScreen();
  });
});

describe('Settings › «Скинути прогрес»', () => {
  const reset = editionStrings.settings.progressReset;

  /** Settings over a composition whose XP log holds the XP of one Daily Crossword. */
  async function renderWithXp() {
    const composition = await testShell().composition.opened();
    composition.xpLog.award({ source: 'daily-crossword', date: '2026-10-13' }).commit();
    expect(composition.xpLog.state.total).toBeGreaterThan(0);
    await renderSettings({ progressReset: true }, undefined, composition);
    return composition;
  }

  it('resets the progress from «СКИНУТИ» in its sheet and says that the words are kept', async () => {
    const composition = await renderWithXp();

    await fireEvent.press(screen.getByRole('button', { name: reset.button }));
    expect(screen.getByText(reset.title)).toBeOnTheScreen();
    expect(screen.getByText(reset.message)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: reset.confirm }));

    expect(await screen.findByText(reset.done)).toBeOnTheScreen();
    expect(composition.xpLog.state.total).toBe(0);
  });

  it('changes nothing from «СКАСУВАТИ»', async () => {
    const composition = await renderWithXp();
    const total = composition.xpLog.state.total;

    await fireEvent.press(screen.getByRole('button', { name: reset.button }));
    await fireEvent.press(screen.getByRole('button', { name: reset.cancel }));

    expect(composition.xpLog.state.total).toBe(total);
  });

  it('has no button while the Edition turns the Progress reset off', async () => {
    await renderSettings({ progressReset: false });

    expect(screen.queryByRole('button', { name: reset.button })).toBeNull();
  });
});

describe('Settings › «Рідкість» (ADR 0156)', () => {
  it('leaves «Рідкість» and «Мій Мікс» to the tab «Мікс» while it is shown (CONTEXT.md, Mix)', async () => {
    await renderSettings({ rarityCeiling: true, mixTab: true });

    expect(screen.getByTestId('settings-row-daily-goal')).toBeOnTheScreen();
    expect(screen.queryByTestId('settings-rarity')).toBeNull();
    expect(screen.queryByTestId('settings-row-my-mix')).toBeNull();
  });

  it('offers both ends of the Rarity Range on its bars and keeps the range chosen', async () => {
    const composition = await testShell().composition.opened();
    await renderSettings({ rarityCeiling: true, mixTab: false }, undefined, composition);
    expect(screen.getByTestId('settings-rarity-value')).toHaveTextContent('від 1 до 5');

    await fireEvent.press(screen.getByRole('button', { name: 'Рідкість 2' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Рідкість 4' }));

    expect(composition.rarityRange.state).toEqual({ from: 2, to: 4 });
    expect(screen.getByTestId('settings-rarity-value')).toHaveTextContent('від 2 до 4');
    expect(screen.getByTestId('settings-rarity-bar-1')).not.toBeSelected();
    expect(screen.getByTestId('settings-rarity-bar-3')).toBeSelected();

    await fireEvent.press(screen.getByRole('button', { name: 'Рідкість 4' }));
    expect(composition.rarityRange.state).toEqual({ from: 4, to: 4 });
    expect(screen.getByTestId('settings-rarity-value')).toHaveTextContent('лише 4');
  });
});

describe('Settings › «Перерва» row', () => {
  it('says while a Break runs that it is on and until when, and the offer once it ends', async () => {
    const userState = opened(
      await seedUserState(
        {},
        { clock: { now: () => new Date('2026-10-13T09:00:00Z'), timeZone: () => 'Europe/Kyiv' } },
      ),
    );
    const composition = await testShell({ userState }).composition.opened();
    await renderSettings({ streakBreak: true }, undefined, composition);
    const row = () => screen.getByTestId('settings-row-streak-break');
    expect(row()).toHaveTextContent(editionStrings.settings.rowSubtitles.streakBreak, {
      exact: false,
    });

    await act(async () => {
      await composition.streakBreak.start(3);
    });
    expect(row()).toHaveTextContent('Триває до 15 жовтня включно', { exact: false });

    await act(async () => {
      await composition.streakBreak.end();
    });
    expect(row()).toHaveTextContent(editionStrings.settings.rowSubtitles.streakBreak, {
      exact: false,
    });
  });
});

describe('Settings › its header (app pass 91)', () => {
  it('keeps the back header above the list, so it stays put under the status bar while the list scrolls', async () => {
    await renderSettings();

    expect(screen.getByRole('header', { name: 'Налаштування' })).toBeOnTheScreen();
    expect(
      within(screen.getByTestId('settings-scroll')).queryByRole('header', { name: 'Налаштування' }),
    ).toBeNull();
  });
});

describe('Settings › «Голос диктора» › its header', () => {
  it('keeps the back header above the list, so it stays put under the status bar while the list scrolls', async () => {
    await renderSettings();
    await fireEvent.press(screen.getByTestId('settings-row-narrator-voice'));
    await screen.findByTestId('narrator-voice-screen');

    expect(screen.getByTestId('narrator-voice-back')).toBeOnTheScreen();
    expect(
      within(screen.getByTestId('narrator-voice-scroll')).queryByTestId('narrator-voice-back'),
    ).toBeNull();
  });
});
