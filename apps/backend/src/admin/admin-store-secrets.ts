import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';

import type { SecretVault } from '@slovo/server-core';

/** The SHA-256 of a token, in hex: what the admin's tables keep instead of the token. */
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** HMAC-SHA1, the hash of the admin's TOTP. */
export const hmacSha1 = (key: Uint8Array, message: Uint8Array) =>
  new Uint8Array(createHmac('sha1', key).update(message).digest());

/**
 * Seals the admin's TOTP secrets (AES-256-GCM) with a key derived from the
 * backend's secret, so a copy of the database alone signs no one in.
 */
export function createSecretVault(secret: string): SecretVault {
  const key = createHmac('sha256', secret).update('admin-totp').digest();
  return {
    seal(plain) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const sealed = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
      return [iv, cipher.getAuthTag(), sealed].map((part) => part.toString('base64url')).join('.');
    },
    open(sealed) {
      const [iv = '', tag = '', body = ''] = sealed.split('.');
      try {
        // A tag of exactly 16 bytes: GCM would otherwise check a shorter one.
        const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'), {
          authTagLength: 16,
        });
        decipher.setAuthTag(Buffer.from(tag, 'base64url'));
        return Buffer.concat([
          decipher.update(Buffer.from(body, 'base64url')),
          decipher.final(),
        ]).toString('utf8');
      } catch {
        // The tag fails or is cut short: another key sealed it, as before
        // `AUTH_SECRET` was rotated, or the value was changed or never sealed.
        return undefined;
      }
    },
  };
}
