import { randomUUID } from 'node:crypto';

import type { ApiClient } from '@slovo/contracts/api';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import { accounts, userRecords } from '../database/schema';
import { passTime, testApp } from '../test-support';

const MINUTE = 60 * 1000;

/** An email no other test uses. */
const newEmail = () => `reader-${randomUUID()}@example.com`;

/** The backend, and the way a test signs a device in: a new Session of the email's Account. */
function syncing() {
  const backend = testApp();
  const { client, clientOf, mailer } = backend;
  async function signIn(email = newEmail()) {
    await client.account.requestCode({ email, editionId: 'uk' });
    const { token } = await client.account.verifyCode({ email, code: mailer.codeSentTo(email) });
    return clientOf(token);
  }
  return { ...backend, signIn };
}

const tooManyRequests = { code: 'TOO_MANY_REQUESTS', status: 429, defined: true };

describe('the Sync requests of one Account', { timeout: 60_000 }, () => {
  it('are at most 2 400 in 10 minutes, whichever of its Sessions sends them', async () => {
    const { signIn } = syncing();
    const email = newEmail();
    const fifth = await signIn(email);
    const stranger = await signIn();
    const pullTimes = async (device: ApiClient, times: number) => {
      for (let sent = 0; sent < times; sent += 1) await device.sync.pull({ editionId: 'uk' });
    };
    for (let session = 0; session < 4; session += 1) {
      const device = await signIn(email);
      await Promise.all(Array.from({ length: 6 }, () => pullTimes(device, 100)));
    }

    await expect(fifth.sync.pull({ editionId: 'uk' })).rejects.toMatchObject(tooManyRequests);
    await expect(stranger.sync.pull({ editionId: 'uk' })).resolves.toBeDefined();
    passTime(10 * MINUTE);
    await expect(fifth.sync.pull({ editionId: 'uk' })).resolves.toBeDefined();
  });

  it('count one whose input is refused, and are counted before it is checked', async () => {
    const { signIn } = syncing();
    const device = await signIn();
    const bad = () => device.sync.push({ editionId: 'uk', changes: [{ key: '' }] } as never);
    for (let sent = 0; sent < 600; sent += 20) {
      const answers = await Promise.allSettled(Array.from({ length: 20 }, bad));
      for (const answer of answers) {
        expect(answer).toMatchObject({ status: 'rejected', reason: { code: 'BAD_REQUEST' } });
      }
    }

    await expect(bad()).rejects.toMatchObject(tooManyRequests);
  });
});

describe('the pushes of one Account', { timeout: 60_000 }, () => {
  /** The largest push of values: 500 of 8 KB. */
  const largest = (changedAt: number) =>
    Array.from({ length: 500 }, (_, index) => ({
      key: `notes.${String(index)}`,
      value: 'a'.repeat(8190),
      changedAt,
    }));

  it('bring at most 128 MB in an hour, from whichever Session', async () => {
    const { signIn } = syncing();
    const email = newEmail();
    const phone = await signIn(email);
    const tablet = await signIn(email);
    const now = Date.now();
    // Each brings 4.2 MB, so 31 fit.
    for (let sent = 0; sent < 31; sent += 1) {
      await phone.sync.push({ editionId: 'uk', changes: largest(now + sent) });
    }

    const over = tablet.sync.push({ editionId: 'uk', changes: largest(now + 31) });

    await expect(over).rejects.toMatchObject(tooManyRequests);
    // A small one still fits, and the large one does once the hour has passed.
    const small = [{ key: 'settings.theme', value: 'dark', changedAt: now }];
    await expect(tablet.sync.push({ editionId: 'uk', changes: small })).resolves.toEqual({});
    passTime(60 * MINUTE);
    await expect(
      tablet.sync.push({ editionId: 'uk', changes: largest(now + 31) }),
    ).resolves.toEqual({});
  });

  it('wait without a database connection while one is kept, and one past eight waiting is TOO_MANY_REQUESTS', async () => {
    const { signIn, database } = syncing();
    const email = newEmail();
    const phone = await signIn(email);
    const stranger = await signIn();
    const push = (index: number) =>
      phone.sync.push({
        editionId: 'uk',
        changes: [{ key: `notes.${String(index)}`, value: index, changedAt: Date.now() }],
      });

    // Another transaction holds the Account's row, so the first push can't end.
    const { answers, others } = await database.db.transaction(async (tx) => {
      await tx.select().from(accounts).where(eq(accounts.email, email)).for('update');
      const sent = Array.from({ length: 30 }, (_, index) => push(index).catch((e: unknown) => e));
      // Those refused answer while the rest wait.
      let refused = 0;
      for (const answer of sent) {
        void answer.then((settled) => {
          if (settled instanceof Error) refused += 1;
        });
      }
      await expect.poll(() => refused, { timeout: 5000 }).toBe(21);
      return { answers: sent, others: await stranger.sync.pull({ editionId: 'uk' }) };
    });

    expect(others).toMatchObject({ records: [] });
    const settled = await Promise.all(answers);
    expect(settled.filter((answer) => !(answer instanceof Error))).toHaveLength(9);
    for (const answer of settled.filter((one) => one instanceof Error)) {
      expect(answer).toMatchObject({ ...tooManyRequests, retryAfter: 1 });
    }
    expect((await phone.sync.pull({ editionId: 'uk' })).records).toHaveLength(9);
  });
});

describe('the pulls of one Account', { timeout: 60_000 }, () => {
  it('answer at most 512 MB in an hour, from whichever Session', async () => {
    const { signIn } = syncing();
    const email = newEmail();
    const phone = await signIn(email);
    const tablet = await signIn(email);
    const changes = Array.from({ length: 500 }, (_, index) => ({
      key: `notes.${String(index)}`,
      value: 'a'.repeat(8190),
      changedAt: Date.now(),
    }));
    await phone.sync.push({ editionId: 'uk', changes });
    // Each answers 4.2 MB, and one is refused once less than 4.6 MB are left: 126 fit.
    for (let sent = 0; sent < 126; sent += 3) {
      const pages = await Promise.all(
        [phone, tablet, phone].map((device) => device.sync.pull({ editionId: 'uk' })),
      );
      expect(pages.map(({ records }) => records.length)).toEqual([500, 500, 500]);
    }

    await expect(tablet.sync.pull({ editionId: 'uk' })).rejects.toMatchObject(tooManyRequests);
    passTime(60 * MINUTE);
    await expect(tablet.sync.pull({ editionId: 'uk' })).resolves.toMatchObject({ more: false });
  });
});

describe('the keys of an Account', { timeout: 60_000 }, () => {
  it('take at most 10 MB, those of tombstones too: a push that adds one is TOO_MANY_RECORDS', async () => {
    const { signIn, database } = syncing();
    const email = newEmail();
    const device = await signIn(email);
    const now = Date.now();
    // 13 107 keys of 800 bytes, 10 MB less 160 bytes, a third of them of tombstones.
    await database.db.execute(sql`
      insert into ${userRecords} (account_id, edition_id, key, value, changed_at)
      select ${accounts.id}, 'uk', repeat('😀', 198) || lpad(i::text, 8, '0'),
        case when i % 3 = 0 then null else '1'::jsonb end, ${new Date(now - 1).toISOString()}::timestamptz
      from ${accounts}, generate_series(1, 13107) as i
      where ${accounts.email} = ${email}`);
    const push = (key: string, value: number | null) =>
      device.sync.push({ editionId: 'uk', changes: [{ key, value, changedAt: now }] });
    const tooMany = { code: 'TOO_MANY_RECORDS', status: 409, defined: true };

    await expect(push('k'.repeat(161), 1)).rejects.toMatchObject(tooMany);
    await expect(push('k'.repeat(161), null)).rejects.toMatchObject(tooMany);
    await expect(push('k'.repeat(160), 1)).resolves.toEqual({});
    await expect(push('k', 1)).rejects.toMatchObject(tooMany);
    // A record kept still changes.
    await expect(push('k'.repeat(160), 2)).resolves.toEqual({});
  });
});
