import { describe, expect, it, jest } from '@jest/globals';
import { type Edition, type FeatureSwitch } from '@slovo/core';
import { loadEdition, seedUserState } from '@slovo/core/testing';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';
import appIconList from 'slovo-app/icons';

import AppIconScreen from '../app/settings/app-icon';
import SettingsScreen from '../app/settings/index';
import { activeEditionFiles, editionStrings } from '../edition/edition';
import { opened, switchedTo, testShell } from '../shell/test-support';
import { renderApp } from '../shell/test-app';
import { createAppIcons } from './app-icons';

jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ back: () => undefined, push: () => undefined }),
}));

/** iOS's alternate icon name as the app icon module keeps it; `refuses` makes iOS say no. */
const mockNative = { name: null as string | null, refuses: false };

jest.mock('./device-app-icons', () => {
  const list = jest.requireActual<typeof appIconList>('slovo-app/icons');
  const { createAppIcons: create } = jest.requireActual<{ createAppIcons: typeof createAppIcons }>(
    './app-icons',
  );
  return {
    appIconPreviews: list.icons,
    deviceAppIcons: create(
      {
        current: () => Promise.resolve(mockNative.name),
        choose: (name) => {
          if (mockNative.refuses) return Promise.reject(new Error('refused'));
          mockNative.name = name;
          return Promise.resolve();
        },
      },
      list,
    ),
  };
});

const strings = editionStrings.settings.appIcons;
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
    { 'settings/index': () => null, 'settings/app-icon': AppIconScreen },
    { shell: await openedShell(), initialUrl },
  );
  await settle();
  return app;
}

describe('Settings › Іконка застосунку', () => {
  it('names every icon of the list in the Edition', () => {
    expect(appIconList.icons.filter(({ id }) => strings.names[id] === undefined)).toEqual([]);
  });

  it('offers the nine icons, the one on the home screen chosen, over the line about iOS', async () => {
    mockNative.name = 'AppIcon-malachite';
    await draw(<AppIconScreen />);
    expect(screen.getByRole('header', { name: strings.title })).toBeOnTheScreen();
    expect(
      screen.getAllByRole('radio').map(({ props }) => props['accessibilityLabel'] as unknown),
    ).toEqual([
      'Червона',
      'Темна',
      'Світла',
      'Рупор',
      'Вохра',
      'Малахіт',
      'Волошка',
      'Барвінок',
      'Мальва',
    ]);
    expect(screen.getByRole('radio', { name: 'Малахіт', selected: true })).toBeOnTheScreen();
    expect(screen.getByText(strings.note)).toBeOnTheScreen();
  });

  it('puts the icon tapped on the home screen, and the default one back as none', async () => {
    mockNative.name = null;
    await draw(<AppIconScreen />);
    await fireEvent.press(screen.getByTestId('app-icons-rupor'));
    await settle();
    expect(mockNative.name).toBe('AppIcon-rupor');
    expect(screen.getByRole('radio', { name: 'Рупор', selected: true })).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('app-icons-red'));
    await settle();
    expect(mockNative.name).toBeNull();
  });

  it('keeps the icon there was when iOS refuses the change', async () => {
    mockNative.name = null;
    mockNative.refuses = true;
    await draw(<AppIconScreen />);
    await fireEvent.press(screen.getByTestId('app-icons-dark'));
    await settle();
    mockNative.refuses = false;
    expect(screen.getByRole('radio', { name: 'Червона', selected: true })).toBeOnTheScreen();
  });

  it('names the new icon in the Settings row under the screen', async () => {
    mockNative.name = null;
    await draw(
      <>
        <SettingsScreen />
        <AppIconScreen />
      </>,
    );
    expect(screen.getByTestId('settings-row-app-icon')).toHaveTextContent(/Червона/);
    await fireEvent.press(screen.getByTestId('app-icons-rupor'));
    await settle();
    expect(screen.getByTestId('settings-row-app-icon')).toHaveTextContent(/Рупор/);
  });

  it('shows the row with the icon chosen in «Вигляд», and none with the switch off', async () => {
    mockNative.name = 'AppIcon-ochre';
    await draw(<SettingsScreen />);
    expect(screen.getByTestId('settings-row-app-icon')).toHaveTextContent(/Вохра/);
    await draw(<SettingsScreen />, { appIcons: false });
    expect(screen.queryByTestId('settings-row-app-icon')).toBeNull();
  });

  it('lands a link here on Settings on Android, which has none', async () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    try {
      const app = await drawAt('/settings/app-icon');
      expect(app.getPathname()).toBe('/settings');
      expect(screen.queryByTestId('app-icon-screen')).toBeNull();
    } finally {
      platform.restore();
    }
  });
});
