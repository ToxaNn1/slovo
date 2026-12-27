import type { Clock, Mail, Mailer, Random, RateLimits } from '../ports';
import {
  attemptFailed,
  clearFailures,
  countRequest,
  giveBackAttempt,
  ipNetwork,
  ipSubject,
  takeAttempt,
  type TooManyRequests,
} from '../rate-limit';
import type { SignInBlocks } from '../sign-in-blocks';
import type { AdminRole, AdminStore, AdminUser, SecretVault } from './admin-access';

/** How long an emailed code lives. */
const CODE_LIFETIME_MS = 10 * 60 * 1000;
/** A session ends after this long unused… */
const SESSION_IDLE_MS = 8 * 60 * 60 * 1000;
/** …and this long after it began, used or not. */
const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
/**
 * Failed attempts on a code or a TOTP an email takes from one IP address
 * before it is blocked there…
 */
const ATTEMPTS = 3;
/** …from one network of IPv6 addresses (`ipNetwork`), before it is blocked for all of it… */
const NETWORK_ATTEMPTS = 6;
/**
 * …and from every IP address together before it is blocked everywhere: one
 * address or network alone never keeps the owner out (#2731).
 */
const EMAIL_ATTEMPTS = 10;
const BLOCK_SECONDS = 15 * 60;
const RECOVERY_CODES = 10;
/** Ten letters of 31 each, about 50 bits of the system's randomness a code. */
const RECOVERY_CODE_LENGTH = 10;
/** The letters of a recovery code: no 0, 1, i, l or o to misread. */
const RECOVERY_LETTERS = '23456789abcdefghjkmnpqrstuvwxyz';
const TOTP_STEP_SECONDS = 30;
/** Sign-in codes sent to one email in an hour, asked from one IP address or by one known device. */
const CODES_PER_EMAIL = { requests: 10, windowSeconds: 60 * 60 } as const;
/** …and asked by every unknown device together. */
const CODES_PER_EMAIL_TOGETHER = { requests: 40, windowSeconds: 60 * 60 } as const;
/** A code asked again this soon after one was sent sends nothing: the first stays the one that signs in. */
const REPEAT_WINDOW = { requests: 1, windowSeconds: 60 } as const;
/** Codes and TOTPs checked from one IP address in 10 minutes, whatever the email. */
const CODE_CHECKS_PER_IP = { requests: 30, windowSeconds: 10 * 60 } as const;
/** How long a device that signed in is known. */
export const ADMIN_DEVICE_LIFETIME_MS = 180 * 24 * 60 * 60 * 1000;
/** The email a code is kept under when the asked one has no Admin user: no one signs in by it. */
const NOBODY = '';
/** Sign-in code requests from one IP address in 10 minutes. */
const CODE_REQUESTS_PER_IP = { requests: 20, windowSeconds: 10 * 60 } as const;

const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/**
 * A refusal of a sign-in step: a wrong or expired code with the attempts
 * left, the email blocked, or a TOTP that is on but that the vault does not
 * open (`AUTH_SECRET` rotated, or the row came from another Deployment), which
 * only a server command resets.
 */
export type SignInRefused =
  AttemptRefused | { readonly ok: false; readonly reason: 'totp-unreadable' };

/** A wrong or expired code or TOTP with the attempts left, or the email blocked. */
export type AttemptRefused =
  | { readonly ok: false; readonly reason: 'wrong-code'; readonly attemptsLeft: number }
  | TooManyRequests;

/** What the emailed code opens: the TOTP, or its set-up with the recovery codes shown this once. */
export type CodeAccepted =
  | { readonly ok: true; readonly next: 'totp' }
  | {
      readonly ok: true;
      readonly next: 'enrol';
      readonly secret: string;
      readonly otpauthUrl: string;
      readonly recoveryCodes: readonly string[];
    };

/** A key the failed attempts of a sign-in count under, and how many it takes. */
interface AttemptKey {
  readonly key: string;
  readonly attempts: number;
}

/** Where a step of a sign-in comes from. */
export interface SignInFrom {
  readonly ip: string;
  /** The device token of an earlier sign-in, when the request carries one. */
  readonly device: string | undefined;
}

/** The second factor of a sign-in. */
export type SecondFactor =
  | { readonly kind: 'totp'; readonly totp: string }
  | { readonly kind: 'recovery'; readonly recoveryCode: string };

/** Who an admin session belongs to. */
export interface SignedInAdmin {
  readonly email: string;
  readonly role: AdminRole;
}

export type AdminSignedIn = {
  readonly ok: true;
  readonly token: string;
  /** What makes the device known at its next sign-in; it opens nothing by itself. */
  readonly device: string;
  /**
   * New random recovery codes given to an Admin user whose codes were still
   * the ones derived from the TOTP secret, answered at each sign-in until
   * `recoveryCodesSaved`, so a lost answer loses no code.
   */
  readonly recoveryCodes?: readonly string[];
} & SignedInAdmin;

/** One of an Admin user's sessions, as «Мої сесії» lists it. */
export interface AdminSessionView {
  readonly createdAt: Date;
  readonly lastSeenAt: Date;
  /** Whether it is the session asking. */
  readonly current: boolean;
}

/** The admin's own sign-in (ADR 0088): an emailed code, then a TOTP or a recovery code. */
export interface AdminSignIn {
  /**
   * Emails a code to an active Admin user, within the limits per IP address,
   * device and email, once a minute at most; tells nothing of whether one exists or a limit refused it.
   */
  requestCode(email: string, from: SignInFrom): Promise<void>;
  /**
   * Checks the emailed code without spending it, and
   * answers what comes next.
   */
  verifyCode(email: string, code: string, from: SignInFrom): Promise<CodeAccepted | SignInRefused>;
  /** Spends the code and the second factor, and begins a session. */
  signIn(
    email: string,
    code: string,
    factor: SecondFactor,
    from: SignInFrom,
  ): Promise<AdminSignedIn | SignInRefused>;
  /** The Admin user of a session's token, while the session lasts; it counts as a use. */
  sessionOf(token: string): Promise<SignedInAdmin | undefined>;
  /** The sessions of the token's Admin user. */
  sessionsOf(token: string): Promise<readonly AdminSessionView[]>;
  signOut(token: string): Promise<void>;
  /**
   * Checks a fresh TOTP of a signed-in Admin user again, as the Vault unlock
   * asks, and spends it; wrong ones count against their own limit.
   */
  confirmTotp(email: string, totp: string): Promise<{ readonly ok: true } | AttemptRefused>;
  /** Ends every session of the token's Admin user, and of no one else. */
  signOutEverywhere(token: string): Promise<void>;
  /** «Коди збережено»: the token's Admin user's new recovery codes are shown no more. */
  recoveryCodesSaved(token: string): Promise<void>;
}

const normalized = (email: string) => email.trim().toLowerCase();

export function createAdminSignIn({
  store,
  clock,
  random,
  hash,
  mailer,
  rateLimits,
  signInBlocks,
  hmacSha1,
  vault,
  codeEmail,
  onCodeNotSent,
}: {
  store: AdminStore;
  clock: Clock;
  random: Random;
  /** A one-way hash of a code or token, the one the store keeps instead. */
  hash: (secret: string) => string;
  mailer: Mailer;
  rateLimits: RateLimits;
  /** Tells the owner when the sign-in limits refuse more than an hour should hold. */
  signInBlocks: SignInBlocks;
  /** HMAC-SHA1 of the message under the key, the hash of the TOTP. */
  hmacSha1: HmacSha1;
  /** Seals the TOTP secrets the store keeps. */
  vault: SecretVault;
  /** The email that carries a sign-in code, in the admin's language. */
  codeEmail: (code: string) => Omit<Mail, 'to'>;
  /** Told of a code email that failed, which the request never waits for. */
  onCodeNotSent: (error: unknown) => void;
}): AdminSignIn {
  const letters = (length: number, alphabet = LETTERS) =>
    Array.from({ length }, () => alphabet.charAt(random.int(alphabet.length))).join('');
  /** A token that makes the device known to the email's sign-in. */
  const newDevice = (email: string, now: Date) =>
    vault.seal(
      ['device', letters(20), String(now.getTime() + ADMIN_DEVICE_LIFETIME_MS), email].join(' '),
    );

  /** The id of the known device the request comes from; none when it never signed the email in. */
  function knownDevice(email: string, { device }: SignInFrom): string | undefined {
    const [kind, id, until, ...of] =
      (device === undefined ? undefined : vault.open(device))?.split(' ') ?? [];
    const known =
      kind === 'device' && of.join(' ') === email && Number(until) > clock.now().getTime();
    return known ? id : undefined;
  }

  /**
   * The failures of a sign-in counted for the known device alone; or from the
   * IP address, its network, then every one, so strangers never keep a known device out.
   */
  const failureKeysOf = (email: string, from: SignInFrom): readonly AttemptKey[] => {
    const device = knownDevice(email, from);
    if (device !== undefined) {
      return [{ key: `adminSignIn:${email} device ${device}`, attempts: ATTEMPTS }];
    }
    return [
      { key: `adminSignIn:${email} ${ipSubject(from.ip)}`, attempts: ATTEMPTS },
      { key: `adminSignIn:${email} network ${ipNetwork(from.ip)}`, attempts: NETWORK_ATTEMPTS },
      { key: `adminSignIn:${email}`, attempts: EMAIL_ATTEMPTS },
    ];
  };

  /** Counts a code request against its limits; the refusal when one is over. */
  async function overCodeRequests(email: string, from: SignInFrom) {
    const now = clock.now();
    const device = knownDevice(email, from);
    if (device !== undefined) {
      return countRequest(rateLimits, `adminCodes:${email} device ${device}`, CODES_PER_EMAIL, now);
    }
    const subject = ipSubject(from.ip);
    // A request the IP address may not make leaves the email's codes uncounted.
    return (
      (await countRequest(rateLimits, `adminCodeRequests:${subject}`, CODE_REQUESTS_PER_IP, now)) ??
      (await countRequest(rateLimits, `adminCodes:${email} ${subject}`, CODES_PER_EMAIL, now)) ??
      countRequest(rateLimits, `adminCodes:${email}`, CODES_PER_EMAIL_TOGETHER, now)
    );
  }

  /** Held for a minute from a code sent to the email. */
  const codeSentKey = (email: string) => `adminCodeSent:${email}`;

  const confirmsKey = (email: string) => `adminTotpConfirm:${email}`;
  const codeHashOf = (email: string, code: string) => hash(`${email}:${code.trim().toLowerCase()}`);
  /**
   * An emailed code: ten letters for one that sets the TOTP up, since it then
   * is the only factor; six digits beside a TOTP that is on.
   */
  const newCode = (user: AdminUser | undefined) =>
    user?.totp.state === 'on'
      ? letters(6, '0123456789')
      : letters(RECOVERY_CODE_LENGTH, RECOVERY_LETTERS);
  /** Whether the code is long enough for what it opens: six digits never set a TOTP up. */
  const opens = (user: AdminUser, code: string) =>
    user.totp.state === 'on' || code.trim().length === RECOVERY_CODE_LENGTH;

  const attemptLimit = (attempts = ATTEMPTS) => ({
    attempts,
    blockSeconds: BLOCK_SECONDS,
    now: clock.now(),
  });

  /**
   * The user's TOTP secret; undefined when there is none, or when the vault
   * does not open it because it was sealed under another `AUTH_SECRET`.
   */
  const totpSecretOf = (user: AdminUser) =>
    user.totp.state === 'none' ? undefined : vault.open(user.totp.sealedSecret);

  /**
   * Whether the user's TOTP is on but unreadable: the emailed code alone must
   * never set up another in its place, so the sign-in stops until `pnpm admin
   * totp reset` clears it.
   */
  const totpUnreadable = (user: AdminUser) =>
    user.totp.state === 'on' && totpSecretOf(user) === undefined;

  const unreadable = { ok: false, reason: 'totp-unreadable' } as const;

  /** Whether the TOTP is the user's, of a step newer than the last that signed in, which it spends. */
  async function spendTotp(user: AdminUser, totp: string, at: Date): Promise<boolean> {
    const secret = totpSecretOf(user);
    if (secret === undefined) return false;
    const step = totpStep(hmacSha1, secret, totp, at);
    return step !== undefined && (await store.spendTotpStep(user.id, step));
  }

  /** Ten new recovery codes from the system's randomness, none of them made from the TOTP secret. */
  const newRecoveryCodes = () =>
    Array.from({ length: RECOVERY_CODES }, () => letters(RECOVERY_CODE_LENGTH, RECOVERY_LETTERS));

  /**
   * The pending TOTP secret the user enrols with, and new recovery codes kept
   * by hash: the secret already pending, which the same emailed code showed
   * (a new code drops it), so a repeated request answers the QR just shown, with codes in place of those shown before; else a new
   * secret, set unless a request beside it set its own first.
   */
  async function enrolment(
    given: AdminUser,
  ): Promise<{ secret: string; recoveryCodes: readonly string[] }> {
    let user = given;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (user.totp.state === 'on') {
        throw new Error('The TOTP turned on under the enrolment');
      }
      const recoveryCodes = newRecoveryCodes();
      const hashes = recoveryCodes.map((recovery) => hash(recovery));
      const kept = totpSecretOf(user);
      if (user.totp.state === 'pending' && kept !== undefined) {
        if (
          await store.setPendingTotp(
            user.id,
            user.totp.sealedSecret,
            user.totp.sealedSecret,
            hashes,
          )
        ) {
          return { secret: kept, recoveryCodes };
        }
      } else {
        const secret = letters(32, BASE32);
        const replacing = user.totp.state === 'none' ? null : user.totp.sealedSecret;
        if (await store.setPendingTotp(user.id, replacing, vault.seal(secret), hashes)) {
          return { secret, recoveryCodes };
        }
      }
      const now = await store.adminUserByEmail(user.email);
      if (now === undefined) throw new Error('The Admin user went away under the enrolment');
      user = now;
    }
    throw new Error('The pending TOTP kept changing under the enrolment');
  }

  /**
   * The recovery codes a sign-in shows: the unsaved ones again, or new random
   * ones in place of the derived ones, kept sealed until saved; none when
   * they are saved or the TOTP changed.
   */
  async function codesToShow(user: AdminUser): Promise<readonly string[] | undefined> {
    if (user.totp.state !== 'on') return undefined;
    const { recoveryCodes: kept, sealedSecret } = user.totp;
    if (kept.kind === 'random') return undefined;
    const unsaved = kept.kind === 'unsaved' ? vault.open(kept.sealedCodes) : undefined;
    if (unsaved !== undefined) return unsaved.split(' ');
    const recoveryCodes = newRecoveryCodes();
    const hashes = recoveryCodes.map((recovery) => hash(recovery));
    const sealed = vault.seal(recoveryCodes.join(' '));
    const replaced = await store.replaceRecoveryCodes(user.id, sealedSecret, hashes, sealed);
    return replaced ? recoveryCodes : undefined;
  }

  /** Takes an attempt under each key, or answers the first block; a block gives back the ones taken. */
  async function takeAttempts(keys: readonly AttemptKey[]): Promise<TooManyRequests | undefined> {
    for (const [index, { key, attempts }] of keys.entries()) {
      const blocked = await takeAttempt(rateLimits, key, attemptLimit(attempts));
      if (blocked !== undefined) {
        await giveBack(keys.slice(0, index));
        await signInBlocks.refused('admin');
        return blocked;
      }
    }
    return undefined;
  }

  async function giveBack(keys: readonly AttemptKey[]): Promise<void> {
    for (const { key } of keys) await giveBackAttempt(rateLimits, key);
  }

  async function clear(keys: readonly AttemptKey[]): Promise<void> {
    for (const { key } of keys) await clearFailures(rateLimits, key);
  }

  /**
   * Answers the refusal a wrong attempt, already taken under each key, earns:
   * the first block it starts, else the fewest attempts left.
   */
  async function failed(keys: readonly AttemptKey[]): Promise<AttemptRefused> {
    let attemptsLeft = Infinity;
    for (const { key, attempts } of keys) {
      const result = await attemptFailed(rateLimits, key, attemptLimit(attempts));
      if (!('attemptsLeft' in result)) {
        await signInBlocks.refused('admin');
        return result;
      }
      attemptsLeft = Math.min(attemptsLeft, result.attemptsLeft);
    }
    return { ok: false, reason: 'wrong-code', attemptsLeft };
  }

  /**
   * The user whose emailed code is right, with an attempt taken under each
   * key that a right sign-in clears or gives back; a refusal when it isn't or
   * the email is blocked.
   */
  async function withCode(
    email: string,
    code: string,
    keys: readonly AttemptKey[],
    from: SignInFrom,
  ): Promise<AdminUser | AttemptRefused> {
    // Counted per IP address, whatever the email.
    if (knownDevice(email, from) === undefined) {
      const over = await countRequest(
        rateLimits,
        `adminCodeChecks:${ipSubject(from.ip)}`,
        CODE_CHECKS_PER_IP,
        clock.now(),
      );
      if (over !== undefined) {
        await signInBlocks.refused('admin');
        return over;
      }
    }
    const blocked = await takeAttempts(keys);
    if (blocked !== undefined) return blocked;
    const [user, kept] = await Promise.all([
      store.adminUserByEmail(email),
      store.signInCode(email),
    ]);
    const right =
      user !== undefined &&
      kept !== undefined &&
      kept.expiresAt > clock.now() &&
      kept.codeHash === codeHashOf(email, code) &&
      opens(user, code);
    return right ? user : failed(keys);
  }

  async function sessionRow(token: string) {
    const row = await store.adminSession(hash(token));
    if (row === undefined) return undefined;
    const now = clock.now().getTime();
    if (now - row.lastSeenAt.getTime() >= SESSION_IDLE_MS || now >= row.expiresAt.getTime()) {
      await store.deleteAdminSession(row.tokenHash);
      return undefined;
    }
    return row;
  }

  return {
    async requestCode(given, from) {
      const email = normalized(given);
      if ((await overCodeRequests(email, from)) !== undefined) {
        await signInBlocks.refused('admin');
        return;
      }
      // Claimed only by a request within its limits: a refused one holds no other back.
      const claimed = await rateLimits.take(codeSentKey(email), REPEAT_WINDOW, clock.now(), 1);
      if (!claimed.taken) return;
      let user: AdminUser | undefined;
      let code: string;
      try {
        user = await store.adminUserByEmail(email);
        code = newCode(user);
        // Every request writes a code, whatever the email.
        await store.setSignInCode({
          email: user === undefined ? NOBODY : email,
          codeHash: codeHashOf(email, code),
          expiresAt: new Date(clock.now().getTime() + CODE_LIFETIME_MS),
        });
      } catch (error) {
        // No code kept, so the next request sends one.
        await rateLimits.clear(codeSentKey(email)).catch(onCodeNotSent);
        throw error;
      }
      if (user === undefined) return;
      // Not awaited: an email that exists would otherwise answer later, or
      // fail where an unknown one never does, and tell that it exists.
      mailer.send({ to: email, ...codeEmail(code) }).catch(async (error: unknown) => {
        onCodeNotSent(error);
        // No email left, so the next request sends one.
        await rateLimits.clear(codeSentKey(email)).catch(onCodeNotSent);
      });
    },

    async verifyCode(given, code, from) {
      const email = normalized(given);
      const keys = failureKeysOf(email, from);
      const user = await withCode(email, code, keys, from);
      if ('ok' in user) return user;
      // The code is checked, not spent: its attempt is not one of the failures.
      await giveBack(keys);
      if (totpUnreadable(user)) return unreadable;
      if (user.totp.state === 'on') return { ok: true, next: 'totp' };
      const { secret, recoveryCodes } = await enrolment(user);
      const label = encodeURIComponent(`SLOVO admin:${email}`);
      return {
        ok: true,
        next: 'enrol',
        secret,
        otpauthUrl: `otpauth://totp/${label}?secret=${secret}&issuer=SLOVO&digits=6&period=${String(TOTP_STEP_SECONDS)}`,
        recoveryCodes,
      };
    },

    async signIn(given, code, factor, from) {
      const email = normalized(given);
      const keys = failureKeysOf(email, from);
      const user = await withCode(email, code, keys, from);
      if ('ok' in user) return user;
      if (totpUnreadable(user)) {
        await giveBack(keys);
        return unreadable;
      }
      const now = clock.now();
      const passed =
        factor.kind === 'totp'
          ? await spendTotp(user, factor.totp, now)
          : user.totp.state === 'on' &&
            user.totp.recoveryCodes.kind !== 'derived' &&
            (await store.spendRecoveryCode(user.id, hash(factor.recoveryCode.trim()), now));
      if (!passed) return failed(keys);
      // A code sent meanwhile dropped the set-up this one showed: it signs in no more.
      if (
        user.totp.state === 'pending' &&
        !(await store.confirmTotp(user.id, user.totp.sealedSecret, now))
      ) {
        return failed(keys);
      }
      await clear(keys);
      await store.deleteSignInCode(email);
      await rateLimits.clear(codeSentKey(email));
      const recoveryCodes = await codesToShow(user);
      const token = letters(40);
      await store.addAdminSession({
        tokenHash: hash(token),
        adminUserId: user.id,
        createdAt: now,
        expiresAt: new Date(now.getTime() + SESSION_LIFETIME_MS),
      });
      return {
        ok: true,
        token,
        device: newDevice(email, now),
        email: user.email,
        role: user.role,
        ...(recoveryCodes === undefined ? {} : { recoveryCodes }),
      };
    },

    async sessionOf(token) {
      const row = await sessionRow(token);
      if (row === undefined) return undefined;
      await store.touchAdminSession(row.tokenHash, clock.now());
      return { email: row.user.email, role: row.user.role };
    },

    async sessionsOf(token) {
      const row = await sessionRow(token);
      if (row === undefined) return [];
      const rows = await store.adminSessionsOf(row.user.id);
      const now = clock.now().getTime();
      return rows
        .filter(
          (session) =>
            now - session.lastSeenAt.getTime() < SESSION_IDLE_MS &&
            now < session.expiresAt.getTime(),
        )
        .map(({ tokenHash, createdAt, lastSeenAt }) => ({
          createdAt,
          lastSeenAt,
          current: tokenHash === row.tokenHash,
        }));
    },

    signOut: (token) => store.deleteAdminSession(hash(token)),

    async confirmTotp(given, totp) {
      const email = normalized(given);
      const keys = [{ key: confirmsKey(email), attempts: ATTEMPTS }];
      const blocked = await takeAttempts(keys);
      if (blocked !== undefined) return blocked;
      const user = await store.adminUserByEmail(email);
      if (user === undefined || !(await spendTotp(user, totp, clock.now()))) {
        return failed(keys);
      }
      await clear(keys);
      return { ok: true };
    },

    async signOutEverywhere(token) {
      const row = await sessionRow(token);
      if (row !== undefined) await store.deleteAdminSessionsOf(row.user.id);
    },

    async recoveryCodesSaved(token) {
      const row = await sessionRow(token);
      if (row !== undefined) await store.recoveryCodesSaved(row.user.id);
    },
  };
}

/** HMAC-SHA1 of the message under the key. */
export type HmacSha1 = (key: Uint8Array, message: Uint8Array) => Uint8Array;

/** The RFC 4648 bytes of a base32 text. */
function base32Bytes(text: string): Uint8Array {
  const bits = Array.from(text.toUpperCase().replace(/=+$/, ''))
    .map((letter) => BASE32.indexOf(letter).toString(2).padStart(5, '0'))
    .join('');
  const bytes = new Uint8Array(Math.floor(bits.length / 8));
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  return bytes;
}

function hotp(hmacSha1: HmacSha1, secret: string, counter: number): string {
  const message = new DataView(new ArrayBuffer(8));
  message.setUint32(0, Math.floor(counter / 2 ** 32));
  message.setUint32(4, counter % 2 ** 32);
  const mac = hmacSha1(base32Bytes(secret), new Uint8Array(message.buffer));
  const offset = (mac[mac.length - 1] ?? 0) & 0xf;
  const binary =
    new DataView(mac.buffer, mac.byteOffset, mac.byteLength).getUint32(offset) & 0x7fffffff;
  return (binary % 1_000_000).toString().padStart(6, '0');
}

const stepOf = (at: Date) => Math.floor(at.getTime() / 1000 / TOTP_STEP_SECONDS);

/** The six-digit TOTP (RFC 6238, SHA-1, 30 seconds) of the base32 secret at `at`. */
export function totpOf(hmacSha1: HmacSha1, secret: string, at: Date): string {
  return hotp(hmacSha1, secret, stepOf(at));
}

/** The step whose TOTP the given one is, at `at` or one step either side for a slow clock. */
function totpStep(hmacSha1: HmacSha1, secret: string, totp: string, at: Date): number | undefined {
  const step = stepOf(at);
  const given = totp.trim();
  return [step - 1, step, step + 1].find((near) => hotp(hmacSha1, secret, near) === given);
}
