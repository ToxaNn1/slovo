import { randomBytes, scrypt, scryptSync, timingSafeEqual, type ScryptOptions } from 'node:crypto';

/** scrypt's cost: 2^15 rounds, 32 MB of memory, a tenth of a second. */
const N = 32768;
const R = 8;
const P = 1;
const MAX_MEMORY = 64 * 1024 * 1024;
const LENGTH = 32;

/** A studio password as its environment variable keeps it: `scrypt$N$r$p$salt$hash`. */
export function hashStudioPassword(password: string, salt = randomBytes(16)): string {
  const hash = scryptSync(password.normalize('NFC'), salt, LENGTH, {
    N,
    r: R,
    p: P,
    maxmem: MAX_MEMORY,
  });
  return ['scrypt', N, R, P, salt.toString('base64url'), hash.toString('base64url')].join('$');
}

/** Whether a well-formed hash has the right shape: config refuses any other at start. */
export const STUDIO_HASH_PATTERN = /^scrypt\$\d+\$\d+\$\d+\$[\w-]{16,}\$[\w-]{40,}$/;

/** scrypt off the event loop, in libuv's pool: a sign-in from anyone runs it. */
const scryptAsync = (password: string, salt: Buffer, length: number, options: ScryptOptions) =>
  new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, length, options, (error, key) => {
      if (error === null) resolve(key);
      else reject(error);
    });
  });

/** Whether the password is the one of the hash, in time that does not tell how close it was. */
export async function isStudioPassword(password: string, hash: string): Promise<boolean> {
  const [kind, n, r, p, salt, expected] = hash.split('$');
  if (kind !== 'scrypt' || salt === undefined || expected === undefined) return false;
  const want = Buffer.from(expected, 'base64url');
  const got = await scryptAsync(
    password.normalize('NFC'),
    Buffer.from(salt, 'base64url'),
    want.length,
    {
      N: Number(n),
      r: Number(r),
      p: Number(p),
      maxmem: MAX_MEMORY,
    },
  );
  return timingSafeEqual(got, want);
}
