import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { BottomSheet } from '@slovo/ui';
import { router, Slot } from 'expo-router';
import { act, fireEvent, screen } from 'expo-router/testing-library';
import { useState } from 'react';
import { Platform, Text } from 'react-native';

import { ScreenStack } from './entries/screen-stack';
import { AppStatusBar, ScreenStatusBarOver, stackStatusBar, StatusBarOver } from './status-bar';
import { opened, testShell } from './shell/test-support';
import { renderApp } from './shell/test-app';
import { openComposition } from '@slovo/core';
import { createMemoryContentPort, loadEdition, seedUserState } from '@slovo/core/testing';
import { activeEditionFiles } from './edition/edition';
import { screenSettled } from './use-open-screen';

/** The text the phone was last told to draw in the status bar. */
const mockSetStyle = jest.fn<(style: string) => void>();
jest.mock('react-native/Libraries/Components/StatusBar/NativeStatusBarManagerAndroid', () => ({
  __esModule: true,
  default: {
    getConstants: () => ({ HEIGHT: 24 }),
    setStyle: (style: string) => {
      mockSetStyle(style);
    },
    setHidden: jest.fn(),
  },
}));

async function settle(action: () => unknown = () => undefined) {
  await act(async () => {
    await action();
    await jest.advanceTimersByTimeAsync(2000);
  });
  // React commits as the first pass ends; the status bar tells the phone an immediate later.
  await act(() => jest.advanceTimersByTimeAsync(2000));
}

/** A tab's own screen, as the Feed is: no stack of its own, with a sheet. */
function Feed() {
  const [sheet, setSheet] = useState(false);
  const [hint, setHint] = useState(false);
  return (
    <>
      <Text
        onPress={() => {
          setSheet(!sheet);
        }}
      >
        sheet
      </Text>
      <Text
        onPress={() => {
          setHint(!hint);
        }}
      >
        hint
      </Text>
      <BottomSheet
        visible={sheet}
        onClose={() => {
          setSheet(false);
        }}
      >
        <Text>in the sheet</Text>
      </BottomSheet>
      {/* As «ГОРТАЙ ПАЛЬЦЕМ»: only its own button closes it, so it draws no scrim. */}
      <BottomSheet visible={hint}>
        <Text>in the hint</Text>
      </BottomSheet>
    </>
  );
}

/** The Android app in the light Theme, on `initialUrl`. */
async function openApp(initialUrl: string, over = false) {
  const clock = { now: () => new Date('2026-11-04T09:00:00Z'), timeZone: () => 'Europe/Kyiv' };
  const userState = await seedUserState();
  const composition = await openComposition({
    content: createMemoryContentPort({ categories: [], words: [] }),
    edition: loadEdition(activeEditionFiles.config),
    userState,
    clock,
    random: { next: () => 0 },
  });
  await renderApp(
    {
      _layout: () => (
        <>
          <AppStatusBar />
          <Slot />
          {over && <StatusBarOver style="light" />}
        </>
      ),
      feed: Feed,
      'game/_layout': () => <ScreenStack />,
      'game/index': () => <Text>game</Text>,
      'game/accent': () => <ScreenStatusBarOver style="light" />,
    },
    {
      shell: testShell({ userState: opened(userState), composition: opened(composition) }),
      initialUrl,
    },
  );
  await settle();
}

const named = () =>
  screen.container.queryAll((node) => typeof node.props['statusBarStyle'] === 'string');

describe('the status bar on Android', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.replaceProperty(Platform, 'OS', 'android');
  });
  afterEach(async () => {
    // Before the real timers: the status bar clears the fake immediate it waits on as it unmounts.
    await screen.unmount();
    jest.restoreAllMocks();
    jest.useRealTimers();
    mockSetStyle.mockClear();
    screenSettled();
  });

  it('is dark over the light Theme, and light over the scrim of a sheet alone', async () => {
    await openApp('/feed');
    expect(mockSetStyle).toHaveBeenLastCalledWith('dark-content');

    await settle(() => fireEvent.press(screen.getByText('sheet')));
    expect(screen.getByText('in the sheet')).toBeOnTheScreen();
    expect(mockSetStyle).toHaveBeenLastCalledWith('light-content');

    await settle(() => fireEvent.press(screen.getByText('sheet')));
    expect(mockSetStyle).toHaveBeenLastCalledWith('dark-content');
  });

  it('stays dark over the light Theme under a sheet that draws no scrim', async () => {
    await openApp('/feed');
    await settle(() => fireEvent.press(screen.getByText('hint')));
    expect(screen.getByText('in the hint')).toBeOnTheScreen();
    expect(mockSetStyle).toHaveBeenLastCalledWith('dark-content');
  });

  it('has a style of its own over a screen on the accent, only while that screen is in view', async () => {
    await openApp('/game');
    await settle(() => {
      router.push('/game/accent');
    });
    expect(mockSetStyle).toHaveBeenLastCalledWith('light-content');

    await settle(() => {
      router.back();
    });
    expect(screen.getByText('game')).toBeOnTheScreen();
    expect(mockSetStyle).toHaveBeenLastCalledWith('dark-content');
  });

  it('is named by no screen of a stack, or react-native-screens would lighten it over the Feed', async () => {
    await openApp('/game');
    expect(screen.getByText('game')).toBeOnTheScreen();
    expect(named().length).toBe(0);
    expect(stackStatusBar('light')).toEqual({});
  });

  it('is light under the onboarding’s dark panel', async () => {
    await openApp('/feed', true);
    expect(mockSetStyle).toHaveBeenLastCalledWith('light-content');
  });
});
