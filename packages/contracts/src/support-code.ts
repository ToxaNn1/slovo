import { sha256 } from '@noble/hashes/sha2.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';
import { z } from 'zod';

/** Crockford's base 32: the digits and the letters but I, L, O and U, which a reader mixes up. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** The salt the Install id is hashed with, so the code matches no other hash of it, such as a Rollout's. */
const SALT = 'slovo-support-code:';

/** A Support code as the app shows it and the admin takes it, such as `7F3K-92QD`. */
export const SupportCodeSchema = z
  .string()
  .regex(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/, 'Expected a code such as 7F3K-92QD');

export type SupportCode = z.output<typeof SupportCodeSchema>;

/**
 * The Support code of an Install id (ADR 0245): the first 40 bits of the
 * SHA-256 of the salted id, in eight characters of Crockford's base 32, two
 * groups of four. The same id always gives the same code; the code gives
 * back nothing of the id, so it may be read aloud, written in a mail or shown
 * on the reader's screen.
 */
export function supportCodeOf(installId: string): SupportCode {
  const hash = sha256(utf8ToBytes(SALT + installId));
  // 40 bits, the first five bytes, read five bits at a time.
  let bits = 0n;
  for (const byte of hash.subarray(0, 5)) bits = (bits << 8n) | BigInt(byte);
  let code = '';
  for (let shift = 35n; shift >= 0n; shift -= 5n)
    code += ALPHABET.charAt(Number((bits >> shift) & 31n));
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/**
 * The Support code a person typed, as the admin's search takes it: in any
 * case, with spaces or without the dash, with O for 0 and I or L for 1, as
 * Crockford's base 32 reads them; none for text that is no code.
 */
export function readSupportCode(typed: string): SupportCode | undefined {
  const bare = typed.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  const parsed = SupportCodeSchema.safeParse(`${bare.slice(0, 4)}-${bare.slice(4)}`);
  return bare.length === 8 && parsed.success ? parsed.data : undefined;
}
