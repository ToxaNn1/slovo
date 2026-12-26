import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { supportCodeOf } from '@slovo/contracts';
import { openFeedback, type Edition, type FeatureSwitch } from '@slovo/core';
import { createFakeBackend, loadEdition } from '@slovo/core/testing';
import * as Clipboard from 'expo-clipboard';
import { Stack } from 'expo-router';
import { act, fireEvent, screen } from 'expo-router/testing-library';
import { Linking } from 'react-native';

import HelpScreen from '../app/settings/help';
import { activeEditionFiles, appStore } from '../edition/edition';
import { renderApp } from '../shell/test-app';
import { opened, switchedTo, TEST_INSTALL_ID, testShell } from '../shell/test-support';

const { config } = activeEditionFiles;
const clock = { now: () => new Date('2026-12-26T09:00:00Z'), timeZone: () => 'Europe/Kyiv' };

/** The UA Edition as it ships, with the Feature Switches named set as given. */
function editionWith(switches: Partial<Record<FeatureSwitch, boolean>>): Edition {
  const { featureSwitches, ...rest } = config as { featureSwitches: Record<string, string> };
  const states = Object.fromEntries(
    Object.entries(switches).map(([name, on]) => [name, on ? 'on' : 'off']),
  );
  return loadEdition({ ...rest, featureSwitches: { ...featureSwitches, ...states } });
}

/** Settings › «Допомога» as the app routes to it, with Feedback sent to a fake backend. */
async function renderHelp(switches: Partial<Record<FeatureSwitch, boolean>> = {}) {
  const shipped = editionWith(switches);
  const server = createFakeBackend();
  const base = testShell({
    composition: opened(await testShell().composition.opened()),
    remoteSwitches: switchedTo(shipped),
  });
  const feedback = openFeedback({
    userState: await base.userState.opened(),
    backend: server.backend,
    edition: shipped,
    appVersion: '1.1.0',
    deviceModel: 'iPhone 15',
    supportCode: supportCodeOf(TEST_INSTALL_ID),
    clock,
    schedule: () => () => undefined,
    random: { next: () => 0 },
  });
  const shell = { ...base, feedback: opened(feedback) };
  await renderApp(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      'settings/help': HelpScreen,
    },
    { shell, initialUrl: '/settings/help' },
  );
  return server;
}

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(() => Promise.resolve(true)),
}));

/** Lets the taps' promises run, short of the toasts' timeout. */
const settle = () => act(() => jest.advanceTimersByTimeAsync(0));

beforeEach(() => {
  jest.mocked(Clipboard.setStringAsync).mockClear();
});

// Plan point 11 (owner 26.12); ADR 0245.
describe('Settings › «Допомога»', () => {
  it("shows the device's Support code and copies it at a tap, a toast saying so", async () => {
    await renderHelp();
    const code = supportCodeOf(TEST_INSTALL_ID);

    expect(screen.getByTestId('help-support-code')).toHaveTextContent(new RegExp(code));
    await fireEvent.press(screen.getByTestId('help-support-code'));
    await settle();

    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(code);
    expect(screen.getByText('Код скопійовано')).toBeTruthy();
  });

  it('sends what the form «Побажання» says, with the Support code, and thanks the reader', async () => {
    const server = await renderHelp();

    await fireEvent.press(screen.getByRole('button', { name: 'Написати нам' }));
    await fireEvent.changeText(
      screen.getByTestId('feedback-sheet-text'),
      'Додайте темну іконку застосунку.',
    );
    await fireEvent.press(screen.getByTestId('feedback-sheet-send'));
    await settle();

    expect(screen.getByText('Дякуємо! Ми все прочитаємо.')).toBeTruthy();
    expect(server.feedback.received).toEqual([
      expect.objectContaining({
        kind: 'idea',
        text: 'Додайте темну іконку застосунку.',
        supportCode: supportCodeOf(TEST_INSTALL_ID),
      }),
    ]);
  });

  it('offers no «Написати нам» while Feedback is off', async () => {
    await renderHelp({ feedback: false });

    expect(screen.queryByRole('button', { name: 'Написати нам' })).toBeNull();
    expect(screen.getByTestId('help-support-code')).toBeTruthy();
  });

  it("opens the app's review page in the App Store on «Оцінити в App Store»", async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderHelp();

    await fireEvent.press(screen.getByRole('button', { name: 'Оцінити в App Store' }));

    expect(openURL).toHaveBeenCalledWith(
      appStore.appStoreConnectAppId === ''
        ? `https://apps.apple.com/search?term=${encodeURIComponent(appStore.name)}`
        : `https://apps.apple.com/app/id${appStore.appStoreConnectAppId}?action=write-review`,
    );
    openURL.mockRestore();
  });
});
