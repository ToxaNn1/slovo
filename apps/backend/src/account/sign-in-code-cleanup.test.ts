import { randomUUID } from 'node:crypto';

import { like } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import { signInCodeEditions, signInCodes } from '../database/schema';
import { passTime, testApp } from '../test-support';
import { cleanUpSignInCodes } from './authenticator';

const MINUTE = 60 * 1000;

/** An email no other test uses, so the tests share the run's database safely. */
const newEmail = () => `reader-${randomUUID()}@example.com`;

/** What the database keeps of the email in the two tables of Sign-in codes. */
async function keptOf({ db }: ReturnType<typeof testApp>['database'], email: string) {
  const [codes, editions] = await Promise.all([
    db
      .select()
      .from(signInCodes)
      .where(like(signInCodes.identifier, `%${email}`)),
    db
      .select()
      .from(signInCodeEditions)
      .where(like(signInCodeEditions.identifier, `%${email}`)),
  ]);
  return { codes: codes.length, editions: editions.length };
}

describe("the hourly cleanup of Sign-in codes' emails", () => {
  it('deletes the emails of expired codes and keeps those of codes still waiting', async () => {
    const { client, database } = testApp();
    const expired = newEmail();
    const waiting = newEmail();
    await client.account.requestCode({ email: expired, editionId: 'uk' });
    passTime(9 * MINUTE);
    await client.account.requestCode({ email: waiting, editionId: 'uk' });
    passTime(2 * MINUTE);

    await cleanUpSignInCodes(database, new Date());

    expect(await keptOf(database, expired)).toEqual({ codes: 0, editions: 0 });
    expect(await keptOf(database, waiting)).toEqual({ codes: 1, editions: 1 });
  });

  // The rows kept before the cleanup existed: an email with no code at all.
  it('deletes the Edition kept for an email no code waits for', async () => {
    const { database } = testApp();
    const email = newEmail();
    await database.db
      .insert(signInCodeEditions)
      .values({ identifier: `sign-in-otp-${email}`, editionId: 'uk' });

    await cleanUpSignInCodes(database, new Date());

    expect(await keptOf(database, email)).toEqual({ codes: 0, editions: 0 });
  });
});

describe("a Sign-in code's email after the code is checked", () => {
  it('is kept nowhere once the code signed in', async () => {
    const { client, mailer, database } = testApp();
    const email = newEmail();
    await client.account.requestCode({ email, editionId: 'uk' });

    await client.account.verifyCode({ email, code: mailer.codeSentTo(email) });

    expect(await keptOf(database, email)).toEqual({ codes: 0, editions: 0 });
  });

  it('is kept nowhere once the code was tried after it expired', async () => {
    const { client, mailer, database } = testApp();
    const email = newEmail();
    await client.account.requestCode({ email, editionId: 'uk' });
    passTime(10 * MINUTE + 1000);

    await expect(
      client.account.verifyCode({ email, code: mailer.codeSentTo(email) }),
    ).rejects.toMatchObject({ code: 'CODE_EXPIRED' });

    expect(await keptOf(database, email)).toEqual({ codes: 0, editions: 0 });
  });

  it('stays while the code waits after a wrong try', async () => {
    const { client, mailer, database } = testApp();
    const email = newEmail();
    await client.account.requestCode({ email, editionId: 'uk' });
    const code = mailer.codeSentTo(email);

    await expect(
      client.account.verifyCode({ email, code: code === '000000' ? '111111' : '000000' }),
    ).rejects.toMatchObject({ code: 'WRONG_CODE' });

    expect(await keptOf(database, email)).toEqual({ codes: 1, editions: 1 });
    await expect(client.account.verifyCode({ email, code })).resolves.toMatchObject({ email });
  });

  // Bug hunt 25.12, finding 1: better-auth takes the code row out while it
  // checks, so a check sent at the same moment finds no row at all.
  it('stays, and the right code still signs in, after wrong checks sent at once', async () => {
    const { client, mailer, database } = testApp();
    const email = newEmail();
    await client.account.requestCode({ email, editionId: 'uk' });
    const code = mailer.codeSentTo(email);
    const wrong = code === '000000' ? '111111' : '000000';

    const answers = await Promise.allSettled(
      [1, 2, 3, 4].map(() => client.account.verifyCode({ email, code: wrong })),
    );

    for (const answer of answers) {
      expect(answer).toMatchObject({ status: 'rejected', reason: { code: 'WRONG_CODE' } });
    }
    expect(await keptOf(database, email)).toEqual({ codes: 1, editions: 1 });
    await expect(client.account.verifyCode({ email, code })).resolves.toMatchObject({ email });
  });
});
