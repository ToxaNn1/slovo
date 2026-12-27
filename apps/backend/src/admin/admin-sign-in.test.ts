import { randomUUID } from 'node:crypto';

import {
  createAdminAccess,
  createAdminSignIn,
  systemClock,
  totpOf,
  type AdminStore,
  type RateLimits,
} from '@slovo/server-core';
import { pino } from 'pino';
import { describe, expect, it, vi } from 'vitest';

import { eq } from 'drizzle-orm';

import { adminSignInCodes, adminUsers, recoveryCodes } from '../database/schema';
import { systemRandom } from '../random';
import { createRateLimits } from '../rate-limits';
import {
  adminCommandDeps,
  adminCookieOf,
  adminHeaders,
  newIp,
  passTime,
  signedInAdmin,
  signInAdmin,
  testApp,
} from '../test-support';
import { adminCodeEmail } from './admin-mail';
import { runAdminCommand } from './admin-command';
import { createAdminStore, createSecretVault, hashToken, hmacSha1 } from './admin-store';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The backend, a Власник in its database: the admin is on. */
async function adminOn() {
  const backend = testApp();
  const owner = await signedInAdmin(backend, 'owner');
  const anonymous = backend.clientWith(adminHeaders());
  return { ...backend, owner, anonymous };
}

/** An Admin user who never signed in, and the code just emailed to them. */
async function notSignedInYet(backend: Awaited<ReturnType<typeof adminOn>>) {
  const email = `fresh-${randomUUID()}@example.com`;
  await createAdminStore(backend.database).addAdminUser({
    email,
    role: 'admin',
    createdAt: new Date(),
  });
  await backend.anonymous.admin.requestCode({ email });
  return { email, code: backend.mailer.codeSentTo(email) };
}

/** How many emails went to the address. */
const sentTo = (backend: Awaited<ReturnType<typeof adminOn>>, email: string) =>
  backend.mailer.sent.filter((mail) => mail.to === email).length;

/** The backend's admin sign-in on its database and mailer, with parts of the store or the limits replaced. */
function wiredSignIn(
  backend: Awaited<ReturnType<typeof adminOn>>,
  {
    store = {},
    rateLimits = {},
  }: { store?: Partial<AdminStore>; rateLimits?: Partial<RateLimits> },
) {
  return createAdminSignIn({
    store: { ...createAdminStore(backend.database), ...store },
    clock: systemClock,
    random: systemRandom,
    hash: hashToken,
    mailer: backend.mailer,
    rateLimits: { ...createRateLimits(backend.database, { secret: 'limits' }), ...rateLimits },
    signInBlocks: { refused: () => Promise.resolve() },
    hmacSha1,
    vault: createSecretVault('sign-in'),
    codeEmail: adminCodeEmail,
    onCodeNotSent: () => undefined,
  });
}

/** Signs in again, past the set-up: the emailed code and a TOTP or a recovery code. */
async function signInAgain(
  backend: Awaited<ReturnType<typeof adminOn>>,
  email: string,
  factor: { kind: 'totp'; totp: string } | { kind: 'recovery'; recoveryCode: string },
) {
  await backend.anonymous.admin.requestCode({ email });
  const code = backend.mailer.codeSentTo(email);
  await expect(backend.anonymous.admin.verifyCode({ email, code })).resolves.toEqual({
    next: 'totp',
  });
  return backend.request('/v1/admin/sign-in', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...adminHeaders() },
    body: JSON.stringify({ email, code, factor }),
  });
}

/**
 * The recovery codes the TOTP secret used to answer before #2737: ten letters
 * of its HMAC each, which anyone holding the secret could work out.
 */
function codesDerivedFrom(secret: string): string[] {
  const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = Array.from(secret.toUpperCase())
    .map((letter) => BASE32.indexOf(letter).toString(2).padStart(5, '0'))
    .join('');
  const key = Uint8Array.from({ length: Math.floor(bits.length / 8) }, (_, i) =>
    parseInt(bits.slice(i * 8, i * 8 + 8), 2),
  );
  const alphabet = '23456789abcdefghjkmnpqrstuvwxyz';
  return Array.from({ length: 10 }, (_, index) =>
    Array.from(hmacSha1(key, new TextEncoder().encode(`recovery:${String(index)}`)).slice(0, 10))
      .map((byte) => alphabet.charAt(byte % alphabet.length))
      .join(''),
  );
}

describe('the admin sign-in', () => {
  it('sets up a TOTP on the first sign-in and sets a strict cookie on the admin API only', async () => {
    const backend = await adminOn();
    const { email, enrolment, cookie, client } = await signedInAdmin(backend, 'admin');

    expect(enrolment.otpauthUrl).toContain(`secret=${enrolment.secret}`);
    expect(enrolment.recoveryCodes).toHaveLength(10);
    expect(new Set(enrolment.recoveryCodes).size).toBe(10);
    await expect(client.admin.me()).resolves.toEqual({ email, role: 'admin' });

    const again = await signInAgain(backend, email, {
      kind: 'totp',
      // The next step: the set-up spent this one.
      totp: totpOf(hmacSha1, enrolment.secret, new Date(Date.now() + 30_000)),
    });
    expect(again.status).toBe(200);
    const set = again.headers.get('set-cookie') ?? '';
    expect(set).toContain('Path=/v1/admin;');
    expect(set).toContain('HttpOnly');
    expect(set).toContain('Secure');
    expect(set).toContain('SameSite=Strict');
    expect(cookie).toMatch(/^slovo_admin_session=.+/);
  });

  it('answers an Admin user the same when the code email fails, and logs the failure', async () => {
    const lines: string[] = [];
    const logger = pino({ level: 'error' }, { write: (line: string) => lines.push(line) });
    const backend = testApp({ logger });
    const { email } = await signedInAdmin(backend, 'owner');
    backend.mailer.failNext();

    await expect(backend.clientWith(adminHeaders()).admin.requestCode({ email })).resolves.toEqual({
      sent: true,
    });
    await vi.waitFor(() => {
      expect(lines.join('')).toContain('admin sign-in code not sent');
    });
    expect(lines.join('')).not.toContain(email);
  });

  it('answers the same for an email with no Admin user, and sends it nothing', async () => {
    const backend = await adminOn();
    const sent = backend.mailer.sent.length;

    await expect(
      backend.anonymous.admin.requestCode({ email: 'stranger@example.com' }),
    ).resolves.toEqual({ sent: true });
    expect(backend.mailer.sent).toHaveLength(sent);
  });

  it('takes a recovery code once in place of the TOTP', async () => {
    const backend = await adminOn();
    const { email, enrolment } = await signedInAdmin(backend, 'admin');
    const [recoveryCode] = enrolment.recoveryCodes;
    if (recoveryCode === undefined) throw new Error('no recovery code shown');

    expect((await signInAgain(backend, email, { kind: 'recovery', recoveryCode })).status).toBe(
      200,
    );
    expect((await signInAgain(backend, email, { kind: 'recovery', recoveryCode })).status).toBe(
      401,
    );
  });

  it('takes no recovery code worked out from the TOTP secret', async () => {
    const backend = await adminOn();
    const { email, enrolment } = await signedInAdmin(backend, 'admin');
    const derived = codesDerivedFrom(enrolment.secret);

    expect(enrolment.recoveryCodes.filter((code) => derived.includes(code))).toEqual([]);
    for (const recoveryCode of derived.slice(0, 2)) {
      expect((await signInAgain(backend, email, { kind: 'recovery', recoveryCode })).status).toBe(
        401,
      );
    }
  });

  it('keeps the recovery codes by hash only', async () => {
    const backend = await adminOn();
    const { email, enrolment } = await signedInAdmin(backend, 'admin');
    const [user] = await backend.database.db
      .select({ id: adminUsers.id })
      .from(adminUsers)
      .where(eq(adminUsers.email, email));
    const kept = await backend.database.db
      .select({ codeHash: recoveryCodes.codeHash })
      .from(recoveryCodes)
      .where(eq(recoveryCodes.adminUserId, user?.id ?? ''));

    expect(kept.map(({ codeHash }) => codeHash).sort()).toEqual(
      enrolment.recoveryCodes.map((code) => hashToken(code)).sort(),
    );
  });

  it('gives an Admin user with the old derived codes new ones, shown at each sign-in until saved', async () => {
    const backend = await adminOn();
    const { email, enrolment } = await signedInAdmin(backend, 'admin');
    const [user] = await backend.database.db
      .update(adminUsers)
      .set({ recoveryCodesRandom: false })
      .where(eq(adminUsers.email, email))
      .returning({ id: adminUsers.id });
    if (user === undefined) throw new Error('no Admin user');
    const derived = codesDerivedFrom(enrolment.secret);
    await backend.database.db.delete(recoveryCodes).where(eq(recoveryCodes.adminUserId, user.id));
    await backend.database.db
      .insert(recoveryCodes)
      .values(derived.map((code) => ({ codeHash: hashToken(code), adminUserId: user.id })));
    const [old] = derived;
    if (old === undefined) throw new Error('no derived code');
    const codesOf = async (response: Response) => {
      expect(response.status).toBe(200);
      return ((await response.json()) as { recoveryCodes?: string[] }).recoveryCodes;
    };
    /** A TOTP of a step after the last one taken. */
    const totp = () => {
      passTime(30_000);
      return totpOf(hmacSha1, enrolment.secret, new Date());
    };

    expect(
      (await signInAgain(backend, email, { kind: 'recovery', recoveryCode: old })).status,
    ).toBe(401);
    const signedIn = await signInAgain(backend, email, { kind: 'totp', totp: totp() });
    const fresh = await codesOf(signedIn);
    expect(fresh).toHaveLength(10);
    expect(fresh?.filter((code) => derived.includes(code))).toEqual([]);

    // The answer was lost: the next sign-in, by a TOTP or a new code, shows the same codes.
    const again = await signInAgain(backend, email, { kind: 'totp', totp: totp() });
    expect(await codesOf(again)).toEqual(fresh);
    const [first, second] = fresh ?? [];
    if (first === undefined || second === undefined) throw new Error('no new codes');
    const byCode = await signInAgain(backend, email, { kind: 'recovery', recoveryCode: first });
    expect(await codesOf(byCode)).toEqual(fresh);

    // «Коди збережено» ends the showing; the codes stay in force, each signing in once.
    const client = backend.clientWith(adminHeaders(adminCookieOf(byCode)));
    await expect(client.admin.recoveryCodesSaved()).resolves.toEqual({ saved: true });
    const later = await signInAgain(backend, email, { kind: 'totp', totp: totp() });
    expect(await codesOf(later)).toBeUndefined();
    expect(
      (await signInAgain(backend, email, { kind: 'recovery', recoveryCode: first })).status,
    ).toBe(401);
    expect(
      (await signInAgain(backend, email, { kind: 'recovery', recoveryCode: second })).status,
    ).toBe(200);
  });

  it('keeps the codes of a set-up from being shown again at a sign-in', async () => {
    const backend = await adminOn();
    const { email, enrolment } = await signedInAdmin(backend, 'admin');
    passTime(30_000);
    const totp = totpOf(hmacSha1, enrolment.secret, new Date());

    const signedIn = await signInAgain(backend, email, { kind: 'totp', totp });

    expect(signedIn.status).toBe(200);
    expect(await signedIn.json()).not.toHaveProperty('recoveryCodes');
  });

  it('refuses a TOTP no newer than the last one it took', async () => {
    const backend = await adminOn();
    const { email, enrolment } = await signedInAdmin(backend, 'admin');
    // One step back: in the window, and at or before the step the set-up took.
    const totp = totpOf(hmacSha1, enrolment.secret, new Date(Date.now() - 30_000));

    expect((await signInAgain(backend, email, { kind: 'totp', totp })).status).toBe(401);
  });

  it('refuses a code 10 minutes old', async () => {
    const backend = await adminOn();
    const { email } = await signedInAdmin(backend, 'admin');
    await backend.anonymous.admin.requestCode({ email });
    const code = backend.mailer.codeSentTo(email);

    passTime(10 * MINUTE + 1000);

    await expect(backend.anonymous.admin.verifyCode({ email, code })).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
  });

  it('blocks the email for 15 minutes after three failed TOTPs', async () => {
    const backend = await adminOn();
    const { email, enrolment } = await signedInAdmin(backend, 'admin');
    // Not six digits: no TOTP is ever this.
    const wrong = { kind: 'totp', totp: 'wrong!' } as const;

    const statuses = [];
    for (let attempt = 0; attempt < 3; attempt++) {
      statuses.push((await signInAgain(backend, email, wrong)).status);
    }
    // The third failure is the one that blocks.
    expect(statuses).toEqual([401, 401, 429]);
    await backend.anonymous.admin.requestCode({ email });
    const code = backend.mailer.codeSentTo(email);
    await expect(backend.anonymous.admin.verifyCode({ email, code })).rejects.toMatchObject({
      code: 'TOO_MANY_REQUESTS',
    });

    passTime(15 * MINUTE + 1000);

    const right = { kind: 'totp', totp: totpOf(hmacSha1, enrolment.secret, new Date()) } as const;
    expect((await signInAgain(backend, email, right)).status).toBe(200);
  });

  it('blocks an email from one IP address only: a right code from another still signs in', async () => {
    const backend = await adminOn();
    const email = `fresh-${randomUUID()}@example.com`;
    await createAdminStore(backend.database).addAdminUser({
      email,
      role: 'owner',
      createdAt: new Date(),
    });
    const from = (ip: string) => backend.clientWith(adminHeaders(), ip);
    const attacker = from(newIp());
    await attacker.admin.requestCode({ email });
    const code = backend.mailer.codeSentTo(email);
    const wrong = '000000';

    for (let attempt = 0; attempt < 4; attempt++) {
      await expect(attacker.admin.verifyCode({ email, code: wrong })).rejects.toMatchObject({
        code: attempt < 2 ? 'UNAUTHORIZED' : 'TOO_MANY_REQUESTS',
      });
    }
    await expect(attacker.admin.verifyCode({ email, code })).rejects.toMatchObject({
      code: 'TOO_MANY_REQUESTS',
    });

    await expect(from(newIp()).admin.verifyCode({ email, code })).resolves.toMatchObject({
      next: 'enrol',
    });
  });

  it('blocks an email from one /48 of IPv6 addresses only: a right code from another still signs in', async () => {
    const backend = await adminOn();
    const email = `fresh-${randomUUID()}@example.com`;
    await createAdminStore(backend.database).addAdminUser({
      email,
      role: 'owner',
      createdAt: new Date(),
    });
    const from = (ip: string) => backend.clientWith(adminHeaders(), ip);
    await from('2001:db8:48:1::1').admin.requestCode({ email });
    const code = backend.mailer.codeSentTo(email);
    const wrong = '000000';

    // Each attempt from a /64 of its own; the sixth of the network blocks it.
    for (let attempt = 0; attempt < 12; attempt++) {
      const client = from(`2001:db8:48:${attempt.toString(16)}::1`);
      await expect(client.admin.verifyCode({ email, code: wrong })).rejects.toMatchObject({
        code: attempt < 5 ? 'UNAUTHORIZED' : 'TOO_MANY_REQUESTS',
      });
    }

    await expect(from('2001:db8:49::1').admin.verifyCode({ email, code })).resolves.toMatchObject({
      next: 'enrol',
    });
  });

  it('blocks an email from every IP address after ten failures together, for 15 minutes', async () => {
    const backend = await adminOn();
    const email = `fresh-${randomUUID()}@example.com`;
    await createAdminStore(backend.database).addAdminUser({
      email,
      role: 'owner',
      createdAt: new Date(),
    });
    const from = (ip: string) => backend.clientWith(adminHeaders(), ip);
    await from(newIp()).admin.requestCode({ email });
    const code = backend.mailer.codeSentTo(email);
    const wrong = '000000';

    for (let attempt = 0; attempt < 10; attempt++) {
      await expect(from(newIp()).admin.verifyCode({ email, code: wrong })).rejects.toMatchObject({
        code: attempt < 9 ? 'UNAUTHORIZED' : 'TOO_MANY_REQUESTS',
      });
    }
    await expect(from(newIp()).admin.verifyCode({ email, code })).rejects.toMatchObject({
      code: 'TOO_MANY_REQUESTS',
    });

    passTime(15 * MINUTE + 1000);
    await from(newIp()).admin.requestCode({ email });
    await expect(
      from(newIp()).admin.verifyCode({ email, code: backend.mailer.codeSentTo(email) }),
    ).resolves.toMatchObject({ next: 'enrol' });
  });

  it('checks at most three codes of an email, however many come together', async () => {
    const backend = await adminOn();
    const email = `fresh-${randomUUID()}@example.com`;
    await createAdminStore(backend.database).addAdminUser({
      email,
      role: 'owner',
      createdAt: new Date(),
    });
    await backend.anonymous.admin.requestCode({ email });
    const code = backend.mailer.codeSentTo(email);
    const guesses = Array.from({ length: 12 }, (_, guess) => String(guess).padStart(6, '0'));

    // Requests that come together are taken in no set order, so a right code
    // among them could be one of the three checked: it comes after them.
    const answers = await Promise.allSettled(
      guesses.map((guess) => backend.anonymous.admin.verifyCode({ email, code: guess })),
    );

    expect(answers.filter((answer) => answer.status === 'fulfilled')).toEqual([]);
    await expect(backend.anonymous.admin.verifyCode({ email, code })).rejects.toMatchObject({
      code: 'TOO_MANY_REQUESTS',
    });
  });

  it('sends an email at most ten sign-in codes an hour for one IP address, and answers the same past that', async () => {
    const backend = await adminOn();
    const email = `fresh-${randomUUID()}@example.com`;
    await createAdminStore(backend.database).addAdminUser({
      email,
      role: 'admin',
      createdAt: new Date(),
    });
    const sent = () => backend.mailer.sent.filter((mail) => mail.to === email).length;

    for (let request = 0; request < 11; request++) {
      await expect(backend.anonymous.admin.requestCode({ email })).resolves.toEqual({ sent: true });
      passTime(MINUTE + 1000);
    }
    expect(sent()).toBe(10);

    passTime(HOUR + 1000);
    await backend.anonymous.admin.requestCode({ email });
    expect(sent()).toBe(11);
  });

  it('sends no sign-in code to a request from an IP address past 20 in 10 minutes', async () => {
    const backend = await adminOn();
    const { email } = backend.owner;
    const sent = () => backend.mailer.sent.filter((mail) => mail.to === email).length;
    const before = sent();
    for (let stranger = 0; stranger < 20; stranger++) {
      await backend.anonymous.admin.requestCode({
        email: `stranger-${String(stranger)}@example.com`,
      });
    }

    await expect(backend.anonymous.admin.requestCode({ email })).resolves.toEqual({ sent: true });
    expect(sent()).toBe(before);
  });

  it('answers the TOTP set-up it showed again to a repeated request with new recovery codes, the last of which sign in', async () => {
    const backend = await adminOn();
    const email = `admin-${randomUUID()}@example.com`;
    await createAdminStore(backend.database).addAdminUser({
      email,
      role: 'admin',
      createdAt: new Date(),
    });
    await backend.anonymous.admin.requestCode({ email });
    const code = backend.mailer.codeSentTo(email);
    const verify = async () => {
      const shown = await backend.anonymous.admin.verifyCode({ email, code });
      if (shown.next !== 'enrol') throw new Error('no TOTP set-up shown');
      return shown;
    };

    const together = await Promise.all([verify(), verify()]);
    const again = await verify();

    expect(together[1].secret).toBe(together[0].secret);
    expect(again.secret).toBe(together[0].secret);
    expect(again.otpauthUrl).toBe(together[0].otpauthUrl);
    expect(again.recoveryCodes).toHaveLength(10);
    expect(
      again.recoveryCodes.filter((shown) => together[0].recoveryCodes.includes(shown)),
    ).toEqual([]);
    const [recoveryCode] = again.recoveryCodes;
    const [earlier] = together[0].recoveryCodes;
    if (recoveryCode === undefined || earlier === undefined)
      throw new Error('no recovery code shown');
    const signIn = await backend.request('/v1/admin/sign-in', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...adminHeaders() },
      body: JSON.stringify({
        email,
        code,
        factor: { kind: 'totp', totp: totpOf(hmacSha1, again.secret, new Date()) },
      }),
    });
    expect(signIn.status).toBe(200);
    expect(await signIn.json()).not.toHaveProperty('recoveryCodes');
    expect(
      (await signInAgain(backend, email, { kind: 'recovery', recoveryCode: earlier })).status,
    ).toBe(401);
    expect((await signInAgain(backend, email, { kind: 'recovery', recoveryCode })).status).toBe(
      200,
    );
  });

  it('refuses a sign-in whose TOTP the vault no longer opens, until a server command resets it', async () => {
    const backend = await adminOn();
    const { email, enrolment } = await signedInAdmin(backend, 'admin');
    const [recoveryCode] = enrolment.recoveryCodes;
    if (recoveryCode === undefined) throw new Error('no recovery code shown');
    // The TOTP as sealed under another `AUTH_SECRET`: rotated, or another Deployment's.
    await backend.database.db
      .update(adminUsers)
      .set({ totpSecret: createSecretVault('the secret before').seal(enrolment.secret) })
      .where(eq(adminUsers.email, email));
    await backend.anonymous.admin.requestCode({ email });
    const code = backend.mailer.codeSentTo(email);
    const signInWith = (factor: object) =>
      backend.request('/v1/admin/sign-in', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...adminHeaders() },
        body: JSON.stringify({ email, code, factor }),
      });

    // The emailed code alone never sets up a new TOTP in place of one that is on.
    await expect(backend.anonymous.admin.verifyCode({ email, code })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    const totp = totpOf(hmacSha1, enrolment.secret, new Date(Date.now() + 30_000));
    expect((await signInWith({ kind: 'totp', totp })).status).toBe(409);
    expect((await signInWith({ kind: 'recovery', recoveryCode })).status).toBe(409);

    const admin = createAdminAccess({
      store: createAdminStore(backend.database),
      clock: systemClock,
      random: systemRandom,
      hash: hashToken,
    });
    const out: string[] = [];
    const reset = await runAdminCommand(
      ['totp', 'reset', email.toUpperCase()],
      adminCommandDeps(admin, backend.database),
      { out: (line) => out.push(line), err: (line) => out.push(line) },
    );

    expect(reset).toBe(0);
    expect(await admin.actions()).toContainEqual(
      expect.objectContaining({
        who: { kind: 'command', command: 'pnpm admin totp reset' },
        what: 'admin.user.totp-reset',
        before: { email, role: 'admin' },
      }),
    );
    // The six digits sent while the TOTP was on set up no other: a new code does.
    await expect(backend.anonymous.admin.verifyCode({ email, code })).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
    passTime(MINUTE + 1000);
    const again = await signInAdmin(backend, email);
    expect(again.enrolment.secret).not.toBe(enrolment.secret);
    await expect(again.client.admin.me()).resolves.toEqual({ email, role: 'admin' });
  });

  it('resets the TOTP only of an active Admin user', async () => {
    const backend = await adminOn();
    const admin = createAdminAccess({
      store: createAdminStore(backend.database),
      clock: systemClock,
      random: systemRandom,
      hash: hashToken,
    });
    const err: string[] = [];

    const reset = await runAdminCommand(
      ['totp', 'reset', `nobody-${randomUUID()}@example.com`],
      adminCommandDeps(admin, backend.database),
      { out: () => undefined, err: (line) => err.push(line) },
    );

    expect(reset).toBe(1);
    expect(err).toHaveLength(1);
  });

  it('sets the TOTP up only with a long emailed code; six digits do once it is on', async () => {
    const backend = await adminOn();
    const { email, code } = await notSignedInYet(backend);
    expect(code).toMatch(/^[2-9a-z]{10}$/);
    // As a phone's keyboard may write it.
    await expect(
      backend.anonymous.admin.verifyCode({ email, code: ` ${code.toUpperCase()} ` }),
    ).resolves.toMatchObject({ next: 'enrol' });

    await backend.anonymous.admin.requestCode({ email: backend.owner.email });
    expect(backend.mailer.codeSentTo(backend.owner.email)).toMatch(/^[0-9]{6}$/);
  });

  it('shows a new TOTP secret with each new emailed code, and drops the one shown before', async () => {
    const backend = await adminOn();
    const { email, code } = await notSignedInYet(backend);
    const first = await backend.anonymous.admin.verifyCode({ email, code });
    if (first.next !== 'enrol') throw new Error('no TOTP set-up shown');

    passTime(MINUTE + 1000);
    await backend.anonymous.admin.requestCode({ email });
    const later = backend.mailer.codeSentTo(email);
    await expect(
      backend.anonymous.admin.signIn({
        email,
        code: later,
        factor: { kind: 'totp', totp: totpOf(hmacSha1, first.secret, new Date()) },
      }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    const second = await backend.anonymous.admin.verifyCode({ email, code: later });

    expect(second).toMatchObject({ next: 'enrol' });
    expect(second).not.toMatchObject({ secret: first.secret });
  });

  it('keeps the code just sent when another is asked within a minute', async () => {
    const backend = await adminOn();
    const { email, code } = await notSignedInYet(backend);

    await backend.clientWith(adminHeaders(), newIp()).admin.requestCode({ email });
    expect(sentTo(backend, email)).toBe(1);
    await expect(backend.anonymous.admin.verifyCode({ email, code })).resolves.toMatchObject({
      next: 'enrol',
    });

    passTime(MINUTE + 1000);
    await backend.anonymous.admin.requestCode({ email });
    expect(sentTo(backend, email)).toBe(2);
  });

  it('sends a code at once after one whose email failed', async () => {
    const backend = await adminOn();
    const { email } = backend.owner;
    const before = sentTo(backend, email);
    backend.mailer.failNext();
    await backend.anonymous.admin.requestCode({ email });

    await vi.waitFor(async () => {
      await backend.anonymous.admin.requestCode({ email });
      expect(sentTo(backend, email)).toBe(before + 1);
    });
  });

  it('takes a device cookie it cannot read as an unknown device, and sends the code', async () => {
    const backend = await adminOn();
    const { email } = backend.owner;
    for (const value of ['.a.b', '..', '', 'x']) {
      const before = sentTo(backend, email);
      await expect(
        backend
          .clientWith(adminHeaders(`slovo_admin_device=${value}`), newIp())
          .admin.requestCode({ email }),
      ).resolves.toEqual({ sent: true });
      expect(sentTo(backend, email)).toBe(before + 1);
      passTime(MINUTE + 1000);
    }
  });

  it('sends a code at once after a request whose code could not be kept', async () => {
    const backend = await adminOn();
    const { email } = backend.owner;
    const before = sentTo(backend, email);
    const from = { ip: newIp(), device: undefined };
    const failing = wiredSignIn(backend, {
      store: { setSignInCode: () => Promise.reject(new Error('the database is away')) },
    });

    await expect(failing.requestCode(email, from)).rejects.toThrow('the database is away');
    await wiredSignIn(backend, {}).requestCode(email, from);

    expect(sentTo(backend, email)).toBe(before + 1);
  });

  it('sends a known device its code while a request over its own limits is refused', async () => {
    const backend = await adminOn();
    const { email } = backend.owner;
    const before = sentTo(backend, email);
    const limits = createRateLimits(backend.database, { secret: 'limits' });
    const known = {
      ip: newIp(),
      device: createSecretVault('sign-in').seal(
        ['device', 'known', String(Date.now() + DAY), email].join(' '),
      ),
    };
    // The known device asks while the other request is being counted.
    const refused = wiredSignIn(backend, {
      rateLimits: {
        take: async (key, limit, now, weight) => {
          if (!key.startsWith('adminCodeRequests:')) return limits.take(key, limit, now, weight);
          await wiredSignIn(backend, {}).requestCode(email, known);
          return { taken: false, windowEnds: new Date(now.getTime() + MINUTE) };
        },
      },
    });

    await refused.requestCode(email, { ip: newIp(), device: undefined });
    expect(sentTo(backend, email)).toBe(before + 1);

    // The refused request leaves the minute of the code sent as it was.
    await wiredSignIn(backend, {}).requestCode(email, known);
    expect(sentTo(backend, email)).toBe(before + 1);
  });

  it('refuses the first sign-in when a new code replaces its TOTP set-up meanwhile', async () => {
    const backend = await adminOn();
    const email = `fresh-${randomUUID()}@example.com`;
    const store = createAdminStore(backend.database);
    await store.addAdminUser({ email, role: 'admin', createdAt: new Date() });
    const from = { ip: newIp(), device: undefined };
    const signIn = wiredSignIn(backend, {});
    await signIn.requestCode(email, from);
    const code = backend.mailer.codeSentTo(email);
    const shown = await signIn.verifyCode(email, code, from);
    if (!shown.ok || shown.next !== 'enrol') throw new Error('no TOTP set-up shown');
    passTime(MINUTE + 1000);
    // The new code is asked once the sign-in has checked its TOTP.
    const overtaken = wiredSignIn(backend, {
      store: {
        spendTotpStep: async (adminUserId, step) => {
          const spent = await store.spendTotpStep(adminUserId, step);
          await signIn.requestCode(email, from);
          return spent;
        },
      },
    });

    const totp = (secret: string) =>
      ({ kind: 'totp', totp: totpOf(hmacSha1, secret, new Date()) }) as const;
    await expect(overtaken.signIn(email, code, totp(shown.secret), from)).resolves.toMatchObject({
      ok: false,
      reason: 'wrong-code',
    });

    // The new code sets the TOTP up, and the next sign-in asks for it.
    const later = backend.mailer.codeSentTo(email);
    expect(later).not.toBe(code);
    const again = await signIn.verifyCode(email, later, from);
    if (!again.ok || again.next !== 'enrol') throw new Error('no TOTP set-up shown');
    await expect(signIn.signIn(email, later, totp(again.secret), from)).resolves.toMatchObject({
      ok: true,
    });
    await signIn.requestCode(email, from);
    await expect(signIn.verifyCode(email, backend.mailer.codeSentTo(email), from)).resolves.toEqual(
      { ok: true, next: 'totp' },
    );
  });

  it('counts the codes sent to an email per IP address: one that used its own up stops no other', async () => {
    const backend = await adminOn();
    const { email } = await notSignedInYet(backend);
    for (let request = 0; request < 12; request++) {
      passTime(MINUTE + 1000);
      await backend.anonymous.admin.requestCode({ email });
    }
    expect(sentTo(backend, email)).toBe(10);

    await backend.clientWith(adminHeaders(), newIp()).admin.requestCode({ email });
    expect(sentTo(backend, email)).toBe(11);
  });

  it('sends an email at most forty codes an hour to unknown devices, and still one to a device that signed in', async () => {
    const backend = await adminOn();
    const { email, device } = backend.owner;
    // The set-up's own code is an hour old.
    passTime(HOUR + 1000);
    const before = sentTo(backend, email);
    for (let request = 0; request < 42; request++) {
      await backend.clientWith(adminHeaders(), newIp()).admin.requestCode({ email });
      passTime(MINUTE + 1000);
    }
    expect(sentTo(backend, email)).toBe(before + 40);

    await backend.clientWith(adminHeaders(device), newIp()).admin.requestCode({ email });
    expect(sentTo(backend, email)).toBe(before + 41);
  });

  it('signs a device in that signed in before while the email is blocked for the others', async () => {
    const backend = await adminOn();
    const { email, enrolment, device } = backend.owner;
    await backend.anonymous.admin.requestCode({ email });
    const code = backend.mailer.codeSentTo(email);
    for (let attempt = 0; attempt < 10; attempt++) {
      await backend
        .clientWith(adminHeaders(), newIp())
        .admin.verifyCode({ email, code: 'wrong!' })
        .catch(() => undefined);
    }
    passTime(30_000);
    const signIn = (headers: Record<string, string>) =>
      backend.clientWith(headers, newIp()).admin.signIn({
        email,
        code,
        factor: { kind: 'totp', totp: totpOf(hmacSha1, enrolment.secret, new Date()) },
      });

    await expect(signIn(adminHeaders())).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    await expect(signIn(adminHeaders('slovo_admin_device=made.up.value'))).rejects.toMatchObject({
      code: 'TOO_MANY_REQUESTS',
    });
    await expect(signIn(adminHeaders(device))).resolves.toMatchObject({ email });
  });

  it('blocks a known device after three failures of its own, and knows it for its own person only', async () => {
    const backend = await adminOn();
    const { device } = backend.owner;
    const guess = (email: string, cookie?: string) =>
      backend.clientWith(adminHeaders(cookie), newIp()).admin.verifyCode({ email, code: 'wrong!' });

    for (let attempt = 0; attempt < 4; attempt++) {
      await expect(guess(backend.owner.email, device)).rejects.toMatchObject({
        code: attempt < 2 ? 'UNAUTHORIZED' : 'TOO_MANY_REQUESTS',
      });
    }

    const other = await signedInAdmin(backend, 'admin');
    for (let attempt = 0; attempt < 10; attempt++) {
      await guess(other.email).catch(() => undefined);
    }
    await expect(guess(other.email, device)).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
  });

  it('knows a device for 180 days, by a cookie the sign-in alone is sent', async () => {
    const backend = await adminOn();
    const { email, enrolment, device } = backend.owner;
    passTime(30_000);
    const totp = totpOf(hmacSha1, enrolment.secret, new Date());

    const set = (await signInAgain(backend, email, { kind: 'totp', totp })).headers
      .getSetCookie()
      .find((cookie) => cookie.startsWith('slovo_admin_device='));

    expect(set).toContain('Path=/v1/admin/sign-in;');
    expect(set).toContain(`Max-Age=${String((180 * DAY) / 1000)};`);
    expect(set).toContain('HttpOnly; Secure; SameSite=Strict');

    passTime(180 * DAY);
    const guess = (cookie?: string) =>
      backend.clientWith(adminHeaders(cookie), newIp()).admin.verifyCode({ email, code: 'wrong!' });
    for (let attempt = 0; attempt < 10; attempt++) await guess().catch(() => undefined);
    await expect(guess(device)).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
  });

  it('checks at most thirty codes from one IP address in 10 minutes, whatever the emails and the step', async () => {
    const backend = await adminOn();
    const { admin } = backend.clientWith(adminHeaders(), newIp());
    const check = (index: number): Promise<unknown> => {
      const email = `stranger-${randomUUID()}@example.com`;
      return index % 2 === 0
        ? admin.verifyCode({ email, code: '000000' })
        : admin.signIn({ email, code: '000000', factor: { kind: 'totp', totp: '000000' } });
    };

    for (let index = 0; index < 30; index++) {
      await expect(check(index)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    }
    await expect(check(0)).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    await expect(check(1)).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });

    passTime(10 * MINUTE + 1000);
    await expect(check(0)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('writes a code for an email with no Admin user too, under no email', async () => {
    const backend = await adminOn();
    const stranger = `stranger-${randomUUID()}@example.com`;
    await backend.anonymous.admin.requestCode({ email: stranger });

    const rows = await backend.database.db.select().from(adminSignInCodes);
    const emails = rows.map(({ email }) => email);
    expect(emails).toContain('');
    expect(emails).not.toContain(stranger);
  });

  it('refuses a write without the admin header', async () => {
    const backend = await adminOn();
    const bare = backend.clientWith({});

    await expect(bare.admin.requestCode({ email: backend.owner.email })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});

describe('an admin session', () => {
  it('ends after 8 idle hours', async () => {
    const backend = await adminOn();
    const { client } = await signedInAdmin(backend, 'admin');

    passTime(7 * HOUR);
    await expect(client.admin.me()).resolves.toMatchObject({ role: 'admin' });
    passTime(8 * HOUR + 1000);

    await expect(client.admin.me()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('ends 30 days after it began, used or not', async () => {
    const backend = await adminOn();
    const { client } = await signedInAdmin(backend, 'admin');

    // Used every 7 hours, never idle for 8.
    for (let used = 0; used + 7 * HOUR < 30 * DAY; used += 7 * HOUR) {
      await expect(client.admin.me()).resolves.toMatchObject({ role: 'admin' });
      passTime(7 * HOUR);
    }
    passTime(7 * HOUR);

    await expect(client.admin.me()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('lists in «Мої сесії», and «Вийти всюди» ends the Admin user’s sessions only', async () => {
    const backend = await adminOn();
    const first = await signedInAdmin(backend, 'admin');
    const second = await signInAgain(backend, first.email, {
      kind: 'totp',
      // The next step: the set-up spent this one.
      totp: totpOf(hmacSha1, first.enrolment.secret, new Date(Date.now() + 30_000)),
    });
    const other = backend.clientWith(
      adminHeaders((second.headers.get('set-cookie') ?? '').split(';')[0]),
    );

    const { sessions } = await first.client.admin.sessions();
    expect(sessions).toHaveLength(2);
    expect(sessions.filter((session) => session.current)).toHaveLength(1);

    await expect(other.admin.signOutEverywhere()).resolves.toEqual({ signedOut: true });

    await expect(first.client.admin.me()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(other.admin.me()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(backend.owner.client.admin.me()).resolves.toMatchObject({ role: 'owner' });
  });

  it('ends on sign-out, which clears the cookie', async () => {
    const backend = await adminOn();
    const { cookie, client } = await signedInAdmin(backend, 'admin');

    const response = await backend.request('/v1/admin/sign-out', {
      method: 'POST',
      headers: adminHeaders(cookie),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
    await expect(client.admin.me()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('opens Безпека to a Власник only', async () => {
    const backend = await adminOn();
    const adminUser = await signedInAdmin(backend, 'admin');

    await expect(adminUser.client.admin.actions({})).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(backend.owner.client.admin.actions({})).resolves.toHaveProperty('actions');
  });
});

describe("the vault of the admin's TOTP secrets", () => {
  it('opens what it sealed and refuses a value whose tag was cut short', () => {
    const vault = createSecretVault(`fake-secret-${randomUUID()}`);
    const sealed = vault.seal('JBSWY3DPEHPK3PXP');
    const [iv = '', tag = '', body = ''] = sealed.split('.');
    const short = Buffer.from(tag, 'base64url').subarray(0, 4).toString('base64url');

    expect(vault.open(sealed)).toBe('JBSWY3DPEHPK3PXP');
    expect(vault.open([iv, short, body].join('.'))).toBeUndefined();
    for (const malformed of ['', '..', ['', tag, body].join('.'), 'x']) {
      expect(vault.open(malformed)).toBeUndefined();
    }
  });
});
