import { createHash, randomBytes } from 'node:crypto';

import { STUDIO_SESSION_DAYS } from '@slovo/contracts/studio';
import type { Clock } from '@slovo/server-core';
import { and, desc, eq, gt, lte, sql } from 'drizzle-orm';

import type { Database } from '../../database/database';
import { studioSessions, studioSettings, studioSignInFailures } from '../../database/schema';
import { hashStudioPassword, isStudioPassword } from '../studio-password';

/** Wrong passwords from one IP address before it is locked out. */
export const STUDIO_SIGN_IN_TRIES = 5;
/** How long an IP address stays locked out after its last wrong password. */
export const STUDIO_LOCK_MS = 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;
/** The one row of `studio_settings`. */
const SETTINGS_ID = 1;

export type StudioSignIn =
  | { readonly ok: true; readonly token: string; readonly expiresAt: Date }
  | { readonly ok: false; readonly reason: 'wrong-password' }
  | { readonly ok: false; readonly reason: 'locked'; readonly until: Date };

/** The studio's one shared password and the devices signed in with it (spec #2242). */
export interface StudioAuth {
  /** Signs a device in from `ip`, unless that IP address is locked out. */
  signIn(password: string, ip: string): Promise<StudioSignIn>;
  /** When the session of the token ends, or undefined when it is unknown or over. */
  session(token: string): Promise<Date | undefined>;
  /** Ends the session of the token. */
  signOut(token: string): Promise<void>;
  /** Ends every session: every device signs in again. */
  signOutEverywhere(): Promise<void>;
  /** Replaces the shared password, which then wins over `STUDIO_PASSWORD_HASH`. */
  changePassword(password: string): Promise<void>;
  /** How many devices are signed in now. */
  devices(): Promise<number>;
}

const tokenHash = (token: string) => createHash('sha256').update(token).digest('base64url');

/**
 * The studio's sign-in over Postgres: the password's hash in `studio_settings`
 * once the owner changed it, `STUDIO_PASSWORD_HASH` until then; a session per
 * device for `STUDIO_SESSION_DAYS`, kept as the hash of its token; and every
 * wrong password per IP address, so the fifth in an hour locks it for an hour.
 */
export function createStudioAuth({
  database: { db },
  clock,
  passwordHash,
}: {
  readonly database: Database;
  readonly clock: Clock;
  /** `STUDIO_PASSWORD_HASH`, the password until the owner changes it. */
  readonly passwordHash: string;
}): StudioAuth {
  const currentHash = async () => {
    const [row] = await db
      .select({ hash: studioSettings.passwordHash })
      .from(studioSettings)
      .where(eq(studioSettings.id, SETTINGS_ID));
    return row?.hash ?? passwordHash;
  };

  /** When the lock of the IP address ends, or undefined while it is not locked. */
  const lockedUntil = async (ip: string, now: Date) => {
    const latest = await db
      .select({ at: studioSignInFailures.at })
      .from(studioSignInFailures)
      .where(
        and(
          eq(studioSignInFailures.ip, ip),
          gt(studioSignInFailures.at, new Date(now.getTime() - 2 * STUDIO_LOCK_MS)),
        ),
      )
      .orderBy(desc(studioSignInFailures.at))
      .limit(STUDIO_SIGN_IN_TRIES);
    const last = latest[0]?.at;
    const first = latest[STUDIO_SIGN_IN_TRIES - 1]?.at;
    if (last === undefined || first === undefined) return undefined;
    // Five wrong passwords within an hour; the lock runs an hour from the last.
    if (last.getTime() - first.getTime() > STUDIO_LOCK_MS) return undefined;
    const until = new Date(last.getTime() + STUDIO_LOCK_MS);
    return until > now ? until : undefined;
  };

  return {
    async signIn(password, ip) {
      const now = clock.now();
      const until = await lockedUntil(ip, now);
      if (until !== undefined) return { ok: false, reason: 'locked', until };
      if (!(await isStudioPassword(password, await currentHash()))) {
        await db.insert(studioSignInFailures).values({ ip, at: now });
        const locked = await lockedUntil(ip, now);
        return locked === undefined
          ? { ok: false, reason: 'wrong-password' }
          : { ok: false, reason: 'locked', until: locked };
      }
      await db.delete(studioSignInFailures).where(eq(studioSignInFailures.ip, ip));
      await db.delete(studioSessions).where(lte(studioSessions.expiresAt, now));
      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(now.getTime() + STUDIO_SESSION_DAYS * DAY_MS);
      await db
        .insert(studioSessions)
        .values({ tokenHash: tokenHash(token), createdAt: now, expiresAt });
      return { ok: true, token, expiresAt };
    },

    async session(token) {
      const [row] = await db
        .select({ expiresAt: studioSessions.expiresAt })
        .from(studioSessions)
        .where(
          and(
            eq(studioSessions.tokenHash, tokenHash(token)),
            gt(studioSessions.expiresAt, clock.now()),
          ),
        );
      return row?.expiresAt;
    },

    async signOut(token) {
      await db.delete(studioSessions).where(eq(studioSessions.tokenHash, tokenHash(token)));
    },

    async signOutEverywhere() {
      await db.delete(studioSessions);
    },

    async changePassword(password) {
      const hash = hashStudioPassword(password);
      await db
        .insert(studioSettings)
        .values({ id: SETTINGS_ID, passwordHash: hash })
        .onConflictDoUpdate({ target: studioSettings.id, set: { passwordHash: hash } });
    },

    async devices() {
      const [row] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(studioSessions)
        .where(gt(studioSessions.expiresAt, clock.now()));
      return row?.count ?? 0;
    },
  };
}
