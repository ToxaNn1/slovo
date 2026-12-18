import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  createAppleSignInSheet,
  noAppleSignInSheet,
  type AppleAuthenticationModule,
} from './apple-sign-in-sheet';

/** SHA-256 of the raw nonce in hex, as Apple should be handed it. */
const hashOf = (nonce: string) => createHash('sha256').update(nonce).digest('hex');

/** The device's source of nonces, faked: `nonce-1`, `nonce-2` and so on. */
function nonces() {
  let made = 0;
  return () => {
    made += 1;
    return `nonce-${String(made)}`;
  };
}

/** The sheet on the faked module, with its own fake nonces. */
const sheetOn = (module: AppleAuthenticationModule) =>
  createAppleSignInSheet(module, { newNonce: nonces() });

/** A rejection of Expo's Apple authentication module, with the code it names. */
const moduleError = (code: string) => Object.assign(new Error(code), { code });

/** Expo's Apple authentication module, faked: `signInAsync` answers what the test says, and keeps what it was asked for. */
function appleModule(signInAsync: () => Promise<unknown>) {
  const asked: unknown[] = [];
  const module = {
    AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
    signInAsync: (options: unknown) => {
      asked.push(options);
      return signInAsync();
    },
  } as unknown as AppleAuthenticationModule;
  return { module, asked };
}

describe("Apple's own sign-in sheet behind «Увійти через Apple»", () => {
  it("hands the Account the identity token from Apple's sheet with a raw nonce, asking for the email alone and handing Apple the nonce's hash", async () => {
    const { module, asked } = appleModule(() =>
      Promise.resolve({
        user: '001234.abc',
        identityToken: 'apple-id-token:anna@mail.com',
        authorizationCode: 'code',
        email: 'anna@mail.com',
      }),
    );

    await expect(sheetOn(module).signIn()).resolves.toEqual({
      ok: true,
      idToken: 'apple-id-token:anna@mail.com',
      nonce: 'nonce-1',
    });
    expect(asked).toEqual([{ requestedScopes: [1], nonce: hashOf('nonce-1') }]);
  });

  it('makes a fresh nonce for every sign-in', async () => {
    const { module, asked } = appleModule(() =>
      Promise.resolve({ user: '001234.abc', identityToken: 'token', authorizationCode: 'code' }),
    );
    const sheet = sheetOn(module);

    await expect(sheet.signIn()).resolves.toMatchObject({ nonce: 'nonce-1' });
    await expect(sheet.signIn()).resolves.toMatchObject({ nonce: 'nonce-2' });
    expect(asked).toEqual([
      { requestedScopes: [1], nonce: hashOf('nonce-1') },
      { requestedScopes: [1], nonce: hashOf('nonce-2') },
    ]);
  });

  it('answers cancelled when the reader dismisses the sheet', async () => {
    const { module } = appleModule(() => Promise.reject(moduleError('ERR_REQUEST_CANCELED')));

    await expect(sheetOn(module).signIn()).resolves.toEqual({
      ok: false,
      reason: 'cancelled',
    });
  });

  it('answers unexpected when the sheet fails otherwise', async () => {
    const { module } = appleModule(() => Promise.reject(moduleError('ERR_REQUEST_FAILED')));

    await expect(sheetOn(module).signIn()).resolves.toEqual({
      ok: false,
      reason: 'unexpected',
    });
  });

  it('answers unexpected when Apple signs in without an identity token', async () => {
    const { module } = appleModule(() =>
      Promise.resolve({ user: '001234.abc', identityToken: null, authorizationCode: 'code' }),
    );

    await expect(sheetOn(module).signIn()).resolves.toEqual({
      ok: false,
      reason: 'unexpected',
    });
  });
});

describe("Apple's sheet again before an Account with Apple is deleted", () => {
  it("hands the Account Apple's fresh authorization code, asking for nothing more", async () => {
    const { module, asked } = appleModule(() =>
      Promise.resolve({
        user: '001234.abc',
        identityToken: 'token',
        authorizationCode: 'fresh-code',
      }),
    );

    await expect(sheetOn(module).authorize()).resolves.toEqual({
      ok: true,
      authorizationCode: 'fresh-code',
    });
    expect(asked).toEqual([{ requestedScopes: [] }]);
  });

  it('answers cancelled when the reader dismisses the sheet', async () => {
    const { module } = appleModule(() => Promise.reject(moduleError('ERR_REQUEST_CANCELED')));

    await expect(sheetOn(module).authorize()).resolves.toEqual({
      ok: false,
      reason: 'cancelled',
    });
  });

  it('answers unavailable on a device with no Apple sheet', async () => {
    const { module } = appleModule(() => Promise.reject(moduleError('ERR_UNAVAILABLE')));

    await expect(sheetOn(module).authorize()).resolves.toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it('answers unexpected when the sheet fails otherwise, or Apple hands out no code', async () => {
    const failing = appleModule(() => Promise.reject(moduleError('ERR_REQUEST_FAILED')));
    const codeless = appleModule(() =>
      Promise.resolve({ user: '001234.abc', identityToken: 'token', authorizationCode: null }),
    );

    await expect(sheetOn(failing.module).authorize()).resolves.toEqual({
      ok: false,
      reason: 'unexpected',
    });
    await expect(sheetOn(codeless.module).authorize()).resolves.toEqual({
      ok: false,
      reason: 'unexpected',
    });
  });

  it('answers unavailable in a build without the module', async () => {
    await expect(noAppleSignInSheet.authorize()).resolves.toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });
});
