import { openAccount, type Account } from '@slovo/core';
import { uuid } from 'expo';
import { Platform } from 'react-native';

import { nativeModules } from '../device/device-native-modules';
import type { DevicePorts } from '../shell-value';
import { createAppleSignInSheet, noAppleSignInSheet } from './apple-sign-in-sheet';
import {
  createGoogleSignInSheet,
  noGoogleSignInSheet,
  type GoogleClient,
} from './google-sign-in-sheet';
import { createSessionStore } from './session-store';

/**
 * `expo-secure-store`, or undefined while the installed binary lacks it (a dev
 * client built before the 0.7 batch). It is required here and nowhere else:
 * a static import would stop the app at start.
 */
const keychain = nativeModules.load(
  'keychain',
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  () => require('expo-secure-store') as typeof import('expo-secure-store'),
);

type GoogleSdkModule = typeof import('@react-native-google-signin/google-signin');

/** The build's Google client id for this platform: its iOS one on iOS, its web one on Android. */
const clientId =
  Platform.OS === 'android'
    ? process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID
    : process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

/**
 * Google's sign-in SDK, or undefined while the installed binary lacks its
 * native module (a dev client built before the 0.8.9 batch). Like the
 * Keychain, it is required here and nowhere else.
 */
const googleSdk = nativeModules.load(
  'googleSignIn',
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  () => (require('@react-native-google-signin/google-signin') as GoogleSdkModule).GoogleSignin,
);

/**
 * The build's Google client id for this platform (ADR 0047), from its
 * environment and never the repository: the one for iOS on iOS, the web one
 * on Android. Undefined when the build has none or its binary lacks Google's
 * SDK; «Увійти через Google» shows only with one.
 */
export const googleClientId: string | undefined =
  clientId === undefined || clientId === '' || googleSdk === undefined ? undefined : clientId;

/**
 * The Google sign-in sheet of this device: Google's own, for the build's
 * client id, or the sheet of a build without Google's.
 */
const googleSignInSheet =
  googleClientId === undefined || googleSdk === undefined
    ? noGoogleSignInSheet
    : createGoogleSignInSheet(googleSdk, googleClientOf(googleClientId));

/** The app's OAuth client at Google on this platform, by its client id there. */
function googleClientOf(id: string): GoogleClient {
  return Platform.OS === 'android'
    ? { platform: 'android', webClientId: id }
    : { platform: 'ios', iosClientId: id };
}

type AppleAuthenticationModule = typeof import('expo-apple-authentication');

/**
 * Expo's Apple authentication module, or undefined while the installed binary
 * lacks its native module (a dev client built before the 0.9 batch). Like
 * the Keychain, it is required here and nowhere else.
 */
const appleAuthentication = nativeModules.load(
  'appleSignIn',
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  () => require('expo-apple-authentication') as AppleAuthenticationModule,
);

/**
 * Whether this build signs in with Apple (ADR 0047): its binary has Expo's
 * Apple authentication module. «Увійти через Apple» shows only then, on iOS.
 */
export const hasAppleSignIn = appleAuthentication !== undefined;

/**
 * A fresh nonce for an Apple sign-in: two version 4 UUIDs from Expo's native
 * generator, which draws on the system's cryptographic randomness, so 244
 * random bits every build already has.
 */
const newAppleNonce = () => `${uuid.v4()}${uuid.v4()}`.replaceAll('-', '');

/** The Apple sign-in sheet of this device: Apple's own, or the sheet of a build without the module. */
const appleSignInSheet =
  appleAuthentication === undefined
    ? noAppleSignInSheet
    : createAppleSignInSheet(appleAuthentication, { newNonce: newAppleNonce });

/**
 * Opens the reader's Account over the device ports, once per app run apart
 * from the composition; the Shell opens it only when the
 * Edition's `account` switch is on. Its Session is in the Keychain, or in
 * memory while the binary lacks it. When the Keychain can't be read, the
 * opening fails with a retry, so a Session kept there is never shadowed by
 * one in memory. It opens after the user state, whose installed marker tells
 * a Session of this install from one an earlier install left in the Keychain.
 */
export function openDeviceAccount(ports: DevicePorts): Promise<Account> {
  return openAccount({
    ...ports,
    googleSheet: googleSignInSheet,
    appleSheet: appleSignInSheet,
    sessions: createSessionStore(keychain),
  });
}
