import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, screen } from '@testing-library/react-native';
import { Linking, Text } from 'react-native';

import { editionStrings } from '../edition/edition';
import { editionAtLaunch as edition } from '../edition/edition-at-launch';
import { switchedTo, testShell } from '../shell/test-support';
import { renderApp as renderInApp } from '../shell/test-app';
import { ForceUpdateGate } from './force-update';
import { storeAddress } from '../edition/store-link';

/** The notch and the home indicator of an iPhone with Face ID. */
const insets = { top: 47, left: 0, right: 0, bottom: 34 };

/** The build the tests run as. */
const device = { appVersion: '1.0.0', platform: 'ios' } as const;

type Minimums = Parameters<typeof switchedTo>[1];

function renderApp(
  minimums: Minimums,
  {
    colorScheme = 'light',
    on = edition,
  }: { colorScheme?: 'light' | 'dark'; on?: typeof edition } = {},
) {
  return renderInApp(
    <ForceUpdateGate device={device}>
      <Text testID="feed">Feed</Text>
    </ForceUpdateGate>,
    {
      shell: testShell({ remoteSwitches: switchedTo(on, minimums) }),
      settings: { theme: colorScheme },
      insets,
    },
  );
}

const { forceUpdate: texts } = editionStrings;

afterEach(() => {
  jest.restoreAllMocks();
});

describe('The force update', () => {
  it('blocks the Feed below the hard minimum, with the store button', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderApp({ ios: { soft: '2.0.0', hard: '2.0.0' } });

    expect(screen.getByTestId('force-update-blocking')).toBeOnTheScreen();
    expect(screen.getByText(texts.title)).toBeOnTheScreen();
    expect(screen.getByText(texts.body)).toBeOnTheScreen();
    expect(screen.queryByTestId('feed')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('force-update-blocking-retry'));
    expect(openURL).toHaveBeenCalledWith(storeAddress('ios'));
  });

  it('draws nothing with no minimums in the kept answer', async () => {
    await renderApp({});

    expect(screen.getByTestId('feed')).toBeOnTheScreen();
    expect(screen.queryByTestId('force-update-blocking')).not.toBeOnTheScreen();
  });

  it('draws nothing while its Feature Switch is off', async () => {
    const off: typeof edition = {
      ...edition,
      isFeatureEnabled: (feature) => feature !== 'forceUpdate' && edition.isFeatureEnabled(feature),
    };
    await renderApp({ ios: { hard: '2.0.0' } }, { on: off });

    expect(screen.getByTestId('feed')).toBeOnTheScreen();
    expect(screen.queryByTestId('force-update-blocking')).not.toBeOnTheScreen();
  });

  it.each(['light', 'dark'] as const)(
    'draws the same texts in the %s Theme',
    async (colorScheme) => {
      await renderApp({ ios: { hard: '2.0.0' } }, { colorScheme });
      expect(screen.getByText(texts.title)).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: texts.button })).toBeOnTheScreen();
    },
  );
});

describe('The store link', () => {
  const store = { name: 'SLOVO', bundleId: 'app.slovo.uk', appStoreConnectAppId: '6740000000' };

  it('names the app by its App Store Connect id on iOS, or searches its name until it has one', () => {
    expect(storeAddress('ios', store)).toBe('https://apps.apple.com/app/id6740000000');
    expect(storeAddress('ios', { ...store, appStoreConnectAppId: '' })).toBe(
      'https://apps.apple.com/search?term=SLOVO',
    );
  });

  it('names the app by its bundle id on Android', () => {
    expect(storeAddress('android', store)).toBe(
      'https://play.google.com/store/apps/details?id=app.slovo.uk',
    );
  });
});
