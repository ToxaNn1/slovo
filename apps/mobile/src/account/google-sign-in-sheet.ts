import type { GoogleSignin } from '@react-native-google-signin/google-signin';
import type { GoogleSignInSheet } from '@slovo/core';

/** What the sheet uses of Google's sign-in SDK for React Native. */
export type GoogleSignInSdk = Pick<
  typeof GoogleSignin,
  | 'configure'
  | 'signIn'
  | 'signOut'
  | 'revokeAccess'
  | 'getCurrentUser'
  | 'hasPreviousSignIn'
  | 'signInSilently'
  | 'hasPlayServices'
>;

/**
 * The app's OAuth client at Google on the platform it runs on (ADR 0047): on
 * iOS its client id for iOS; on Android its web client id, the audience of
 * the identity token Google gives there, as Google identifies the Android app
 * itself by its package name and signing certificate.
 */
export type GoogleClient =
  | { readonly platform: 'ios'; readonly iosClientId: string }
  | { readonly platform: 'android'; readonly webClientId: string };

/** The domain of the errors iOS gives when a request finds no network or loses it. */
const NETWORK_ERROR_DOMAIN = 'NSURLErrorDomain';

/** The code Google Play services rejects with on Android when it finds no network: `CommonStatusCodes.NETWORK_ERROR`. */
const ANDROID_NETWORK_ERROR_CODE = '7';

/** Whether Google's SDK rejected with an error of the platform's networking, as React Native hands it over. */
function isNetworkError(client: GoogleClient, error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  return client.platform === 'ios'
    ? 'domain' in error && error.domain === NETWORK_ERROR_DOMAIN
    : 'code' in error && error.code === ANDROID_NETWORK_ERROR_CODE;
}

/**
 * The Core's Google sign-in sheet port (ADR 0047) on Google's sign-in SDK for
 * React Native, as the app loads it, for the app's OAuth client on the
 * platform: Google's own native sheet, configured at its first use. On
 * Android it first asks for Google Play services, without which a sign-in
 * fails as unexpected and no sheet opens. The SDK answers a dismissed sheet
 * as cancelled; an error of the network is offline, and any other error, or a
 * sign-in without an identity token, is unexpected. It asks for Google's
 * default scopes: the iOS SDK always adds `email` and `profile`, so no
 * narrower request is possible. Forgetting the sign-in signs out of the SDK,
 * which drops the Google user it keeps in the Keychain; revoking first takes
 * back the reader's grant at Google too. After a restart the SDK holds no
 * Google user until it restores the one it kept, so a revoke restores it
 * first. A failure of any of them changes nothing.
 */
export function createGoogleSignInSheet(
  sdk: GoogleSignInSdk,
  client: GoogleClient,
): GoogleSignInSheet {
  let configured = false;
  function configure() {
    if (configured) return;
    sdk.configure(
      client.platform === 'ios'
        ? { iosClientId: client.iosClientId }
        : { webClientId: client.webClientId },
    );
    configured = true;
  }
  /** Revokes the grant of the Google user the SDK holds, or of the one it kept from before a restart. */
  async function revokeGrant() {
    configure();
    if (sdk.getCurrentUser() === null && sdk.hasPreviousSignIn()) await sdk.signInSilently();
    await sdk.revokeAccess();
  }
  return {
    async signIn() {
      try {
        configure();
        if (client.platform === 'android') {
          await sdk.hasPlayServices({ showPlayServicesUpdateDialog: false });
        }
        const response = await sdk.signIn();
        if (response.type === 'cancelled') return { ok: false, reason: 'cancelled' };
        const { idToken } = response.data;
        return idToken === null ? { ok: false, reason: 'unexpected' } : { ok: true, idToken };
      } catch (error) {
        return { ok: false, reason: isNetworkError(client, error) ? 'offline' : 'unexpected' };
      }
    },
    async forget({ revoke }) {
      // Android's SDK signs out only once configured; the iOS one needs no configuring for it.
      if (client.platform === 'android') configure();
      if (revoke) await revokeGrant().catch(() => undefined);
      await sdk.signOut().catch(() => undefined);
    },
  };
}

/**
 * The sheet of a build without Google's: one without a client id, or whose
 * binary lacks the SDK's native module. A Google sign-in fails as unexpected;
 * the button that starts one stays hidden there.
 */
export const noGoogleSignInSheet: GoogleSignInSheet = {
  signIn: () => Promise.resolve({ ok: false, reason: 'unexpected' }),
  forget: () => Promise.resolve(),
};
