import { describe, expect, it, jest } from '@jest/globals';
import { type Edition, type FeatureSwitch } from '@slovo/core';
import { loadEdition, seedUserState } from '@slovo/core/testing';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import SettingsScreen from '../app/settings/index';
import WallpaperScreen from '../app/settings/wallpaper';
import { activeEditionFiles, editionStrings } from '../edition/edition';
import { opened, switchedTo, testShell } from '../shell/test-support';
import { renderApp } from '../shell/test-app';

const mockPush = jest.fn();

jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ back: () => undefined, push: mockPush }),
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

async function draw(
  screenElement: React.ReactElement,
  switches: Partial<Record<FeatureSwitch, boolean>> = {},
) {
  const opening = testShell({
    userState: opened(await seedUserState()),
    remoteSwitches: switchedTo(editionWith(switches)),
  });
  const shell = { ...opening, composition: opened(await opening.composition.opened()) };
  await renderApp(screenElement, { shell });
  await settle();
  await settle();
}

describe('Settings › Шпалери', () => {
  it('tells why Shortcuts is needed and lists the four steps of the automation, numbered', async () => {
    await draw(<WallpaperScreen />, { wallpapers: true, dailyWallpaper: true });
    expect(screen.getByRole('header', { name: strings.title })).toBeOnTheScreen();
    expect(screen.getByText(strings.intro)).toBeOnTheScreen();
    expect(strings.steps).toHaveLength(4);
    strings.steps.forEach((step, index) => {
      expect(screen.getByLabelText(`${String(index + 1)}. ${step}`)).toBeOnTheScreen();
    });
  });

  it('opens Shortcuts from its button', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await draw(<WallpaperScreen />, { wallpapers: true, dailyWallpaper: true });
    await fireEvent.press(screen.getByRole('button', { name: strings.openShortcuts }));
    expect(openURL).toHaveBeenCalledWith('shortcuts://');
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
});
