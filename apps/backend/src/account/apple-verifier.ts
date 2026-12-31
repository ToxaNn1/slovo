import { createHash, timingSafeEqual } from 'node:crypto';

import type { AppleVerifier, Clock } from '@slovo/server-core';

import { publishedKeys, verifiedClaims } from './identity-token-keys';

/** Where Apple publishes the keys it signs identity tokens with. */
const APPLE_KEYS_URL = new URL('https://appleid.apple.com/auth/keys');

/** Who issues Apple identity tokens. */
const APPLE_ISSUER = 'https://appleid.apple.com';

/** An address Apple hosts: of iCloud Mail, under any of its names, or a private relay one. */
const APPLE_HOSTED = /@(?:icloud\.com|me\.com|mac\.com|privaterelay\.appleid\.com)$/i;

/** How old a token may be: the app sends it the moment Apple's sheet answers. */
const MAX_TOKEN_AGE = '10m';

/** Whether Apple verified the email: it writes the claim as a string or a boolean. */
const isVerified = (claim: unknown) => claim === true || claim === 'true';

/** Whether the token's nonce claim is SHA-256, in hex, of the raw nonce the app sent. */
function carriesHashOf(claim: unknown, nonce: string): boolean {
  if (typeof claim !== 'string') return false;
  const expected = Buffer.from(createHash('sha256').update(nonce).digest('hex'));
  const carried = Buffer.from(claim);
  return carried.length === expected.length && timingSafeEqual(carried, expected);
}

/**
 * The Apple verifier (ADR 0047): it checks the token's signature against
 * Apple's published keys, which it keeps for as long as Apple says, its
 * issuer, its expiry, that it was issued at most ten minutes ago, and its
 * audience against the app's bundle id, which is SLOVO's client id at
 * Apple. Apple must have verified the email claim, which is the Account's
 * email, a private relay address included. With the raw nonce the app sent,
 * the token's nonce must be its SHA-256 in hex; a token from an app that
 * sends none still passes until stage 2 of #2736 requires it. When Apple's
 * keys can't be fetched, it fails: that is no fault of the token.
 */
export function createAppleVerifier({
  fetch = globalThis.fetch,
  clock,
}: {
  /** How Apple's keys are fetched; the global `fetch` unless given. */
  readonly fetch?: typeof globalThis.fetch;
  /** The time the keys expire by and the token's expiry is checked at. */
  readonly clock: Clock;
}): AppleVerifier {
  const keys = publishedKeys(APPLE_KEYS_URL, fetch, clock);
  return {
    async verify(idToken, bundleId, nonce) {
      const claims = await verifiedClaims(
        idToken,
        keys,
        { issuer: APPLE_ISSUER, audience: bundleId, maxTokenAge: MAX_TOKEN_AGE },
        clock,
      );
      if (typeof claims === 'string') return { ok: false, reason: claims };
      const { sub, email } = claims;
      if (
        typeof sub !== 'string' ||
        typeof email !== 'string' ||
        !isVerified(claims['email_verified']) ||
        (nonce !== undefined && !carriesHashOf(claims['nonce'], nonce))
      ) {
        return { ok: false, reason: 'invalid-token' };
      }
      return { ok: true, identity: { subject: sub, email, emailHosted: APPLE_HOSTED.test(email) } };
    },
  };
}
