import { randomUUID } from 'node:crypto';

import { CODE_EMAIL_LIMITS } from '@slovo/server-core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { rateLimits } from '../database/schema';

import { createRateLimits } from '../rate-limits';
import { alertText } from '../alerts/owner-chat';
import { newIp, passTime, TEST_AUTH_SECRET, testApp } from '../test-support';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

/** An email no other test uses. */
const newEmail = () => `reader-${randomUUID()}@example.com`;

/** The backend, and the sign-in requests whose answers' status and headers a test reads. */
function limitedApp() {
  const backend = testApp();
  const post = (path: string, body: object, ip?: string) =>
    backend.request(
      `/v1/account/${path}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      },
      ip,
    );
  return {
    ...backend,
    requestCode: (email: string, ip?: string) =>
      post('sign-in-codes', { email, editionId: 'uk' }, ip),
    verifyCode: (email: string, ip?: string, code = '000000') =>
      post('sessions', { email, code }, ip),
    signInWithGoogle: (email: string, ip?: string) =>
      post('google-sessions', { idToken: backend.google.token({ email }), editionId: 'uk' }, ip),
    signInWithApple: (email: string, ip?: string) =>
      post('apple-sessions', { idToken: backend.apple.token({ email }), editionId: 'uk' }, ip),
  };
}

/**
 * What a refused request answers: 429 `TOO_MANY_REQUESTS` with the contract's
 * message and `Retry-After` in seconds.
 */
async function refusal(response: Response) {
  const { code, message } = (await response.json()) as { code: string; message: string };
  return {
    status: response.status,
    code,
    message,
    retryAfter: response.headers.get('retry-after'),
  };
}

/** Codes sent to the email a minute apart, so none is a repeat of the one before, from the IP addresses. */
async function sendCodes(
  { clientFrom }: Pick<ReturnType<typeof limitedApp>, 'clientFrom'>,
  email: string,
  count: number,
  ipOf: () => string,
) {
  for (let sent = 0; sent < count; sent++) {
    await clientFrom(ipOf()).account.requestCode({ email, editionId: 'uk' });
    passTime(MINUTE);
  }
}

describe('the codes one IP address asks for one email', () => {
  it('are at most 5 an hour: the 6th is TOO_MANY_REQUESTS with Retry-After, sends nothing, and opens again after the hour', async () => {
    const backend = limitedApp();
    const { requestCode, mailer } = backend;
    const email = newEmail();
    const ip = newIp();
    await sendCodes(backend, email, 5, () => ip);

    const sixth = await requestCode(email, ip);

    expect(await refusal(sixth)).toEqual({
      status: 429,
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many requests',
      // The hour began with the first code, 5 minutes ago.
      retryAfter: String(55 * 60),
    });
    expect(mailer.sent.filter((mail) => mail.to === email)).toHaveLength(5);
    // Another email is not held back.
    expect((await requestCode(newEmail(), ip)).status).toBe(200);

    passTime(55 * MINUTE);
    expect((await requestCode(email, ip)).status).toBe(200);
  });

  it('are at most 10 a day: the 11th is TOO_MANY_REQUESTS with Retry-After until the day ends', async () => {
    const backend = limitedApp();
    const { requestCode, mailer } = backend;
    const email = newEmail();
    const ip = newIp();
    await sendCodes(backend, email, 5, () => ip);
    passTime(HOUR);
    await sendCodes(backend, email, 5, () => ip);
    // A fresh hour, so only the day's limit refuses.
    passTime(HOUR);

    const eleventh = await requestCode(email, ip);

    expect(await refusal(eleventh)).toMatchObject({
      status: 429,
      // The day began with the first code, 2 hours and 10 minutes ago.
      retryAfter: String(22 * 60 * 60 - 10 * 60),
    });
    expect(mailer.sent.filter((mail) => mail.to === email)).toHaveLength(10);

    passTime(22 * HOUR);
    expect((await requestCode(email, ip)).status).toBe(200);
  });

  it('leave the reader at another address to ask for a code and sign in', async () => {
    const backend = limitedApp();
    const { clientFrom, requestCode, mailer } = backend;
    const email = newEmail();
    const other = newIp();
    await sendCodes(backend, email, 5, () => other);
    passTime(HOUR);
    await sendCodes(backend, email, 5, () => other);
    expect((await requestCode(email, other)).status).toBe(429);

    const reader = clientFrom(newIp());
    await expect(reader.account.requestCode({ email, editionId: 'uk' })).resolves.toEqual({});
    await expect(
      reader.account.verifyCode({ email, code: mailer.codeSentTo(email) }),
    ).resolves.toMatchObject({ email });
  });
});

describe('the codes one IPv6 /48 asks for one email', () => {
  it('are at most 10 an hour, and leave the reader elsewhere to ask', async () => {
    const backend = limitedApp();
    const { requestCode } = backend;
    const email = newEmail();
    let network = 0;
    await sendCodes(backend, email, 10, () => `2001:db8:b:${String((network += 1))}::1`);

    expect((await requestCode(email, '2001:db8:b:ff::1')).status).toBe(429);
    expect((await requestCode(email, newIp())).status).toBe(200);
  });
});

describe('the codes sent to one email, asked from every IP address together', () => {
  it('are at most 20 an hour, and open again when the hour has passed', async () => {
    const backend = limitedApp();
    const { requestCode, mailer } = backend;
    const email = newEmail();
    await sendCodes(backend, email, 20, newIp);

    expect(await refusal(await requestCode(email, newIp()))).toMatchObject({
      status: 429,
      retryAfter: String(40 * 60),
    });
    expect(mailer.sent.filter((mail) => mail.to === email)).toHaveLength(20);

    passTime(40 * MINUTE);
    expect((await requestCode(email, newIp())).status).toBe(200);
  });

  it('are at most 40 a day, and open again the next day', async () => {
    const backend = limitedApp();
    const { requestCode } = backend;
    const email = newEmail();
    await sendCodes(backend, email, 20, newIp);
    passTime(HOUR);
    await sendCodes(backend, email, 20, newIp);
    passTime(HOUR);

    expect(await refusal(await requestCode(email, newIp()))).toMatchObject({
      status: 429,
      retryAfter: String(22 * 60 * 60 - 40 * 60),
    });

    passTime(22 * HOUR);
    expect((await requestCode(email, newIp())).status).toBe(200);
  });
});

describe('the codes sent to every reader together', () => {
  // The totals are the database's, which the tests of this file share, so each test starts and leaves them empty.
  const forgetTotals = async () => {
    const limits = createRateLimits(testApp().database, { secret: TEST_AUTH_SECRET });
    for (const window of ['hour', 'day']) {
      await limits.clear(`codeEmails:${window}`);
      await limits.clear(`codeEmailsAlerted:${window}`);
    }
  };
  beforeEach(forgetTotals);
  afterEach(forgetTotals);

  /** Counts `sent` more emails in the window without sending them one by one. */
  const alreadySent = (
    { database }: ReturnType<typeof limitedApp>,
    window: 'hour' | 'day',
    sent: number,
  ) =>
    createRateLimits(database, { secret: TEST_AUTH_SECRET }).take(
      `codeEmails:${window}`,
      CODE_EMAIL_LIMITS[window],
      new Date(),
      sent,
    );
  /** An email with an Account, made by its first sign-in. */
  const accountEmail = async ({ signInWithGoogle }: ReturnType<typeof limitedApp>) => {
    const email = newEmail();
    expect((await signInWithGoogle(email, newIp())).status).toBe(200);
    return email;
  };
  const emailAlerts = ({ alerts }: ReturnType<typeof limitedApp>) =>
    alerts.sent.filter((alert) => alert.kind === 'code-emails');

  it.each([
    ['hour', 200, 1000, 800],
    ['day', 1000, 5000, 4000],
  ] as const)(
    'tell the owner once in the %s at %i, and stop at %i until it ends, at %i for emails with no Account',
    async (window, alertAt, most, mostNew) => {
      const backend = limitedApp();
      const { requestCode, mailer } = backend;
      await alreadySent(backend, window, alertAt - 2);
      expect((await requestCode(newEmail(), newIp())).status).toBe(200);
      expect(emailAlerts(backend)).toEqual([]);

      expect((await requestCode(newEmail(), newIp())).status).toBe(200);
      expect((await requestCode(newEmail(), newIp())).status).toBe(200);

      const alert = { kind: 'code-emails', window, threshold: alertAt, limit: most } as const;
      expect(emailAlerts(backend)).toEqual([alert]);
      expect(alertText(alert)).toContain(window === 'hour' ? 'за годину: уже' : 'за добу: уже');
      expect(alertText(alert)).toContain(window === 'hour' ? 'Після 800 ' : 'Після 4');

      await alreadySent(backend, window, mostNew - alertAt - 2);
      expect((await requestCode(newEmail(), newIp())).status).toBe(200);
      expect((await requestCode(newEmail(), newIp())).status).toBe(429);

      // The rest is for the emails with an Account.
      await alreadySent(backend, window, most - mostNew - 1);
      const last = await accountEmail(backend);
      expect((await requestCode(last, newIp())).status).toBe(200);
      const refused = await accountEmail(backend);
      expect(await refusal(await requestCode(refused, newIp()))).toMatchObject({
        status: 429,
        code: 'TOO_MANY_REQUESTS',
        retryAfter: String(CODE_EMAIL_LIMITS[window].windowSeconds),
      });
      expect(mailer.sent.map((mail) => mail.to)).toContain(last);
      expect(mailer.sent.map((mail) => mail.to)).not.toContain(refused);

      passTime(CODE_EMAIL_LIMITS[window].windowSeconds * 1000);
      expect((await requestCode(refused, newIp())).status).toBe(200);
    },
  );

  it('leave the hour as it was when the day refuses an email with no Account', async () => {
    const backend = limitedApp();
    const { requestCode, database } = backend;
    await alreadySent(backend, 'day', 4000);
    expect((await requestCode(newEmail(), newIp())).status).toBe(429);

    const hour = await createRateLimits(database, { secret: TEST_AUTH_SECRET }).peek(
      'codeEmails:hour',
      new Date(),
    );
    expect(hour?.count).toBe(0);
  });

  it('leave the own counts of an email they refuse as they were', async () => {
    const backend = limitedApp();
    const { requestCode } = backend;
    const [email, ip] = [newEmail(), newIp()];
    await alreadySent(backend, 'hour', 1000);
    passTime(30 * MINUTE);
    for (let asked = 0; asked < 6; asked++) {
      expect((await requestCode(email, ip)).status).toBe(429);
    }

    // The total's hour ends, while one the email opened would still run.
    passTime(30 * MINUTE);
    expect((await requestCode(email, ip)).status).toBe(200);
  });

  it('tell the owner again in the next hour, however late the hour before told', async () => {
    const backend = limitedApp();
    const { requestCode } = backend;
    await alreadySent(backend, 'hour', 199);
    passTime(58 * MINUTE);
    await requestCode(newEmail(), newIp());
    expect(emailAlerts(backend)).toHaveLength(1);

    passTime(3 * MINUTE);
    await alreadySent(backend, 'hour', 199);
    await requestCode(newEmail(), newIp());

    expect(emailAlerts(backend)).toHaveLength(2);
  });
});

/** A code that is not the one waiting for the email. */
const wrongCodeFor = ({ mailer }: Pick<ReturnType<typeof limitedApp>, 'mailer'>, email: string) =>
  mailer.codeSentTo(email) === '000000' ? '111111' : '000000';

/** The wrong tries of the code waiting for the email, 5 from each IP address; answers their statuses. */
async function tryWrong(
  backend: ReturnType<typeof limitedApp>,
  email: string,
  ips: readonly string[],
) {
  const code = wrongCodeFor(backend, email);
  const statuses: number[] = [];
  for (const ip of ips) {
    for (let tried = 0; tried < 5; tried++) {
      statuses.push((await backend.verifyCode(email, ip, code)).status);
    }
  }
  return statuses;
}

/** Sends the email `codes` codes a minute apart, each asked from an IP address of its own, and has every one tried from `ipsOf`. */
async function tryCodes(
  backend: ReturnType<typeof limitedApp>,
  email: string,
  codes: number,
  ipsOf: (code: number) => readonly string[],
) {
  for (let code = 0; code < codes; code++) {
    expect((await backend.requestCode(email, newIp())).status).toBe(200);
    await tryWrong(backend, email, ipsOf(code));
    passTime(MINUTE);
  }
}

const newIps = (count: number) => Array.from({ length: count }, newIp);

/** The status and the error code of an answer. */
async function answerOf(response: Response) {
  const { code } = (await response.json()) as { code?: string };
  return { status: response.status, code };
}

describe('the code checks for one email in a day', () => {
  it('are at most 25 from one IP address: the 26th is TOO_MANY_REQUESTS with Retry-After until the day ends', async () => {
    const backend = limitedApp();
    const { requestCode, verifyCode, mailer } = backend;
    const email = newEmail();
    const ip = newIp();
    await tryCodes(backend, email, 5, () => [ip]);
    await requestCode(email, newIp());

    // The right code, so only the limit refuses it.
    const twentySixth = await verifyCode(email, ip, mailer.codeSentTo(email));

    expect(await refusal(twentySixth)).toEqual({
      status: 429,
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many requests',
      retryAfter: String(24 * 60 * 60 - 5 * 60),
    });
    // Another email is not held back, nor is another address.
    const other = newEmail();
    await requestCode(other, newIp());
    expect((await verifyCode(other, ip, mailer.codeSentTo(other))).status).toBe(200);
    expect((await verifyCode(email, newIp(), mailer.codeSentTo(email))).status).toBe(200);
  });

  it('are at most 25 from one IP address that asked for the codes itself', async () => {
    const backend = limitedApp();
    const { requestCode, verifyCode, mailer } = backend;
    const email = newEmail();
    const ip = newIp();
    for (let code = 0; code < 5; code++) {
      await requestCode(email, ip);
      await tryWrong(backend, email, [ip]);
      passTime(MINUTE);
    }
    passTime(HOUR);
    await requestCode(email, ip);

    expect(await answerOf(await verifyCode(email, ip, mailer.codeSentTo(email)))).toEqual({
      status: 429,
      code: 'TOO_MANY_REQUESTS',
    });
  });

  it('are at most 50 from one /48 of IPv6 addresses, which leaves a right code from another signing in', async () => {
    const backend = limitedApp();
    const { requestCode, verifyCode, mailer } = backend;
    const email = newEmail();
    const inNetwork = (host: number) => `2001:db8:48:${host.toString(16)}::1`;
    await tryCodes(backend, email, 5, (code) => [inNetwork(2 * code), inNetwork(2 * code + 1)]);
    await requestCode(email, newIp());

    const right = mailer.codeSentTo(email);
    expect((await verifyCode(email, '2001:db8:48:ffff::1', right)).status).toBe(429);
    // Its refusals leave the count of every address together as it was.
    for (let checked = 0; checked < 20; checked++) {
      expect((await verifyCode(email, inNetwork(checked), right)).status).toBe(429);
    }
    expect((await verifyCode(email, '2001:db8:49::1', right)).status).toBe(200);
  });

  it('are at most 60 from every IP address that did not ask for the code: for the 61st the code is spent, until the day ends', async () => {
    const backend = limitedApp();
    const { requestCode, verifyCode, mailer } = backend;
    const email = newEmail();
    await tryCodes(backend, email, 3, () => newIps(4));
    await requestCode(email, newIp());

    expect(await answerOf(await verifyCode(email, newIp(), mailer.codeSentTo(email)))).toEqual({
      status: 429,
      code: 'CODE_SPENT',
    });

    passTime(24 * HOUR);
    await requestCode(email, newIp());
    expect((await verifyCode(email, newIp(), mailer.codeSentTo(email))).status).toBe(200);
  });

  it('leave the address a code was asked from to sign in with it once the others have used theirs', async () => {
    const backend = limitedApp();
    const { requestCode, verifyCode, mailer } = backend;
    const email = newEmail();
    await tryCodes(backend, email, 3, () => newIps(4));
    const reader = newIp();
    await requestCode(email, reader);

    // The others can't spend the code either.
    expect(new Set(await tryWrong(backend, email, newIps(5)))).toEqual(new Set([429]));
    expect((await verifyCode(email, reader, mailer.codeSentTo(email))).status).toBe(200);
  });

  it('give the address a code was asked from one check of its own a code, so a wrong one spends the code', async () => {
    const backend = limitedApp();
    const { requestCode, verifyCode, mailer } = backend;
    const email = newEmail();
    await tryCodes(backend, email, 3, () => newIps(4));
    const reader = newIp();
    await requestCode(email, reader);

    const spent = { status: 429, code: 'CODE_SPENT' };
    const wrong = wrongCodeFor(backend, email);
    expect(await answerOf(await verifyCode(email, reader, wrong))).toEqual(spent);
    const right = mailer.codeSentTo(email);
    expect(await answerOf(await verifyCode(email, reader, right))).toEqual(spent);

    // A new code, asked for at once, comes with a check of its own.
    expect((await requestCode(email, reader)).status).toBe(200);
    expect((await verifyCode(email, reader, mailer.codeSentTo(email))).status).toBe(200);
  });

  it('keep the check of its own for the reader when another address asks for a newer code', async () => {
    const backend = limitedApp();
    const { requestCode, verifyCode, mailer } = backend;
    const email = newEmail();
    await tryCodes(backend, email, 3, () => newIps(4));
    const reader = newIp();
    await requestCode(email, reader);
    passTime(MINUTE);
    await requestCode(email, newIp());

    expect((await verifyCode(email, reader, mailer.codeSentTo(email))).status).toBe(200);
  });

  it("keep the check of its own for the reader when others of its /48 have used the network's", async () => {
    const backend = limitedApp();
    const { requestCode, verifyCode, mailer } = backend;
    const email = newEmail();
    const inNetwork = (host: number) => `2001:db8:4a:${host.toString(16)}::1`;
    await tryCodes(backend, email, 5, (code) => [inNetwork(2 * code), inNetwork(2 * code + 1)]);
    await requestCode(email, inNetwork(0xff));

    expect((await verifyCode(email, inNetwork(0xff), mailer.codeSentTo(email))).status).toBe(200);
  });

  it('are never more than 100, the kept ones included, however the days of the codes and the checks fall', async () => {
    const backend = limitedApp();
    const { requestCode, verifyCode, mailer } = backend;
    const email = newEmail();
    // The day of the codes opens 23 hours before the day of the checks.
    await requestCode(email, newIp());
    passTime(23 * HOUR);
    await tryCodes(backend, email, 3, () => newIps(4));
    // 15 kept checks in the first day of the codes, 25 in the next, within the 20 codes an hour.
    for (const kept of [15, 20, 5]) {
      for (let checked = 0; checked < kept; checked++) {
        const asker = newIp();
        expect((await requestCode(email, asker)).status).toBe(200);
        const wrong = wrongCodeFor(backend, email);
        expect((await answerOf(await verifyCode(email, asker, wrong))).code).toBe('CODE_SPENT');
      }
      passTime(HOUR);
    }
    const asker = newIp();
    expect((await requestCode(email, asker)).status).toBe(200);

    expect(await answerOf(await verifyCode(email, asker, mailer.codeSentTo(email)))).toEqual({
      status: 429,
      code: 'TOO_MANY_REQUESTS',
    });
  });

  it("tell a reader whose request repeated another address's to ask for a new code, which signs in at once", async () => {
    const backend = limitedApp();
    const { requestCode, verifyCode, mailer } = backend;
    const email = newEmail();
    await tryCodes(backend, email, 3, () => newIps(4));
    await requestCode(email, newIp());
    const reader = newIp();
    const sent = mailer.sent.length;
    expect((await requestCode(email, reader)).status).toBe(200);
    expect(mailer.sent).toHaveLength(sent);

    expect(await answerOf(await verifyCode(email, reader, mailer.codeSentTo(email)))).toEqual({
      status: 429,
      code: 'CODE_SPENT',
    });
    expect((await requestCode(email, reader)).status).toBe(200);
    expect(mailer.sent).toHaveLength(sent + 1);
    expect((await verifyCode(email, reader, mailer.codeSentTo(email))).status).toBe(200);
  });

  it('of one /48, its kept ones included, leave the others theirs', async () => {
    const backend = limitedApp();
    const { requestCode, verifyCode, mailer } = backend;
    const email = newEmail();
    const inNetwork = (host: number) => `2001:db8:4b:${host.toString(16)}::1`;
    await tryCodes(backend, email, 5, (code) => [inNetwork(2 * code), inNetwork(2 * code + 1)]);
    for (let kept = 0; kept < 10; kept++) {
      const asker = inNetwork(0x100 + kept);
      expect((await requestCode(email, asker)).status).toBe(200);
      await verifyCode(email, asker, wrongCodeFor(backend, email));
    }
    passTime(HOUR);
    await requestCode(email, newIp());

    expect((await verifyCode(email, newIp(), mailer.codeSentTo(email))).status).toBe(200);
  });

  it('refused count nothing: the address signs in with a code it then asks for', async () => {
    const backend = limitedApp();
    const { requestCode, verifyCode, mailer } = backend;
    const email = newEmail();
    await tryCodes(backend, email, 3, () => newIps(4));
    await requestCode(email, newIp());
    const reader = newIp();
    for (let checked = 0; checked < 26; checked++) {
      expect((await verifyCode(email, reader)).status).toBe(429);
    }

    await requestCode(email, reader);
    expect((await verifyCode(email, reader, mailer.codeSentTo(email))).status).toBe(200);
  });

  it('count nothing while no code waits: before one is asked for, and once it signed in', async () => {
    const backend = limitedApp();
    const { requestCode, verifyCode, mailer } = backend;
    const email = newEmail();
    const expired = { status: 400, code: 'CODE_EXPIRED' };
    const ip = newIp();
    const checkMany = async () => {
      for (let checked = 0; checked < 70; checked++) {
        const from = checked < 28 ? ip : newIp();
        expect(await answerOf(await verifyCode(email, from))).toEqual(expired);
      }
    };
    await checkMany();
    await requestCode(email, newIp());
    expect((await verifyCode(email, newIp(), mailer.codeSentTo(email))).status).toBe(200);
    passTime(10 * MINUTE);
    await checkMany();

    // Every address has its whole day: one that asked for nothing signs in.
    passTime(10 * MINUTE);
    await requestCode(email, newIp());
    expect((await verifyCode(email, ip, mailer.codeSentTo(email))).status).toBe(200);
  });

  it('count nothing once the code is spent, for one address or for all', async () => {
    const backend = limitedApp();
    const { requestCode, verifyCode, mailer } = backend;
    const email = newEmail();
    const spent = { status: 429, code: 'CODE_SPENT' };
    const ip = newIp();
    await requestCode(email, newIp());
    await tryWrong(backend, email, [ip]);
    for (let checked = 0; checked < 22; checked++) {
      expect(await answerOf(await verifyCode(email, ip))).toEqual(spent);
    }
    await tryWrong(backend, email, newIps(3));
    for (let checked = 0; checked < 50; checked++) {
      expect(await answerOf(await verifyCode(email, newIp()))).toEqual(spent);
    }

    passTime(10 * MINUTE);
    await requestCode(email, newIp());
    expect((await verifyCode(email, ip, mailer.codeSentTo(email))).status).toBe(200);
  });
});

describe('the code requests from one IP address', () => {
  it('are at most 20 in 10 minutes: the 21st is TOO_MANY_REQUESTS with Retry-After, and sends nothing', async () => {
    const { client, clientFrom, requestCode, mailer } = limitedApp();
    for (let sent = 0; sent < 20; sent++) {
      await client.account.requestCode({ email: newEmail(), editionId: 'uk' });
    }
    passTime(4 * MINUTE);
    const email = newEmail();

    const twentyFirst = await requestCode(email);

    expect(await refusal(twentyFirst)).toEqual({
      status: 429,
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many requests',
      retryAfter: '360',
    });
    expect(mailer.sent.filter((mail) => mail.to === email)).toEqual([]);
    expect(mailer.sent).toHaveLength(20);
    // Another IP address is not held back.
    await expect(
      clientFrom(newIp()).account.requestCode({ email, editionId: 'uk' }),
    ).resolves.toEqual({});
  });

  it('are at most 300 a day', async () => {
    const { requestCode } = limitedApp();
    // An IPv4 address, which no limit of an IPv6 /48 holds first.
    const ip = '203.0.113.77';
    for (let sent = 0; sent < 300; sent++) {
      if (sent > 0 && sent % 20 === 0) passTime(10 * MINUTE);
      expect((await requestCode(newEmail(), ip)).status).toBe(200);
    }
    passTime(10 * MINUTE);

    expect(await refusal(await requestCode(newEmail(), ip))).toMatchObject({
      status: 429,
      retryAfter: String(21.5 * 60 * 60),
    });
  });

  it('count an IPv6 client by its /64: the addresses of one share the count', async () => {
    const { clientFrom, requestCode, mailer } = limitedApp();
    for (let sent = 0; sent < 20; sent++) {
      await clientFrom(`2001:db8:7:1::${(sent + 1).toString(16)}`).account.requestCode({
        email: newEmail(),
        editionId: 'uk',
      });
    }
    const email = newEmail();

    // Another address of the same /64, written in full.
    const twentyFirst = await requestCode(email, '2001:0db8:0007:0001:ffff:ffff:ffff:ffff');

    expect(twentyFirst.status).toBe(429);
    expect(mailer.sent.filter((mail) => mail.to === email)).toEqual([]);
    // The next /64 is not held back.
    await expect(
      clientFrom('2001:db8:7:2::1').account.requestCode({ email, editionId: 'uk' }),
    ).resolves.toEqual({});
  });

  it('from one IPv6 /48 are at most 240 an hour, whatever /64 of it asks', async () => {
    const { requestCode } = limitedApp();
    for (let sent = 0; sent < 240; sent++) {
      const ip = `2001:db8:8:${sent.toString(16)}::1`;
      expect((await requestCode(newEmail(), ip)).status).toBe(200);
    }

    expect(await refusal(await requestCode(newEmail(), '2001:db8:8:ffff::1'))).toMatchObject({
      status: 429,
      retryAfter: '3600',
    });
    // The next /48 is not held back.
    expect((await requestCode(newEmail(), '2001:db8:9::1')).status).toBe(200);
  });

  it('count an IPv4-mapped IPv6 address as its IPv4', async () => {
    const { clientFrom, requestCode } = limitedApp();
    for (let sent = 0; sent < 20; sent++) {
      await clientFrom('::ffff:203.0.113.5').account.requestCode({
        email: newEmail(),
        editionId: 'uk',
      });
    }

    expect((await requestCode(newEmail(), '203.0.113.5')).status).toBe(429);
    await expect(
      clientFrom('203.0.113.6').account.requestCode({ email: newEmail(), editionId: 'uk' }),
    ).resolves.toEqual({});
  });

  it('count the IP address of the connection, whatever X-Forwarded-For says', async () => {
    const { request, mailer } = limitedApp();
    // Anyone can send the header, so a new address in each one changes nothing.
    const requestCodeForwarded = (email: string) =>
      request('/v1/account/sign-in-codes', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': newIp() },
        body: JSON.stringify({ email, editionId: 'uk' }),
      });
    for (let sent = 0; sent < 20; sent++) {
      expect((await requestCodeForwarded(newEmail())).status).toBe(200);
    }

    const twentyFirst = await requestCodeForwarded(newEmail());

    expect(twentyFirst.status).toBe(429);
    expect(mailer.sent).toHaveLength(20);
  });

  it('open again when the 10 minutes have passed', async () => {
    const { client, requestCode } = limitedApp();
    for (let sent = 0; sent < 20; sent++) {
      await client.account.requestCode({ email: newEmail(), editionId: 'uk' });
    }
    expect((await requestCode(newEmail())).status).toBe(429);

    passTime(10 * MINUTE);

    await expect(
      client.account.requestCode({ email: newEmail(), editionId: 'uk' }),
    ).resolves.toEqual({});
  });
});

describe('the code checks from one IP address', () => {
  it('are at most 30 in 10 minutes: the 31st is TOO_MANY_REQUESTS with Retry-After', async () => {
    const { client, clientFrom, verifyCode, mailer } = limitedApp();
    for (let checked = 0; checked < 30; checked++) {
      await expect(verifyCode(newEmail())).resolves.toMatchObject({ status: 400 });
    }
    passTime(9 * MINUTE + 59_500);
    // The right code, so only the limit refuses it.
    const email = newEmail();
    await clientFrom(newIp()).account.requestCode({ email, editionId: 'uk' });

    const thirtyFirst = client.account.verifyCode({ email, code: mailer.codeSentTo(email) });
    await expect(thirtyFirst).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS', status: 429 });
    expect(await refusal(await verifyCode(email))).toEqual({
      status: 429,
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many requests',
      // Half a second is left, which counts as a whole one.
      retryAfter: '1',
    });
    // Another IP address is not held back.
    await expect(
      clientFrom(newIp()).account.verifyCode({ email, code: mailer.codeSentTo(email) }),
    ).resolves.toMatchObject({ email });
  });

  it('open again when the 10 minutes have passed', async () => {
    const { client, verifyCode, mailer } = limitedApp();
    for (let checked = 0; checked < 30; checked++) {
      await verifyCode(newEmail());
    }
    const email = newEmail();
    expect((await verifyCode(email)).status).toBe(429);

    passTime(10 * MINUTE);

    // A code lasts as long as the window, so the right one is sent now.
    await client.account.requestCode({ email, editionId: 'uk' });
    await expect(
      client.account.verifyCode({ email, code: mailer.codeSentTo(email) }),
    ).resolves.toMatchObject({ email });
  });
});

describe('a spent Sign-in code', () => {
  it('is CODE_SPENT, a 429 without Retry-After: only a new code signs in, however long one waits', async () => {
    const { client, verifyCode, mailer } = limitedApp();
    const email = newEmail();
    await client.account.requestCode({ email, editionId: 'uk' });
    const code = mailer.codeSentTo(email);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let tries = 0; tries < 5; tries++) {
      await client.account.verifyCode({ email, code: wrong }).catch(() => undefined);
    }

    expect(await refusal(await verifyCode(email))).toEqual({
      status: 429,
      code: 'CODE_SPENT',
      message: 'The code is spent',
      retryAfter: null,
    });
  });
});

describe('the tries of a waiting Sign-in code', () => {
  /** Tries of a code that is not the one waiting, from the IP address. */
  const wrongTries = async (
    { clientFrom, mailer }: ReturnType<typeof limitedApp>,
    email: string,
    ip: string,
    tries: number,
  ) => {
    const wrong = wrongCodeFor({ mailer }, email);
    const answers: unknown[] = [];
    for (let tried = 0; tried < tries; tried++) {
      await clientFrom(ip)
        .account.verifyCode({ email, code: wrong })
        .catch((error: unknown) => answers.push(error));
    }
    return answers;
  };

  it('spent at one IP address leave the right code signing in at another', async () => {
    const backend = limitedApp();
    const { clientFrom, mailer } = backend;
    const email = newEmail();
    const reader = clientFrom(newIp());
    await reader.account.requestCode({ email, editionId: 'uk' });

    const answers = await wrongTries(backend, email, newIp(), 6);

    expect(answers).toMatchObject([
      { code: 'WRONG_CODE', data: { triesLeft: 4 } },
      { code: 'WRONG_CODE', data: { triesLeft: 3 } },
      { code: 'WRONG_CODE', data: { triesLeft: 2 } },
      { code: 'WRONG_CODE', data: { triesLeft: 1 } },
      { code: 'CODE_SPENT' },
      { code: 'CODE_SPENT' },
    ]);
    await expect(
      reader.account.verifyCode({ email, code: mailer.codeSentTo(email) }),
    ).resolves.toMatchObject({ email });
  });

  it('are 10 from one IPv6 /48: its networks leave the right code signing in elsewhere', async () => {
    const backend = limitedApp();
    const { clientFrom, mailer } = backend;
    const email = newEmail();
    const reader = clientFrom(newIp());
    await reader.account.requestCode({ email, editionId: 'uk' });
    for (let network = 1; network <= 5; network++) {
      await wrongTries(backend, email, `2001:db8:a:${String(network)}::1`, 5);
    }

    await expect(
      reader.account.verifyCode({ email, code: mailer.codeSentTo(email) }),
    ).resolves.toMatchObject({ email });
  });

  it('are 20 from every IP address together: then the code is spent for all', async () => {
    const backend = limitedApp();
    const { clientFrom, mailer } = backend;
    const email = newEmail();
    const reader = clientFrom(newIp());
    await reader.account.requestCode({ email, editionId: 'uk' });
    for (let address = 0; address < 4; address++) await wrongTries(backend, email, newIp(), 5);

    await expect(
      reader.account.verifyCode({ email, code: mailer.codeSentTo(email) }),
    ).rejects.toMatchObject({ code: 'CODE_SPENT' });
  });

  it('are whole again at every IP address with a new code, whichever address asked for it', async () => {
    const backend = limitedApp();
    const { clientFrom, mailer } = backend;
    const email = newEmail();
    const [phone, tablet] = [newIp(), newIp()];
    await clientFrom(phone).account.requestCode({ email, editionId: 'uk' });
    await wrongTries(backend, email, phone, 5);
    passTime(MINUTE);

    await clientFrom(tablet).account.requestCode({ email, editionId: 'uk' });

    await expect(
      clientFrom(phone).account.verifyCode({ email, code: mailer.codeSentTo(email) }),
    ).resolves.toMatchObject({ email });
  });
});

describe('the Google sign-ins from one IP address', () => {
  it('are at most 30 in 10 minutes: the 31st is TOO_MANY_REQUESTS with Retry-After', async () => {
    const { clientFrom, google, signInWithGoogle } = limitedApp();
    for (let signedIn = 0; signedIn < 30; signedIn++) {
      await expect(signInWithGoogle(newEmail())).resolves.toMatchObject({ status: 200 });
    }
    passTime(9 * MINUTE + 59_500);

    const email = newEmail();
    expect(await refusal(await signInWithGoogle(email))).toEqual({
      status: 429,
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many requests',
      // Half a second is left, which counts as a whole one.
      retryAfter: '1',
    });
    // Another IP address is not held back.
    await expect(
      clientFrom(newIp()).account.signInWithGoogle({
        idToken: google.token({ email }),
        editionId: 'uk',
      }),
    ).resolves.toMatchObject({ email });
  });

  it('open again when the 10 minutes have passed, and leave the code checks uncounted', async () => {
    const { client, mailer, signInWithGoogle } = limitedApp();
    for (let signedIn = 0; signedIn < 30; signedIn++) {
      await signInWithGoogle(newEmail());
    }
    const email = newEmail();
    expect((await signInWithGoogle(email)).status).toBe(429);
    await client.account.requestCode({ email, editionId: 'uk' });
    await expect(
      client.account.verifyCode({ email, code: mailer.codeSentTo(email) }),
    ).resolves.toMatchObject({ email });

    passTime(10 * MINUTE);

    expect((await signInWithGoogle(email)).status).toBe(200);
  });
});

describe('the Apple sign-ins from one IP address', () => {
  it('are at most 30 in 10 minutes, counted apart from the Google sign-ins and the code checks', async () => {
    const { client, clientFrom, apple, mailer, signInWithApple, signInWithGoogle } = limitedApp();
    for (let signedIn = 0; signedIn < 30; signedIn++) {
      await expect(signInWithApple(newEmail())).resolves.toMatchObject({ status: 200 });
    }
    passTime(9 * MINUTE + 59_500);

    const email = newEmail();
    expect(await refusal(await signInWithApple(email))).toEqual({
      status: 429,
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many requests',
      retryAfter: '1',
    });
    // Another IP address, a Google sign-in and a Sign-in code are not held back.
    await expect(
      clientFrom(newIp()).account.signInWithApple({
        idToken: apple.token({ email }),
        editionId: 'uk',
      }),
    ).resolves.toMatchObject({ email });
    expect((await signInWithGoogle(email)).status).toBe(200);
    await client.account.requestCode({ email, editionId: 'uk' });
    await expect(
      client.account.verifyCode({ email, code: mailer.codeSentTo(email) }),
    ).resolves.toMatchObject({ email });

    passTime(500);
    expect((await signInWithApple(email)).status).toBe(200);
  });
});

describe('the windows the limits keep', () => {
  it('name no email and no IP address: a dump of the table tells nobody who tried to sign in', async () => {
    const { client, clientFrom, database, google, mailer } = limitedApp();
    const email = newEmail();
    const ip = '2001:db8:7:9::15';
    await clientFrom(ip).account.requestCode({ email, editionId: 'uk' });
    await clientFrom(ip).account.verifyCode({ email, code: mailer.codeSentTo(email) });
    await client.account.signInWithGoogle({
      idToken: google.token({ email }),
      editionId: 'uk',
    });

    const keys = (await database.db.select({ key: rateLimits.key }).from(rateLimits)).map(
      (row) => row.key,
    );

    expect(keys.length).toBeGreaterThanOrEqual(5);
    for (const key of keys) {
      expect(key).not.toContain(email);
      expect(key).not.toContain('@');
      expect(key).not.toContain('2001:db8');
      expect(key).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
    }
  });
});
