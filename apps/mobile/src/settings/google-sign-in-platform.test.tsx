import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { createMemorySessionStore, openAccount, systemRandom } from '@slovo/core';
import {
  createFakeAppleSignInSheet,
  createFakeBackend,
  createFakeGoogleSignInSheet,
  seedUserState,
} from '@slovo/core/testing';
import { EditionProvider } from '@slovo/ui';
import { act, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { editionAtLaunch as edition } from '../edition/edition-at-launch';
import { editionStrings } from '../edition/edition';
import { openOnce } from '../opening';
import { renderInGestureRoot } from '../shell/test-render';
import { AccountScreen } from './account-screen';

// A binary with Google's sign-in module: the device has it, and its SDK is a fake.
jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: { configure: () => undefined },
}));
jest.mock('../device/device-native-modules', () => {
  const { nativeModules } = jest.requireActual<typeof import('../device/device-native-modules')>(
    '../device/device-native-modules',
  );
  return {
    nativeModules: {
      ...nativeModules,
      load: <T,>(name: Parameters<typeof nativeModules.load>[0], require: () => T) =>
        name === 'googleSignIn' ? require() : nativeModules.load(name, require),
    },
  };
});
// Node has `Intl.PluralRules` already, which the polyfill adds on Hermes.
jest.mock('../shell/intl-polyfill', () => ({}));

/** Client ids of the shapes Google gives; no real ones. */
const IOS_CLIENT_ID = '123456789012-ios.apps.googleusercontent.com';
const WEB_CLIENT_ID = '123456789012-web.apps.googleusercontent.com';

/** The time stands still: no countdown runs on the signed-out screen. */
const clock = { now: () => new Date('2026-10-25T09:00:00Z'), timeZone: () => 'Europe/Kyiv' };

type Os = 'ios' | 'android';

/**
 * The Google client id the device's account reads on the platform, from a
 * build with these variables, as the app starts there.
 */
function googleClientIdOn(os: Os, variables: Record<string, string>): string | undefined {
  const saved = { ...process.env };
  Object.assign(process.env, {
    EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: '',
    EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: '',
    ...variables,
  });
  let clientId: string | undefined;
  jest.isolateModules(() => {
    const native = jest.requireActual<typeof import('react-native')>('react-native');
    jest.replaceProperty(native.Platform, 'OS', os);
    clientId = jest.requireActual<typeof import('../account/device-account')>(
      '../account/device-account',
    ).googleClientId;
  });
  process.env = saved;
  return clientId;
}

/** The signed-out SLOVO ID screen on the platform, from a build with these variables. */
async function signInScreenOn(os: Os, variables: Record<string, string>) {
  const googleClientId = googleClientIdOn(os, variables);
  jest.replaceProperty(Platform, 'OS', os);
  const opening = openOnce(
    async () =>
      openAccount({
        backend: createFakeBackend().backend,
        edition: { id: 'uk', isFeatureEnabled: () => false },
        googleSheet: createFakeGoogleSignInSheet(),
        appleSheet: createFakeAppleSignInSheet(),
        sessions: createMemorySessionStore(),
        userState: await seedUserState(),
        clock,
        schedule: (run) => {
          run();
          return () => undefined;
        },
        random: systemRandom,
      }),
    { onError: jest.fn() },
  );
  await opening.opened();
  await renderInGestureRoot(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 47, left: 0, right: 0, bottom: 34 },
      }}
    >
      <EditionProvider edition={edition} strings={editionStrings}>
        <AccountScreen
          opening={opening}
          back={{ label: editionStrings.settings.title, onPress: jest.fn() }}
          signIn={{ edition, googleClientId, appleModule: false }}
        />
      </EditionProvider>
    </SafeAreaProvider>,
  );
  await act(() => Promise.resolve());
}

const googleButton = () =>
  screen.queryByRole('button', { name: editionStrings.account.signInWithGoogle });

afterEach(() => {
  jest.restoreAllMocks();
});

describe('«Увійти через Google» on the SLOVO ID screen', () => {
  it('shows on iOS in a build with the iOS client id', async () => {
    await signInScreenOn('ios', { EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: IOS_CLIENT_ID });

    expect(edition.isFeatureEnabled('googleSignIn')).toBe(true);
    expect(googleButton()).toBeOnTheScreen();
  });

  it('stays hidden on iOS in a build with only the web client id', async () => {
    await signInScreenOn('ios', { EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: WEB_CLIENT_ID });

    expect(screen.getByTestId('account-email')).toBeOnTheScreen();
    expect(googleButton()).not.toBeOnTheScreen();
  });

  it('shows on Android in a build with the web client id', async () => {
    await signInScreenOn('android', { EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: WEB_CLIENT_ID });

    expect(googleButton()).toBeOnTheScreen();
  });

  it('stays hidden on Android in a build with only the iOS client id', async () => {
    await signInScreenOn('android', { EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: IOS_CLIENT_ID });

    expect(screen.getByTestId('account-email')).toBeOnTheScreen();
    expect(googleButton()).not.toBeOnTheScreen();
  });
});
