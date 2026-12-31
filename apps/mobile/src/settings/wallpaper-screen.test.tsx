import { describe, expect, it, jest } from '@jest/globals';
import { fill } from '@slovo/contracts';
import { type Edition, type FeatureSwitch } from '@slovo/core';
import { loadEdition, seedUserState } from '@slovo/core/testing';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Linking, Platform } from 'react-native';

import SettingsScreen from '../app/settings/index';
import WallpaperScreen from '../app/settings/wallpaper';
import { activeEditionFiles, editionStrings } from '../edition/edition';
import { opened, switchedTo, testShell } from '../shell/test-support';
import { renderApp } from '../shell/test-app';

const mockPush = jest.fn();
const mockBack = jest.fn();

jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ back: mockBack, push: mockPush }),
}));

const strings = editionStrings.settings.wallpaper;
const { config } = activeEditionFiles;

function editionWith(switches: Partial<Record<FeatureSwitch, boolean>>): Edition {
  const { featureSwitches, ...rest } = config as { featureSwitches: Record<string, string> };
  const states = Object.fromEntries(
    Object.entries(switches).map(([name, on]) => [name, on ? 'on' : 'off']),
  );
  return loadEdition({ ...rest, featureSwitches: { ...featureSwitches, ...states } });
}

async function settle() {
  await act(async () => {
    await Promise.resolve();
  });
}

async function openedShell(switches: Partial<Record<FeatureSwitch, boolean>> = {}) {
  const opening = testShell({
    userState: opened(await seedUserState()),
    remoteSwitches: switchedTo(editionWith(switches)),
  });
  return { ...opening, composition: opened(await opening.composition.opened()) };
}

async function draw(
  screenElement: React.ReactElement,
  switches: Partial<Record<FeatureSwitch, boolean>> = {},
) {
  await renderApp(screenElement, { shell: await openedShell(switches) });
  await settle();
  await settle();
}

/** Opens a link to the screen, over a stand-in for Settings. */
async function drawAt(initialUrl: string) {
  const app = await renderApp(
    { 'settings/index': () => null, 'settings/wallpaper': WallpaperScreen },
    { shell: await openedShell(), initialUrl },
  );
  await settle();
  return app;
}

const total = strings.steps.length;
const on = { wallpapers: true, dailyWallpaper: true };

/** The toast's text as drawn, whose last words a no-break space may hold together. */
const shortcutsHint = new RegExp(strings.openShortcutsFailed.replaceAll(' ', '\\s'));

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));

/** Where the guide says the reader is, as VoiceOver reads it. */
const placeOf = (n: number) => fill(strings.progressLabel, { n: String(n), total: String(total) });

/** Goes from the first page to the `n`-th step. */
async function toStep(n: number) {
  await press(strings.intro.start);
  for (let step = 1; step < n; step += 1) await press(strings.next);
}

describe('Settings › Шпалери', () => {
  it('opens on the lock screen the reader will get, with why it takes Shortcuts', async () => {
    await draw(<WallpaperScreen />, on);
    expect(screen.getByRole('header', { name: strings.intro.title })).toBeOnTheScreen();
    expect(screen.getByText(strings.intro.text)).toBeOnTheScreen();
    // The drawing is a picture: VoiceOver skips it, the heading says what it shows.
    expect(screen.queryByTestId('wallpaper-card')).toBeNull();
    expect(screen.getByTestId('wallpaper-card', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByLabelText(placeOf(1))).toBeNull();
  });

  it('leads through the steps one to a screen, reading the buttons of Shortcuts in each sentence', async () => {
    await draw(<WallpaperScreen />, on);
    await press(strings.intro.start);
    expect(screen.getByLabelText(placeOf(1))).toBeOnTheScreen();
    expect(
      screen.getByLabelText(
        'Постав на екран блокування якесь фото. Його й мінятиме автоматизація.',
      ),
    ).toBeOnTheScreen();
    await press(strings.next);
    expect(screen.getByLabelText(placeOf(2))).toBeOnTheScreen();
    expect(
      screen.getByLabelText(
        'У «Командах» торкни плюс і додай автоматизацію Час доби. Вибери ранок. Якщо є Запускати негайно, вибери і це.',
      ),
    ).toBeOnTheScreen();
  });

  it('ends with what to look over, and «Готово» leaves the guide', async () => {
    mockBack.mockClear();
    await draw(<WallpaperScreen />, on);
    await toStep(total);
    await press(strings.next);
    expect(screen.getByRole('header', { name: strings.title })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: strings.check.title })).toBeOnTheScreen();
    for (const item of strings.check.items) expect(screen.getByText(item)).toBeOnTheScreen();
    expect(mockBack).not.toHaveBeenCalled();
    await press(strings.check.done);
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('goes back a page at a time, and from the first one to Settings', async () => {
    mockBack.mockClear();
    await draw(<WallpaperScreen />, on);
    await toStep(2);
    await press(editionStrings.back);
    expect(screen.getByLabelText(placeOf(1))).toBeOnTheScreen();
    await press(editionStrings.back);
    expect(screen.getByRole('header', { name: strings.intro.title })).toBeOnTheScreen();
    expect(mockBack).not.toHaveBeenCalled();
    await press(editionStrings.back);
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('opens Shortcuts from the second step on, where the reader needs it, and keeps the place', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await draw(<WallpaperScreen />, on);
    await toStep(1);
    expect(screen.queryByRole('button', { name: strings.openShortcuts })).toBeNull();
    await press(strings.next);
    await press(strings.openShortcuts);
    expect(openURL).toHaveBeenCalledWith('shortcuts://');
    await settle();
    expect(screen.getByLabelText(placeOf(2))).toBeOnTheScreen();
    expect(screen.queryByText(shortcutsHint)).toBeNull();
    openURL.mockRestore();
  });

  it('says to install Shortcuts when it does not open, keeps the place, and reports no error', async () => {
    const openURL = jest
      .spyOn(Linking, 'openURL')
      .mockRejectedValue(new Error('Unable to open URL: shortcuts://'));
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await draw(<WallpaperScreen />, on);
    await toStep(2);
    await press(strings.openShortcuts);
    await settle();
    expect(screen.getByText(shortcutsHint)).toBeOnTheScreen();
    expect(screen.getByLabelText(placeOf(2))).toBeOnTheScreen();
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
    openURL.mockRestore();
  });

  it('shows the row in «Вигляд» that opens the screen, and none with the switch off', async () => {
    await draw(<SettingsScreen />, { wallpapers: true, dailyWallpaper: true });
    const row = screen.getByTestId('settings-row-wallpaper');
    expect(row).toHaveTextContent(new RegExp(editionStrings.settings.rows.wallpaper));
    await fireEvent.press(row);
    expect(mockPush).toHaveBeenCalledWith('/settings/wallpaper');
    await draw(<SettingsScreen />, { wallpapers: true, dailyWallpaper: false });
    expect(screen.queryByTestId('settings-row-wallpaper')).toBeNull();
  });

  it('lands a link here on Settings on Android, which has none', async () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      const app = await drawAt('/settings/wallpaper');
      expect(app.getPathname()).toBe('/settings');
      expect(screen.queryByTestId('wallpaper-screen')).toBeNull();
    } finally {
      platform.restore();
    }
  });
});
