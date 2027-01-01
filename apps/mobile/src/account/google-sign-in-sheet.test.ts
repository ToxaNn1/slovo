import { beforeEach, describe, expect, it } from 'vitest';

import {
  createGoogleSignInSheet,
  type GoogleClient,
  type GoogleSignInSdk,
} from './google-sign-in-sheet';

/**
 * Google's sign-in SDK for React Native, faked: its sheet answers what
 * `googleSdk.signIn` answers, as the SDK's own `signIn` resolves or rejects,
 * and `googleSdk.told` keeps each sign-out and revoke the SDK was told,
 * which answer what `googleSdk.forgets` answers.
 */
const googleSdk = {
  signIn: (): Promise<unknown> => Promise.resolve({ type: 'cancelled', data: null }),
  forgets: (): Promise<null> => Promise.resolve(null),
  told: [] as string[],
  /** The Google user the SDK holds this run, and whether it kept one in the Keychain from before. */
  currentUser: null as object | null,
  previousSignIn: false,
  /** What the SDK was configured with, last first. */
  configured: [] as unknown[],
  /** What the SDK answers when asked for Google Play services, as Android's does. */
  playServices: (): Promise<boolean> => Promise.resolve(true),
};
const GoogleSignin = {
  configure: (options: unknown) => {
    googleSdk.told.push('configure');
    googleSdk.configured.unshift(options);
  },
  hasPlayServices: () => {
    googleSdk.told.push('hasPlayServices');
    return googleSdk.playServices();
  },
  signIn: () => googleSdk.signIn(),
  getCurrentUser: () => googleSdk.currentUser,
  hasPreviousSignIn: () => googleSdk.previousSignIn,
  signInSilently: () => {
    googleSdk.told.push('signInSilently');
    googleSdk.currentUser = {};
    return Promise.resolve({ type: 'success', data: {} });
  },
  signOut: () => {
    googleSdk.told.push('signOut');
    return googleSdk.forgets();
  },
  revokeAccess: () => {
    googleSdk.told.push('revokeAccess');
    return googleSdk.forgets();
  },
} as unknown as GoogleSignInSdk;

/** A rejection of Google's SDK on iOS, as React Native hands over the native error. */
const sdkError = (domain: string, code: string) =>
  Object.assign(new Error(`${domain} ${code}`), { domain, code });

/** A client id of the shape Google gives an iOS app; no real one. */
const CLIENT_ID = '123456789012-test.apps.googleusercontent.com';
/** A client id of the shape Google gives a web application, as the Android app asks with; no real one. */
const WEB_CLIENT_ID = '123456789012-web.apps.googleusercontent.com';

const IOS: GoogleClient = { platform: 'ios', iosClientId: CLIENT_ID };
const ANDROID: GoogleClient = { platform: 'android', webClientId: WEB_CLIENT_ID };

/** A rejection of Google's SDK on Android, as React Native hands over the native error. */
const androidError = (code: string) => Object.assign(new Error(code), { code });

beforeEach(() => {
  googleSdk.forgets = () => Promise.resolve(null);
  googleSdk.told = [];
  googleSdk.currentUser = null;
  googleSdk.previousSignIn = false;
  googleSdk.configured = [];
  googleSdk.playServices = () => Promise.resolve(true);
});

describe("Google's own sign-in sheet behind «Увійти через Google»", () => {
  it('asks Google for a token for the iOS client id on iOS, and signs in without Google Play services', async () => {
    const sheet = createGoogleSignInSheet(GoogleSignin, IOS);
    googleSdk.signIn = () =>
      Promise.resolve({ type: 'success', data: { idToken: 'google-id-token:anna@mail.com' } });

    await expect(sheet.signIn()).resolves.toEqual({
      ok: true,
      idToken: 'google-id-token:anna@mail.com',
    });
    expect(googleSdk.configured).toEqual([{ iosClientId: CLIENT_ID }]);
    expect(googleSdk.told).not.toContain('hasPlayServices');
  });

  const googleSheet = createGoogleSignInSheet(GoogleSignin, IOS);

  it("hands the Account the identity token from Google's sheet", async () => {
    googleSdk.signIn = () =>
      Promise.resolve({
        type: 'success',
        data: { idToken: 'google-id-token:anna@mail.com', user: { email: 'anna@mail.com' } },
      });

    await expect(googleSheet.signIn()).resolves.toEqual({
      ok: true,
      idToken: 'google-id-token:anna@mail.com',
    });
  });

  it('answers cancelled when the reader dismisses the sheet', async () => {
    googleSdk.signIn = () => Promise.resolve({ type: 'cancelled', data: null });

    await expect(googleSheet.signIn()).resolves.toEqual({ ok: false, reason: 'cancelled' });
  });

  it('answers offline when the sheet finds no network', async () => {
    googleSdk.signIn = () => Promise.reject(sdkError('NSURLErrorDomain', '-1009'));

    await expect(googleSheet.signIn()).resolves.toEqual({ ok: false, reason: 'offline' });
  });

  it('answers unexpected when the sheet fails otherwise', async () => {
    googleSdk.signIn = () => Promise.reject(sdkError('com.google.GIDSignIn', '-2'));

    await expect(googleSheet.signIn()).resolves.toEqual({ ok: false, reason: 'unexpected' });
  });

  it('answers unexpected when Google signs in without an identity token', async () => {
    googleSdk.signIn = () =>
      Promise.resolve({
        type: 'success',
        data: { idToken: null, user: { email: 'anna@mail.com' } },
      });

    await expect(googleSheet.signIn()).resolves.toEqual({ ok: false, reason: 'unexpected' });
  });

  it('signs out of Google when the Session ends, and revokes the grant too when the Account is deleted', async () => {
    await googleSheet.signIn();
    await googleSheet.forget({ revoke: false });
    expect(googleSdk.told).toEqual(['signOut']);

    // Signed in this run: the SDK is configured and holds the Google user.
    googleSdk.told = [];
    googleSdk.currentUser = {};
    await googleSheet.forget({ revoke: true });
    expect(googleSdk.told).toEqual(['revokeAccess', 'signOut']);
  });

  it('signs out of Google after a restart with no configuring, which iOS does not need', async () => {
    const afterRestart = createGoogleSignInSheet(GoogleSignin, IOS);

    await afterRestart.forget({ revoke: false });

    expect(googleSdk.told).toEqual(['signOut']);
  });

  it('restores the sign-in kept from before a restart, then revokes the grant and signs out', async () => {
    const afterRestart = createGoogleSignInSheet(GoogleSignin, IOS);
    googleSdk.previousSignIn = true;

    await afterRestart.forget({ revoke: true });

    expect(googleSdk.told).toEqual(['configure', 'signInSilently', 'revokeAccess', 'signOut']);
  });

  it('revokes with nothing to restore when Google kept no sign-in', async () => {
    const afterRestart = createGoogleSignInSheet(GoogleSignin, IOS);

    await afterRestart.forget({ revoke: true });

    expect(googleSdk.told).toEqual(['configure', 'revokeAccess', 'signOut']);
  });

  it("goes on when Google's SDK fails to forget the sign-in", async () => {
    googleSdk.forgets = () => Promise.reject(sdkError('NSURLErrorDomain', '-1009'));

    await expect(googleSheet.forget({ revoke: false })).resolves.toBeUndefined();
    await expect(googleSheet.forget({ revoke: true })).resolves.toBeUndefined();
  });
});

describe('«Увійти через Google» on Android', () => {
  const googleSheet = createGoogleSignInSheet(GoogleSignin, ANDROID);

  it('hands the Account the token Google gives for the web client id, after checking Google Play services', async () => {
    googleSdk.signIn = () =>
      Promise.resolve({
        type: 'success',
        data: { idToken: 'google-id-token:anna@mail.com', user: { email: 'anna@mail.com' } },
      });

    await expect(googleSheet.signIn()).resolves.toEqual({
      ok: true,
      idToken: 'google-id-token:anna@mail.com',
    });
    expect(googleSdk.configured).toEqual([{ webClientId: WEB_CLIENT_ID }]);
    expect(googleSdk.told).toEqual(['configure', 'hasPlayServices']);
  });

  it('answers unexpected on a phone without Google Play services, and opens no sheet', async () => {
    let sheetOpened = false;
    googleSdk.playServices = () => Promise.reject(androidError('PLAY_SERVICES_NOT_AVAILABLE'));
    googleSdk.signIn = () => {
      sheetOpened = true;
      return Promise.resolve({ type: 'success', data: { idToken: 'google-id-token:x' } });
    };

    await expect(googleSheet.signIn()).resolves.toEqual({ ok: false, reason: 'unexpected' });
    expect(sheetOpened).toBe(false);
  });

  it('answers cancelled when the reader dismisses the sheet', async () => {
    googleSdk.signIn = () => Promise.resolve({ type: 'cancelled', data: null });

    await expect(googleSheet.signIn()).resolves.toEqual({ ok: false, reason: 'cancelled' });
  });

  it("answers offline on Google's network error", async () => {
    googleSdk.signIn = () => Promise.reject(androidError('7'));

    await expect(googleSheet.signIn()).resolves.toEqual({ ok: false, reason: 'offline' });
  });

  it('answers unexpected when the sheet fails otherwise, such as a client id Google does not know', async () => {
    googleSdk.signIn = () => Promise.reject(androidError('10'));

    await expect(googleSheet.signIn()).resolves.toEqual({ ok: false, reason: 'unexpected' });
  });

  it('configures the SDK before it signs out of Google when the Session ends after a restart', async () => {
    const afterRestart = createGoogleSignInSheet(GoogleSignin, ANDROID);

    await afterRestart.forget({ revoke: false });

    expect(googleSdk.told).toEqual(['configure', 'signOut']);
    expect(googleSdk.configured).toEqual([{ webClientId: WEB_CLIENT_ID }]);
  });

  it('signs out of Google when the Session ends, and revokes the grant too when the Account is deleted', async () => {
    const afterRestart = createGoogleSignInSheet(GoogleSignin, ANDROID);
    googleSdk.previousSignIn = true;

    await afterRestart.forget({ revoke: true });

    expect(googleSdk.told).toEqual(['configure', 'signInSilently', 'revokeAccess', 'signOut']);
    expect(googleSdk.configured).toEqual([{ webClientId: WEB_CLIENT_ID }]);
  });
});
